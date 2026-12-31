import { hybridStorage, readConfig, splitting } from "@readystate/config";
import { RagError, type Store } from "./client.js";
import { collectionStatus, owned } from "./collection.js";
import { payload, splitDocument, type Chunk } from "./chunker.js";
import { fixtures, loadDocument } from "./loader.js";
import { embedChunks } from "./ingestion.js";

const model = "qdrant/bm25";

// Qdrant maps terms to sparse indices and saturates term frequencies,
// normalizing for length. Only the collection modifier supplies IDF.
export function lexical(text: string) {
  return { text, model };
}

function target(source: Store) {
  const { QDRANT_HYBRID_COLLECTION: name } = readConfig(hybridStorage);
  if (name === source.name || name === "readystate_dev")
    throw new RagError("Choose a separate QDRANT_HYBRID_COLLECTION");
  return { ...source, name };
}

export async function hybridStatus(source: Store) {
  const { client, name, embeddingDimensions, embeddingModel } = target(source);
  const { exists } = await client.collectionExists(name);
  if (!exists) return { name, exists, compatible: false };
  const { config, status } = await client.getCollection(name);
  const vectors = config.params.vectors;
  const dense = vectors && "dense" in vectors ? vectors.dense : undefined;
  const sparse = config.params.sparse_vectors?.sparse;
  const compatible =
    dense?.size === embeddingDimensions &&
    dense.distance === "Cosine" &&
    sparse?.modifier === "idf" &&
    config.metadata?.embeddingModel === embeddingModel &&
    config.metadata?.sparseModel === model &&
    config.metadata?.fixtureIndex === "hybrid-v1";
  const { count } = await client.count(name, {
    exact: true,
    filter: { must: [owned] },
  });
  return {
    name,
    exists,
    status,
    compatible,
    dense,
    sparse,
    embeddingModel: config.metadata?.embeddingModel,
    count,
  };
}

export async function checkedTarget(source: Store) {
  const info = await hybridStatus(source);
  if (!info.compatible)
    throw new RagError(
      "Missing or incompatible hybrid collection. Check rag:hybrid:status and run rag:hybrid:init with a separate compatible name.",
    );
  return target(source);
}

type Row = { id: unknown; payload?: unknown; vector?: unknown };
function reusable(chunk: Chunk, row?: Row) {
  const parsed = payload.safeParse(row?.payload);
  if (!parsed.success || row?.id !== chunk.chunkId) return;
  const stored = parsed.data;
  // Compare the current authorized text and every identity/space field.
  for (const key of Object.keys(chunk) as (keyof Chunk)[])
    if (key !== "indexedAt" && chunk[key] !== stored[key]) return;
  const vector = row.vector;
  const dense = Array.isArray(vector)
    ? vector
    : (vector as { dense?: unknown })?.dense;
  if (
    Array.isArray(dense) &&
    dense.length === chunk.embeddingDimensions &&
    dense.every(Number.isFinite) &&
    dense.some(Boolean)
  )
    return { payload: stored, dense: dense as number[] };
}

export async function initializeHybrid(
  source: Store,
  mode: "reuse" | "embed-missing" = "reuse",
) {
  const { client, name, embeddingDimensions, embeddingModel } = target(source);
  const info = await hybridStatus(source);
  if (info.exists && !info.compatible)
    throw new RagError("Incompatible hybrid collection. Choose a new name.");
  const { RAG_CHUNK_SIZE: chunkSize, RAG_CHUNK_OVERLAP: chunkOverlap } =
    readConfig(splitting);
  const chunks: Chunk[] = [];
  for (const file of fixtures)
    chunks.push(
      ...(await splitDocument(await loadDocument(file), {
        chunkSize,
        chunkOverlap,
        embeddingDimensions,
        embeddingModel,
      })),
    );
  const ids = chunks.map((c) => c.chunkId);
  const options = { ids, with_payload: true, with_vector: true };
  const existing = info.exists ? await client.retrieve(name, options) : [];
  const current = new Map(existing.map((row) => [row.id, row]));
  const original = (await collectionStatus(source)).compatible
    ? await client.retrieve(source.name, options)
    : [];
  const previous = new Map(original.map((row) => [row.id, row]));
  const ready = new Map<string, { payload: Chunk; dense: number[] }>();
  const missing: Chunk[] = [];
  for (const chunk of chunks) {
    const row = current.get(chunk.chunkId);
    if (row && row.payload?.owner !== chunk.owner)
      throw new RagError("Foreign point at target ID");
    const match =
      reusable(chunk, row) ?? reusable(chunk, previous.get(chunk.chunkId));
    if (match) ready.set(chunk.chunkId, match);
    else missing.push(chunk);
  }
  const reused = ready.size;
  const summary = { requests: 0, usageByRequest: [] as unknown[] };
  if (missing.length) {
    if (mode === "reuse")
      throw new RagError(
        `${missing.length} missing compatible vectors. Check Phase 02 settings or explicitly run rag:hybrid:init -- --embed-missing (paid).`,
      );
    const values = await embedChunks(missing, source, summary);
    missing.forEach((payload, i) =>
      ready.set(payload.chunkId, { payload, dense: values[i]! }),
    );
  }
  if (!info.exists) {
    await client.api().createCollection({
      collection_name: name,
      vectors: { dense: { size: embeddingDimensions, distance: "Cosine" } },
      sparse_vectors: { sparse: { modifier: "idf" } },
      metadata: {
        embeddingModel,
        sparseModel: model,
        fixtureIndex: "hybrid-v1",
      },
    });
    await checkedTarget(source);
  }
  const points = Array.from(ready.values(), ({ payload, dense }) => ({
    id: payload.chunkId,
    payload,
    vector: { dense, sparse: lexical(payload.text) },
  }));
  const write = await client.upsert(name, { wait: true, points });
  if (write.status !== "completed")
    throw new RagError("Hybrid write incomplete");
  if (info.exists) {
    const cleanup = await client.delete(name, {
      wait: true,
      filter: { must: [owned], must_not: [{ has_id: ids }] },
    });
    if (cleanup.status !== "completed")
      throw new RagError("Hybrid cleanup incomplete");
  }
  return {
    name,
    reused,
    embedded: missing.length,
    points: points.length,
    ...summary,
  };
}
