import { candidates, readConfig, searchSettings } from "@readystate/config";
import { RagError, type Store } from "./client.js";
import { payload } from "./chunker.js";
import { checkedTarget, lexical } from "./hybrid.js";
import { conditions, embedQuestion, type Filter } from "./retrieval.js";

export const strategies = ["dense", "sparse", "hybrid"] as const;
export type Strategy = (typeof strategies)[number];
export function parseStrategy(value?: string) {
  const strategy = strategies.find((s) => s === value);
  if (!strategy)
    throw new RagError("Expected --strategy dense, sparse or hybrid");
  return strategy;
}

// Scores only order results within one strategy. RRF adds reciprocal
// ranks by point ID across lists, never raw cosine and BM25 scores.
const scoreTypes = { dense: "cosine", sparse: "bm25", hybrid: "rrf" };
type Representation = Awaited<ReturnType<typeof embedQuestion>>;
export type QueryCache = Map<string, Representation>;

export async function searchNamed(
  store: Store,
  question: string,
  strategy: Strategy,
  limit: number,
  filter: Filter = {},
  cache: QueryCache = new Map(),
) {
  if (!question.trim()) throw new RagError("Provide a nonempty question");
  const { RAG_CANDIDATE_LIMIT: depth } = readConfig(candidates);
  // Each prefetch must be able to fill the final page on its own.
  if (depth < limit)
    throw new RagError("RAG_CANDIDATE_LIMIT must cover the final K");
  const scope = { must: conditions(filter) };
  const start = performance.now();
  const plan = await queryPlan(store, question, strategy, scope, depth, cache);
  const prepared = performance.now();
  const { points } = await store.client.query(store.name, {
    ...plan,
    limit,
    filter: scope,
    with_payload: true,
    with_vector: false,
  });
  const hits = points.map((p) => ({
    ...payload.parse(p.payload),
    score: p.score,
  }));
  const end = performance.now();
  return {
    question,
    strategy,
    scoreType: scoreTypes[strategy],
    hits,
    representationMs: prepared - start,
    retrievalMs: end - prepared,
    totalMs: end - start,
  };
}

export async function search(
  source: Store,
  question: string,
  strategy: Strategy,
  filter: Filter = {},
) {
  const { RAG_TOP_K: limit } = readConfig(searchSettings);
  return searchNamed(
    await checkedTarget(source),
    question,
    strategy,
    limit,
    filter,
  );
}

async function queryPlan(
  store: Store,
  question: string,
  strategy: Strategy,
  filter: { must: ReturnType<typeof conditions> },
  depth: number,
  cache: QueryCache,
) {
  // Sparse sends only text and a local BM25 instruction to Qdrant.
  const sparse = { using: "sparse", query: lexical(question) };
  if (strategy === "sparse") return sparse;
  // Dense encodes meaning through OpenAI once per distinct question.
  const representation =
    cache.get(question) ?? (await embedQuestion(store, question));
  cache.set(question, representation);
  const dense = { using: "dense", query: representation.query };
  if (strategy === "dense") return dense;
  return {
    prefetch: [dense, sparse].map((branch) => ({
      ...branch,
      filter,
      limit: depth,
    })),
    query: { fusion: "rrf" as const },
  };
}
