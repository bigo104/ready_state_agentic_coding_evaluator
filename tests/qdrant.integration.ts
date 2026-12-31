// Integration only. A new container and random host port keep all writes
// isolated from the developer's Compose service and persistent volume.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import { randomUUID } from "node:crypto";

function docker(...args: string[]) {
  return execFileSync("docker", args, { encoding: "utf8" }).trim();
}
async function exercise(url: string, phase: string) {
  Object.assign(process.env, {
    QDRANT_URL: url,
    QDRANT_COLLECTION: "fixture_test",
    QDRANT_HYBRID_COLLECTION: "hybrid_test",
    RAG_CANDIDATE_LIMIT: "20",
    OPENAI_API_KEY: "offline-test",
    OPENAI_EMBEDDING_MODEL: "text-embedding-3-small",
    OPENAI_EMBEDDING_DIMENSIONS: "3",
    LANGSMITH_TRACING: "false",
    LANGCHAIN_TRACING_V2: "false",
    RAG_CHUNK_SIZE: "350",
    RAG_CHUNK_OVERLAP: "40",
    RAG_TOP_K: "5",
  });
  const localFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (input, init) => {
    const address = String(input);
    if (address.startsWith(url + "/")) return localFetch(input, init);
    assert.equal(address, "https://api.openai.com/v1/embeddings");
    calls++;
    const { input: text } = JSON.parse(String(init?.body));
    const rows = Array.isArray(text) ? text : [text];
    return Response.json({
      data: rows.map((value: string, index: number) => ({
        index,
        embedding: value.includes("amber-worker") ? [1, 0, 0] : [0, 1, 0],
      })),
      usage: { total_tokens: rows.length },
    });
  };
  const { connect, ingest, inspect, retrieve, collectionStatus } =
    await import("@readystate/rag");
  const store = connect();
  const summary = await ingest(store);
  assert.deepEqual(summary.failures, []);
  if (phase === "write") {
    assert.equal(summary.documentsProcessed, 11);
    assert(summary.pointsUpserted > 11);
  } else {
    assert.equal(summary.documentsSkipped, 11);
    assert.equal(calls, 0);
  }
  const info = await collectionStatus(store);
  assert(info.compatible);
  const sample = await inspect(store);
  assert.equal(sample[0]?.dimensions, 3);
  const before = calls;
  const { hits } = await retrieve(store, "amber-worker", { documentId: "ecs" });
  assert.equal(calls, before + 1);
  assert(hits[0]?.text.includes("amber-worker:41"));
  assert(hits.every((h) => h.documentId === "ecs"));
  if (phase === "restart") {
    const { initializeHybrid, search } = await import("@readystate/rag");
    const baseline = calls;
    const init = await initializeHybrid(store);
    assert.equal(init.reused, info.count);
    assert.equal((await initializeHybrid(store)).reused, info.count);
    const sparse = await search(store, "amber-worker", "sparse", {
      documentId: "ecs",
    });
    assert(sparse.hits[0]?.text.includes("amber-worker:41"));
    assert.equal(
      (await search(store, "zzznomatchxyz", "sparse")).hits.length,
      0,
    );
    assert.equal(calls, baseline);
    const hybrid = await search(store, "amber-worker", "hybrid", {
      documentId: "ecs",
    });
    assert.equal(hybrid.hits[0]?.score, 1);
    assert.equal(
      new Set(hybrid.hits.map((h) => h.chunkId)).size,
      hybrid.hits.length,
    );
    assert(hybrid.hits.every((h) => h.documentId === "ecs"));
    assert.equal(
      (await search(store, "amber-worker", "dense")).hits[0]?.documentId,
      "ecs",
    );
    assert.equal((await collectionStatus(store)).count, info.count);
    const fallback = await search(store, "zzznomatchxyz", "hybrid");
    assert.equal(fallback.hits[0]?.score, 0.5);
    const { compare } = await import("@readystate/rag");
    const beforeComparison = calls;
    const usage = await compare(store);
    assert.equal(calls - beforeComparison, 25);
    assert.equal(usage.requests, 25);
    assert.equal(usage.reportedTokens, 25);
    // Exercise the actual CLI without a provider key, then force a shorter
    // replacement and confirm that fixture cleanup leaves foreign points alone.
    const output = execFileSync(
      process.execPath,
      [...process.execArgv, "apps/cli/src/main.ts", "rag:inspect"],
      { env: { ...process.env, OPENAI_API_KEY: "" }, encoding: "utf8" },
    );
    assert.equal(JSON.parse(output)[0].preview.length, 2);
    const foreign = randomUUID();
    await store.client.upsert(store.name, {
      wait: true,
      points: [{ id: foreign, vector: [0, 0, 1], payload: { owner: "other" } }],
    });
    process.env.RAG_CHUNK_SIZE = "2000";
    const updated = await ingest(store);
    assert.equal(updated.documentsProcessed, 11);
    assert.equal(updated.obsoletePointsRemoved, info.count! - 11);
    assert.equal((await collectionStatus(store)).count, 12);
    assert.equal(
      (await store.client.retrieve(store.name, { ids: [foreign] })).length,
      1,
    );
  }
  console.log(phase, info.count, "points", summary.documentsSkipped, "skipped");
}
async function run() {
  const name = "readystate-test-" + randomUUID();
  const container = docker(
    "run",
    "-d",
    "--name",
    name,
    "-p",
    "127.0.0.1::6333",
    "-e",
    "QDRANT__TELEMETRY_DISABLED=true",
    "qdrant/qdrant:v1.16.3",
  );
  try {
    for (const phase of ["write", "reopen", "restart"]) {
      if (phase === "restart") docker("restart", container);
      const url = "http://" + docker("port", container, "6333/tcp");
      for (let i = 0; i < 60; i++) {
        if (
          await fetch(url + "/readyz")
            .then((r) => r.ok)
            .catch(() => false)
        )
          break;
        await delay(250);
      }
      execFileSync(
        process.execPath,
        [...process.execArgv, import.meta.filename, url, phase],
        { stdio: "inherit" },
      );
    }
  } finally {
    // Remove only the newly created container by its unique ID. No volume flags.
    docker("rm", "-f", container);
  }
}
if (process.argv[2]) await exercise(process.argv[2], process.argv[3]!);
else await run();
