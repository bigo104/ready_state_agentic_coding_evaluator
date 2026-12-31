import { createEmbeddingClient, measure } from "@readystate/ai";
import { readConfig, splitting, embeddings } from "@readystate/config";
import { type Store, RagError } from "./client.js";
import { owned, ensureCollection } from "./collection.js";
import { fixtures, loadDocument } from "./loader.js";
import {
  type Chunk,
  payload,
  splitDocument,
  unchanged,
  pointId,
} from "./chunker.js";

async function storedChunks({ client, name }: Store) {
  const byPath = new Map<string, Chunk[]>();
  let offset: string | number | Record<string, unknown> | undefined;
  do {
    const page = await client.scroll(name, {
      limit: 100,
      offset,
      filter: { must: [owned] },
      with_payload: true,
      with_vector: false,
    });
    for (const point of page.points) {
      const c = payload.parse(point.payload);
      if (
        c.chunkId !== point.id ||
        c.chunkId !== pointId(c.sourcePath, c.chunkIndex)
      )
        throw new RagError("Invalid fixture point identity");
      const rows = byPath.get(c.sourcePath) ?? [];
      rows.push(c);
      byPath.set(c.sourcePath, rows);
    }
    offset = page.next_page_offset ?? undefined;
  } while (offset !== undefined);
  return byPath;
}

async function removeChunks(store: Store, rows: Chunk[]) {
  if (!rows.length) return 0;
  const result = await store.client.delete(store.name, {
    wait: true,
    filter: { must: [owned, { has_id: rows.map((c) => c.chunkId) }] },
  });
  if (result.status !== "completed") throw new RagError("Deletion incomplete");
  return rows.length;
}

export async function embedChunks(
  chunks: Chunk[],
  { embeddingModel, embeddingDimensions }: Store,
  summary: { requests: number; usageByRequest: unknown[] },
) {
  const { client, metrics, dimensions } = createEmbeddingClient();
  if (metrics.model !== embeddingModel || dimensions !== embeddingDimensions)
    throw new RagError("Embedding space changed");
  return measure("rag:documents", metrics, async () => {
    const values = await client.embedDocuments(chunks.map((c) => c.text));
    if (
      values.length !== chunks.length ||
      values.some(
        (v) =>
          v.length !== dimensions ||
          !v.every(Number.isFinite) ||
          !v.some(Boolean),
      )
    )
      throw new RagError("Invalid embedding vectors");
    return values;
  }).finally(() => {
    summary.requests += metrics.requests ?? 0;
    summary.usageByRequest.push(...(metrics.usageByRequest ?? []));
  });
}

export async function ingest(store: Store, mode: "update" | "sync" = "update") {
  const start = performance.now();
  const { RAG_CHUNK_SIZE: chunkSize, RAG_CHUNK_OVERLAP: chunkOverlap } =
    readConfig(splitting);
  const { embeddingModel, embeddingDimensions } = store;
  const settings = {
    chunkSize,
    chunkOverlap,
    embeddingModel,
    embeddingDimensions,
  };
  readConfig(embeddings);
  await ensureCollection(store);
  const previous = await storedChunks(store);
  const summary = {
    documentsDiscovered: 0,
    documentsProcessed: 0,
    documentsSkipped: 0,
    documentsFailed: 0,
    chunksGenerated: 0,
    embeddingsGenerated: 0,
    pointsUpserted: 0,
    obsoletePointsRemoved: 0,
    requests: 0,
    usageByRequest: [] as unknown[],
    failures: [] as string[],
  };
  for (const file of fixtures) {
    let stage = "loading";
    try {
      const doc = await loadDocument(file);
      summary.documentsDiscovered++;
      const rows = previous.get(doc.sourcePath) ?? [];
      previous.delete(doc.sourcePath);
      // Check completeness before splitting or spending tokens. A partial write
      // leaves either missing slots, excess slots or mismatched metadata.
      if (unchanged(doc, rows, settings)) {
        summary.documentsSkipped++;
        continue;
      }
      stage = "splitting";
      const chunks = await splitDocument(doc, settings);
      if (!chunks.length) throw new RagError("No chunks");
      summary.chunksGenerated += chunks.length;
      stage = "embedding";
      const vectors = await embedChunks(chunks, store, summary);
      summary.embeddingsGenerated += vectors.length;
      stage = "upsert";
      // No Qdrant mutation until every replacement vector for this file is valid.
      const points = chunks.map((chunk, i) => ({
        id: chunk.chunkId,
        vector: vectors[i]!,
        payload: chunk,
      }));
      const result = await store.client.upsert(store.name, {
        wait: true,
        points,
      });
      if (result.status !== "completed")
        throw new RagError("Upsert incomplete");
      summary.pointsUpserted += points.length;
      stage = "cleanup";
      summary.obsoletePointsRemoved += await removeChunks(
        store,
        rows.filter((c) => c.chunkIndex >= points.length),
      );
      summary.documentsProcessed++;
    } catch (error) {
      if (
        stage === "loading" &&
        (error as NodeJS.ErrnoException).code === "ENOENT"
      )
        continue;
      summary.documentsFailed++;
      summary.failures.push(file + " failed during " + stage);
    }
  }
  // Never infer removal from an unreadable fixture or a failed refresh.
  if (
    mode === "sync" &&
    !summary.documentsFailed &&
    summary.documentsDiscovered > 0
  ) {
    for (const rows of previous.values())
      summary.obsoletePointsRemoved += await removeChunks(store, rows);
  }
  if (!summary.documentsDiscovered && !summary.documentsFailed)
    throw new RagError(
      "No authorized files found. No stored documents removed.",
    );
  const reportedTotals = summary.usageByRequest.flatMap((usage) => {
    const total = (usage as { total_tokens?: unknown })?.total_tokens;
    return typeof total === "number" ? [total] : [];
  });
  return {
    ...summary,
    reportedTokens: reportedTotals.length
      ? reportedTotals.reduce((a, b) => a + b, 0)
      : undefined,
    requestsWithTokenTotals: reportedTotals.length,
    durationMs: performance.now() - start,
  };
}
