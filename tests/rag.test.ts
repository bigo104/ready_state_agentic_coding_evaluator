import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { loadDocument, fixtures, hash } from "../packages/rag/src/loader.js";
import * as loader from "../packages/rag/src/loader.js";
import {
  pointId,
  splitDocument,
  unchanged,
  type Chunk,
} from "../packages/rag/src/chunker.js";
import { checkCollection } from "../packages/rag/src/collection.js";
import { type Store } from "../packages/rag/src/client.js";
import {
  assembleContext,
  validateAnswer,
} from "../packages/rag/src/generation.js";
import { scoreAtK } from "../packages/rag/src/evaluation.js";
import { ingest, retrieve, generateAnswer } from "@readystate/rag";
import { readConfig, splitting } from "@readystate/config";
import { createEmbeddingClient } from "@readystate/ai";

const settings = {
  embeddingDimensions: 3,
  embeddingModel: "text-embedding-3-small",
  chunkSize: 200,
  chunkOverlap: 20,
};
const request = vi.mocked(fetch);
const readFixture = loadDocument;
beforeEach(() => {
  vi.stubEnv("OPENAI_API_KEY", "mock");
  vi.stubEnv("OPENAI_EMBEDDING_DIMENSIONS", "3");
  vi.stubEnv("OPENAI_EMBEDDING_MODEL", settings.embeddingModel);
  vi.stubEnv("RAG_CHUNK_SIZE", "200");
  vi.stubEnv("RAG_CHUNK_OVERLAP", "20");
  vi.stubEnv("RAG_TOP_K", "5");
  vi.stubEnv("RAG_CONTEXT_CHARS", "6000");
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  request.mockClear();
  request.mockImplementation(async (input, init) => {
    expect(String(input)).toBe("https://api.openai.com/v1/embeddings");
    const { input: text } = JSON.parse(String(init?.body));
    return vectorResponse(Array.isArray(text) ? text.length : 1);
  });
});
afterEach(() => {
  vi.restoreAllMocks();
});
function vectorResponse(count: number) {
  return Response.json({
    data: Array.from({ length: count }, (_, index) => ({
      index,
      embedding: [1, 0, 0],
    })),
    usage: { total_tokens: count },
  });
}
type Point = { id: string; payload: Chunk; vector: number[] };
function fakeStore() {
  const rows = new Map<string, Point>();
  const client = {
    collectionExists: async () => ({ exists: true }),
    getCollection: async () => ({
      config: {
        params: { vectors: { size: 3, distance: "Cosine" } },
        metadata: { embeddingModel: settings.embeddingModel },
      },
    }),
    count: async () => ({ count: rows.size }),
    scroll: async () => ({ points: [...rows.values()] }),
    upsert: vi.fn(async (_name: string, { points }: { points: Point[] }) => {
      for (const p of points) rows.set(p.id, p);
      return { status: "completed" };
    }),
    delete: vi.fn(
      async (
        _name: string,
        { filter }: { filter: { must: [unknown, { has_id: string[] }] } },
      ) => {
        for (const id of filter.must[1].has_id) rows.delete(id);
        return { status: "completed" };
      },
    ),
    query: vi.fn(async () => ({
      points: [] as { payload: Chunk; score: number }[],
    })),
  };
  return {
    store: { ...settings, client, name: "unit" } as unknown as Store,
    client,
    rows,
  };
}
it("loads only allowed files and preserves source identity across split boundaries", async () => {
  await expect(loadDocument("../.env")).rejects.toThrow();
  await expect(loadDocument("README.md")).rejects.toThrow();
  expect((await loadDocument("release.txt")).documentType).toBe("text");
  const doc = await loadDocument("ecs.md");
  const chunks = await splitDocument(doc, settings);
  expect(chunks.length).toBeGreaterThan(1);
  for (const [i, c] of chunks.entries()) {
    expect(c.text.length).toBeLessThanOrEqual(200);
    expect(c.sourcePath).toBe("knowledge/fixtures/ecs.md");
    expect(c.contentHash).toBe(hash(doc.text));
    expect(c.chunkId).toBe(pointId(doc.sourcePath, i));
  }
  expect(unchanged(doc, chunks, settings)).toBe(true);
  expect(unchanged(doc, chunks.slice(1), settings)).toBe(false);
  expect(unchanged(doc, chunks, { ...settings, chunkOverlap: 10 })).toBe(false);
  expect(() =>
    readConfig(splitting, { RAG_CHUNK_SIZE: "50", RAG_CHUNK_OVERLAP: "50" }),
  ).toThrow();
});
it("rejects incompatible models, dimensions and distance before embedding", async () => {
  const { store, client } = fakeStore();
  await expect(
    checkCollection({ ...store, embeddingDimensions: 4 }),
  ).rejects.toThrow(/Incompatible/);
  await expect(
    checkCollection({ ...store, embeddingModel: "other" }),
  ).rejects.toThrow(/Incompatible/);
  vi.spyOn(client, "getCollection").mockResolvedValue({
    config: {
      params: { vectors: { size: 3, distance: "Dot" } },
      metadata: { embeddingModel: settings.embeddingModel },
    },
  });
  await expect(ingest(store)).rejects.toThrow(/Incompatible/);
  expect(request).not.toHaveBeenCalled();
});
it("skips complete files, protects previous rows on failure, retries changes and cleans up only on sync", async () => {
  const { store, rows, client } = fakeStore();
  const first = await ingest(store);
  expect(first.documentsProcessed).toBe(fixtures.length);
  expect(first.requests).toBe(fixtures.length);
  const before = [...rows.values()];
  request.mockClear();
  expect((await ingest(store)).documentsSkipped).toBe(fixtures.length);
  expect(request).not.toHaveBeenCalled();
  const doc = await readFixture("ecs.md");
  const replacement = { ...doc, text: "shorter", contentHash: hash("shorter") };
  const spy = vi
    .spyOn(loader, "loadDocument")
    .mockImplementation(async (file) =>
      file === "ecs.md" ? replacement : readFixture(file),
    );
  request.mockResolvedValueOnce(
    Response.json({ data: [{ index: 0, embedding: [1, 2] }] }),
  );
  expect((await ingest(store)).documentsFailed).toBe(1);
  expect([...rows.values()]).toEqual(before);
  client.delete.mockRejectedValueOnce(new Error("simulated cleanup failure"));
  expect((await ingest(store)).documentsFailed).toBe(1);
  const update = await ingest(store);
  expect(update.documentsProcessed).toBe(1);
  expect(update.obsoletePointsRemoved).toBe(
    before.filter((p) => p.payload.documentId === "ecs").length - 1,
  );
  spy.mockImplementation(async (file) => {
    if (file === "ecs.md") throw Object.assign(new Error(), { code: "ENOENT" });
    return readFixture(file);
  });
  expect((await ingest(store)).obsoletePointsRemoved).toBe(0);
  expect((await ingest(store, "sync")).obsoletePointsRemoved).toBe(1);
  expect(rows.has(pointId(doc.sourcePath, 0))).toBe(false);
});
it("records usage from every underlying HTTP batch", async () => {
  const { client, metrics } = createEmbeddingClient();
  client.batchSize = 2;
  await client.embedDocuments(["one", "two", "three"]);
  expect(metrics.requests).toBe(2);
  expect(
    metrics.usageByRequest
      ?.map((u) => (u as { total_tokens: number }).total_tokens)
      .sort(),
  ).toEqual([1, 2]);
});
it("keeps Qdrant order, embeds just the query and handles no matches", async () => {
  const { store, client } = fakeStore();
  const [first, second] = await splitDocument(
    await loadDocument("ecs.md"),
    settings,
  );
  client.query.mockResolvedValueOnce({
    points: [
      { payload: second!, score: 0.9 },
      { payload: first!, score: 0.6 },
    ],
  });
  const { hits } = await retrieve(store, "rollback", { documentId: "ecs" });
  expect(hits.map((h) => h.chunkIndex)).toEqual([1, 0]);
  expect(request).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(request.mock.calls[0]![1]?.body)).input).toBe(
    "rollback",
  );
  expect(client.query).toHaveBeenCalledWith(
    "unit",
    expect.objectContaining({
      limit: 5,
      with_vector: false,
      filter: {
        must: expect.arrayContaining([
          { key: "documentId", match: { value: "ecs" } },
        ]),
      },
    }),
  );
  const empty = await retrieve(store, "missing");
  expect(empty.hits).toEqual([]);
  expect((await generateAnswer("missing", [])).sufficientEvidence).toBe(false);
  expect(request).toHaveBeenCalledTimes(2);
});
it("bounds serialized evidence and rejects unknown or omitted citations", async () => {
  const chunks = await splitDocument(await loadDocument("ecs.md"), settings);
  const hits = chunks.map((c) => ({ ...c, score: 1 }));
  expect(assembleContext(hits, 2)).toEqual([]);
  const answer = {
    answer: "rollback",
    sourceIds: ["ecs"],
    sufficientEvidence: true,
  };
  expect(validateAnswer(answer, new Set(["ecs"]))).toEqual(answer);
  expect(() => validateAnswer(answer, new Set(["alb"]))).toThrow();
  expect(() =>
    validateAnswer({ ...answer, sourceIds: [] }, new Set(["ecs"])),
  ).toThrow();
  request.mockResolvedValueOnce(
    Response.json({
      id: "resp_test",
      object: "response",
      model: "gpt-5-mini",
      status: "completed",
      output: [
        {
          type: "message",
          role: "assistant",
          id: "msg_test",
          status: "completed",
          content: [
            {
              type: "output_text",
              text: JSON.stringify(answer),
              annotations: [],
            },
          ],
        },
      ],
    }),
  );
  expect((await generateAnswer("What failed?", hits)).sourceIds).toEqual([
    "ecs",
  ]);
  const body = JSON.parse(String(request.mock.calls[0]![1]?.body));
  expect(JSON.stringify(body.input)).toContain("What failed?");
  expect(JSON.stringify(body.input)).toContain("amber-runner");
});
it("counts distinct relevant IDs and excludes unanswerable cases", () => {
  expect(scoreAtK(["x", "ecs", "ecs", "alb"], ["ecs", "alb"], 3)).toEqual({
    hit: 1,
    precision: 1 / 3,
    recall: 0.5,
    reciprocalRank: 0.5,
  });
  expect(scoreAtK([], ["ecs"], 5)?.hit).toBe(0);
  expect(scoreAtK(["x"], [], 5)).toBeUndefined();
});

it("runs every evaluation question through retrieval only and separates unknowns", async () => {
  const { evaluate } = await import("@readystate/rag");
  const { store } = fakeStore();
  vi.spyOn(console, "table").mockImplementation(() => {});
  const result = await evaluate(store);
  expect(result).toMatchObject({
    answerable: 13,
    unanswerable: 2,
    hitRate: 0,
    mrr: 0,
  });
  expect(request).toHaveBeenCalledTimes(15);
});
