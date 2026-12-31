import { createEmbeddingClient, measure } from "@readystate/ai";
import { readConfig, searchSettings } from "@readystate/config";
import { type Store, RagError } from "./client.js";
import { checkCollection, owned } from "./collection.js";
import { payload, type Chunk } from "./chunker.js";

export type Hit = Chunk & { score: number };
type Filter = Partial<
  Pick<Chunk, "documentId" | "documentType" | "sourcePath">
>;
export async function retrieve(
  store: Store,
  question: string,
  filter: Filter = {},
) {
  if (!question.trim()) throw new RagError("Provide a nonempty question");
  const { RAG_TOP_K: limit } = readConfig(searchSettings);
  await checkCollection(store);
  const { client, metrics, dimensions } = createEmbeddingClient();
  if (
    store.embeddingDimensions !== dimensions ||
    metrics.model !== store.embeddingModel
  )
    throw new RagError("Embedding space changed");
  const start = performance.now();

  const query = await measure("rag:query", metrics, async () => {
    const v = await client.embedQuery(question);
    if (
      v.length !== dimensions ||
      !v.every(Number.isFinite) ||
      !v.some(Boolean)
    )
      throw new RagError("Invalid query vector");
    return v;
  });

  const embedded = performance.now();
  const must = [
    owned,
    ...Object.entries(filter).map(([key, value]) => ({
      key,
      match: { value },
    })),
  ];
  // Qdrant performs cosine ranking. Return payloads in server order without vectors.
  const { points } = await store.client.query(store.name, {
    query,
    limit,
    filter: { must },
    with_payload: true,
    with_vector: false,
  });
  const retrievalMs = performance.now() - embedded;
  const hits = points.map((p) => ({
    ...payload.parse(p.payload),
    score: p.score,
  }));
  return {
    question,
    hits,
    embeddingMs: embedded - start,
    retrievalMs,
    usage: metrics.usage,
  };
}
