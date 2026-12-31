import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { initializeHybrid, parseStrategy } from "@readystate/rag";
import { type Store } from "../packages/rag/src/client.js";
import { fixtures, loadDocument } from "../packages/rag/src/loader.js";
import { splitDocument } from "../packages/rag/src/chunker.js";
import { owned } from "../packages/rag/src/collection.js";
import { searchNamed, strategies } from "../packages/rag/src/search.js";
import { benchmark, questions } from "../packages/rag/src/compare.js";

const settings = {
  embeddingModel: "text-embedding-3-small",
  embeddingDimensions: 3,
  chunkSize: 1000,
  chunkOverlap: 150,
};
const chunks = (
  await Promise.all(
    fixtures.map(async (file) =>
      splitDocument(await loadDocument(file), settings),
    ),
  )
).flat();
function setup() {
  const rows = chunks.map((payload) => ({
    payload: { ...payload },
    id: payload.chunkId,
    vector: [1, 0, 0],
  }));
  const client = {
    collectionExists: async () => ({ exists: true }),
    getCollection: async (name: string) => ({
      config:
        name === "source"
          ? {
              params: { vectors: { size: 3, distance: "Cosine" } },
              metadata: { embeddingModel: settings.embeddingModel },
            }
          : {
              params: {
                vectors: { dense: { size: 3, distance: "Cosine" } },
                sparse_vectors: { sparse: { modifier: "idf" } },
              },
              metadata: {
                embeddingModel: settings.embeddingModel,
                sparseModel: "qdrant/bm25",
                fixtureIndex: "hybrid-v1",
              },
            },
    }),
    count: async () => ({ count: rows.length }),
    retrieve: async (name: string) => (name === "source" ? rows : []),
    upsert: vi.fn(async () => ({ status: "completed" })),
    delete: vi.fn(async () => ({ status: "completed" })),
    query: vi.fn(async (_name: string, plan: { query: unknown }) => ({
      points: plan.query
        ? rows.slice(0, 2).map((row, i) => ({ ...row, score: 1 / (i + 1) }))
        : [],
    })),
  };
  return {
    client,
    rows,
    store: { name: "source", client, ...settings } as unknown as Store,
  };
}
beforeEach(() => {
  for (const [key, value] of Object.entries({
    QDRANT_HYBRID_COLLECTION: "experiment",
    RAG_CANDIDATE_LIMIT: "12",
    OPENAI_EMBEDDING_MODEL: settings.embeddingModel,
    OPENAI_EMBEDDING_DIMENSIONS: "3",
    RAG_CHUNK_SIZE: "1000",
    RAG_CHUNK_OVERLAP: "150",
  }))
    vi.stubEnv(key, value);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.mocked(fetch).mockClear();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function mockEmbeddings() {
  vi.stubEnv("OPENAI_API_KEY", "mock");
  vi.mocked(fetch).mockImplementation(async (input) => {
    expect(String(input)).toBe("https://api.openai.com/v1/embeddings");
    return Response.json({
      data: [{ index: 0, embedding: [1, 0, 0] }],
      usage: { total_tokens: 7 },
    });
  });
}

it("copies compatible chunks with original metadata and writes only the target", async () => {
  const { client, rows, store } = setup();
  expect(await initializeHybrid(store)).toMatchObject({
    reused: rows.length,
    requests: 0,
  });
  expect(client.upsert).toHaveBeenCalledWith("experiment", {
    wait: true,
    points: rows.map(({ id, payload, vector }) => ({
      id,
      payload,
      vector: {
        dense: vector,
        sparse: { text: payload.text, model: "qdrant/bm25" },
      },
    })),
  });
  expect(client.delete).toHaveBeenCalledWith(
    "experiment",
    expect.objectContaining({
      filter: expect.objectContaining({ must: [owned] }),
    }),
  );
  expect(fetch).not.toHaveBeenCalled();
});
it("rejects source collisions and incompatible rows before writing or paying", async () => {
  const { client, rows, store } = setup();
  await expect(
    initializeHybrid({ ...store, name: "experiment" }),
  ).rejects.toThrow(/separate/);
  rows[0]!.payload.contentHash = "stale";
  rows[1]!.payload.embeddingModel = "other";
  rows[2]!.payload.chunkId = rows[0]!.id;
  rows[3]!.vector = [1, 0];
  await expect(initializeHybrid(store)).rejects.toThrow(/4 missing/);
  expect(client.upsert).not.toHaveBeenCalled();
  expect(client.delete).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
it("supports empty lexical results without credentials or HTTP inference", async () => {
  const { client, store } = setup();
  client.query.mockResolvedValueOnce({ points: [] });
  expect(await searchNamed(store, "absent", "sparse", 5)).toMatchObject({
    hits: [],
    scoreType: "bm25",
    strategy: "sparse",
  });
  expect(fetch).not.toHaveBeenCalled();
  expect(() => parseStrategy("automatic")).toThrow();
  await expect(searchNamed(store, "test", "hybrid", 13)).rejects.toThrow(
    /CANDIDATE/,
  );
});
it("scopes each strategy and both RRF candidates identically and preserves fused order", async () => {
  mockEmbeddings();
  const { client, store, rows } = setup();
  const filter = { documentType: "markdown", documentId: "react" };
  const scope = {
    must: [
      owned,
      ...Object.entries(filter).map(([key, value]) => ({
        key,
        match: { value },
      })),
    ],
  };
  for (const strategy of strategies) {
    const result = await searchNamed(
      store,
      "test",
      parseStrategy(strategy),
      5,
      filter,
    );
    expect(result.hits.map((h) => h.chunkId)).toEqual(
      rows.slice(0, 2).map((r) => r.id),
    );
    expect(client.query).toHaveBeenLastCalledWith(
      store.name,
      expect.objectContaining({ filter: scope, limit: 5 }),
    );
  }
  expect(client.query.mock.calls[2]?.[1]).toMatchObject({
    query: { fusion: "rrf" },
    prefetch: [
      { using: "dense", limit: 12, filter: scope, query: [1, 0, 0] },
      {
        using: "sparse",
        limit: 12,
        filter: scope,
        query: { model: "qdrant/bm25", text: "test" },
      },
    ],
  });
  expect(fetch).toHaveBeenCalledTimes(2);
});
it("checks both datasets, shares repeated embeddings and scores one ranking at three depths", async () => {
  mockEmbeddings();
  const { store, client } = setup();
  const cases = await questions();
  expect(cases).toHaveLength(25);
  const result = await benchmark(store, [cases[0]!, cases[0]!, cases[14]!]);
  expect(result.usage).toEqual({
    requests: 2,
    reportedTokens: 14,
    requestsWithTokenTotals: 2,
  });
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(client.query).toHaveBeenCalledTimes(9);
  expect(result.unsupported).toHaveLength(3);
  expect(result.quality).toHaveLength(9);
  expect(result.quality[2]).toMatchObject({
    answerable: 2,
    k: 5,
    precision: 0.2,
    hitRate: 1,
    mrr: 1,
    recall: 1,
  });
});

it("embeds only the missing authorized chunk on explicit opt-in", async () => {
  mockEmbeddings();
  const { rows, store } = setup();
  rows.pop();
  expect(await initializeHybrid(store, "embed-missing")).toMatchObject({
    requests: 1,
    reused: rows.length,
    embedded: 1,
  });
  expect(fetch).toHaveBeenCalledTimes(1);
});
