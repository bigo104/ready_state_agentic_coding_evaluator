import { readFile } from "node:fs/promises";
import { z } from "zod";
import { readConfig, searchSettings } from "@readystate/config";
import { retrieve } from "./retrieval.js";
import type { Store } from "./client.js";

export function scoreAtK(ids: string[], expected: string[], k: number) {
  const ranked = ids.slice(0, k);
  const relevant = new Set(expected);
  if (!relevant.size) return undefined;
  // Slots are ranked chunks. Repeated hits from one source earn credit once.
  const matches = new Set(ranked.filter((id) => relevant.has(id)));
  const first = ranked.findIndex((id) => relevant.has(id));
  return {
    hit: Number(matches.size > 0),
    recall: matches.size / relevant.size,
    precision: matches.size / k,
    reciprocalRank: first < 0 ? 0 : 1 / (first + 1),
  };
}
export async function evaluate(store: Store) {
  const { RAG_TOP_K: k } = readConfig(searchSettings);
  const path = new URL(
    "../../../evaluations/datasets/retrieval.json",
    import.meta.url,
  );
  const cases = z
    .array(z.tuple([z.string(), z.array(z.string())]))
    .parse(JSON.parse(await readFile(path, "utf8")));
  const scored = [];
  const unanswerable = [];
  for (const [question, expected] of cases) {
    const { hits, embeddingMs, retrievalMs } = await retrieve(store, question);
    const ids = hits.map((h) => h.documentId);
    const row = {
      question,
      expected: expected.join(", "),
      ids: ids.join(", "),
      embeddingMs,
      retrievalMs,
    };
    const score = scoreAtK(ids, expected, k);
    if (score) scored.push({ ...row, ...score });
    else unanswerable.push({ ...row, topScore: hits[0]?.score });
  }
  console.table(scored);
  console.log("No supporting document expected");
  console.table(unanswerable);
  const mean = (values: number[]) =>
    values.length
      ? values.reduce((a, b) => a + b, 0) / values.length
      : undefined;
  return {
    k,
    answerable: scored.length,
    unanswerable: unanswerable.length,
    hitRate: mean(scored.map((r) => r.hit)),
    recall: mean(scored.map((r) => r.recall)),
    precision: mean(scored.map((r) => r.precision)),
    mrr: mean(scored.map((r) => r.reciprocalRank)),
    averageRetrievalMs: mean(scored.map((r) => r.retrievalMs)),
    unanswerableRetrievalMs: mean(unanswerable.map((r) => r.retrievalMs)),
  };
}
