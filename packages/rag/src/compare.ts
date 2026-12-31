import { readFile } from "node:fs/promises";
import { z } from "zod";
import { RagError, type Store } from "./client.js";
import { fixtures, loadDocument } from "./loader.js";
import { scoreAtK } from "./evaluation.js";
import { checkedTarget } from "./hybrid.js";
import { strategies, searchNamed, type QueryCache } from "./search.js";

export async function questions() {
  const ids = new Set(
    (await Promise.all(fixtures.map(loadDocument))).map((d) => d.documentId),
  );
  const cases = [];
  for (const dataset of ["retrieval", "challenge"]) {
    const url = new URL(
      `../../../evaluations/datasets/${dataset}.json`,
      import.meta.url,
    );
    const rows = z
      .array(z.tuple([z.string().trim().min(1), z.array(z.string())]))
      .parse(JSON.parse(await readFile(url, "utf8")));
    for (const [question, expected] of rows) {
      if (expected.some((id) => !ids.has(id)))
        throw new RagError("Unknown evaluation fixture ID");
      cases.push({ dataset, question, expected });
    }
  }
  return cases;
}

function mean(values: number[]) {
  return values.length
    ? Number((values.reduce((sum, v) => sum + v, 0) / values.length).toFixed(4))
    : undefined;
}

export async function benchmark(
  store: Store,
  cases: Awaited<ReturnType<typeof questions>>,
) {
  // Scope embeddings to one collection and run. Dense pays once and
  // hybrid measures only the work it actually performs on a cache hit.
  const cache: QueryCache = new Map();
  const results = [];
  for (const { dataset, question, expected } of cases) {
    for (const strategy of strategies) {
      const { hits, representationMs, retrievalMs, totalMs } =
        await searchNamed(store, question, strategy, 5, {}, cache);
      results.push({
        dataset,
        question,
        expected,
        strategy,
        ids: hits.map((h) => h.documentId),
        representationMs,
        retrievalMs,
        totalMs,
      });
    }
  }
  const quality = [];
  const latency = [];
  for (const strategy of strategies) {
    const rows = results.filter((r) => r.strategy === strategy);
    latency.push({
      strategy,
      queries: rows.length,
      avgRepresentationMs: mean(rows.map((r) => r.representationMs)),
      avgRetrievalMs: mean(rows.map((r) => r.retrievalMs)),
      avgTotalMs: mean(rows.map((r) => r.totalMs)),
      totalMs: rows.reduce((sum, r) => sum + r.totalMs, 0),
    });
    for (const dataset of new Set(rows.map((r) => r.dataset))) {
      for (const k of [1, 3, 5]) {
        const scores = rows
          .filter((r) => r.dataset === dataset)
          .map((r) => scoreAtK(r.ids, r.expected, k))
          .filter((s) => s !== undefined);
        quality.push({
          dataset,
          strategy,
          k,
          answerable: scores.length,
          hitRate: mean(scores.map((s) => s.hit)),
          recall: mean(scores.map((s) => s.recall)),
          precision: mean(scores.map((s) => s.precision)),
          mrr: mean(scores.map((s) => s.reciprocalRank)),
        });
      }
    }
  }
  const unsupported = results
    .filter((r) => !r.expected.length)
    .map((r) => ({
      question: r.question,
      strategy: r.strategy,
      ids: r.ids.join(", "),
    }));
  const metrics = Array.from(cache.values(), (r) => r.metrics);
  const totals = metrics
    .flatMap((m) => m.usageByRequest ?? [])
    .map((u) => (u as { total_tokens?: number })?.total_tokens)
    .filter((t) => typeof t === "number");
  return {
    quality,
    latency,
    unsupported,
    usage: {
      requests: metrics.reduce((sum, m) => sum + (m.requests ?? 0), 0),
      requestsWithTokenTotals: totals.length,
      reportedTokens: totals.length
        ? totals.reduce((sum, v) => sum + v, 0)
        : undefined,
    },
  };
}

export async function compare(source: Store) {
  const { quality, latency, unsupported, usage } = await benchmark(
    await checkedTarget(source),
    await questions(),
  );
  console.table(quality);
  console.log(
    "Measured latency including unsupported queries (hybrid reuses dense embeddings)",
  );
  console.table(latency);
  console.log("Unsupported questions");
  console.table(unsupported);
  return usage;
}
