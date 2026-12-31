# Hybrid retrieval in ReadyState

Try “deployment rollback” and inspect the first few document IDs. Then try an identifier such as `idx_lantern_42`. Which ranking changes? A paraphrase can favor dense search. A rare term can favor BM25. Fusion can also demote a good first result.

## Data flow

```mermaid
flowchart TD
  A[Allowlisted fixtures] --> B[Split and verify hashes and slots]
  C[Phase 02 unnamed vectors] -->|read only| B
  B -->|compatible vectors| D[Experimental Qdrant collection]
  B -->|missing and explicitly authorized| E[LangChain OpenAI embeddings]
  E --> D
  B -->|chunk text| F[Qdrant BM25]
  F --> D
  Q[Question and authorized scope] --> G[OpenAI query embedding]
  Q --> H[Local BM25 text query]
  G --> I[Filtered dense ranking]
  H --> J[Filtered sparse ranking]
  D --> I
  D --> J
  I --> K[Qdrant RRF by point ID]
  J --> K
  I --> L[Top K chunks]
  J --> L
  K --> L
```

Phase 02 stores one unnamed array per point. Searches without a strategy still use it. Each experimental point stores a named `dense` array in the same OpenAI space and a named `sparse` vector. The query's `using` field selects the index. The same UUID and payload tie both representations to one chunk.

Initialization loads the 11 approved fixtures again. It matches the target first, then the read-only source, checking the collection schema, model, width, file hash, splitter settings, text and slot metadata. It stages all vectors before upsert, then removes obsolete owned slots only in the experiment. Use a single writer and rerun after interruption. Status checks schema and count. Rerun initialization after fixture changes to check freshness.

## BM25 on Qdrant 1.16.3

The REST client 1.16.2 sends a document with text and model `qdrant/bm25` at write and query time. Qdrant tokenizes locally. Its default English preprocessing can split punctuation and normalize terms, so an identifier match is not guaranteed. A toy sparse vector `{"indices":[17,302],"values":[1.4,0.8]}` stores two nonzero term weights. A query with only index 302 can match the second term. These numbers are illustrative.

For a term occurring f times in a chunk of length L, the document weight is

```text
f (k1 + 1) / (f + k1 (1 - b + b L / avg_len))
```

Repeated mentions give diminishing returns. Longer chunks receive a length adjustment. We retain the server defaults (k1 = 1.2, b = 0.75, estimated avg_len = 256). The estimate can differ from the actual fixture mean. Only the sparse index's `idf` modifier weights query terms by collection rarity. Statistics count chunks, including overlap. The application supplies no additional IDF.

## Fusion and candidate depth

Hybrid sends two independent filtered prefetches in one Query API request. The same owner and optional document ID, type and source path restrictions apply before ranking and on the final query. Qdrant combines ranks, so cosine, BM25 and RRF scores have separate meanings. Avoid a shared score threshold.

With default RRF, each list contributes 1 / (2 + zero-based rank) per point present. For dense [A, B] and sparse [B, C], B receives 1/3 + 1/2 = 0.8333, A receives 0.5 and C receives 0.3333. B appears once. Two different chunks of the same document remain distinct. An empty lexical ranking leaves dense order intact with RRF scores.

`RAG_CANDIDATE_LIMIT` defaults to 20 per branch and must cover K. Increasing it lets more points receive two contributions at the cost of more server work. Sparse avoids hosted latency. Hybrid adds a sparse index, two searches and fusion while retaining dense embedding cost.

## Run and inspect

With local Qdrant available, these commands need no OpenAI key.

```sh
npm run rag:status
npm run rag:hybrid:init
npm run rag:hybrid:status
npm run rag:search -- --strategy sparse "deployment rollback"
npm run rag:search -- --strategy sparse "amber-worker" ecs
```

The next commands can incur OpenAI charges. Use the first only when compatible vectors are missing. It embeds only missing approved chunks and writes to the experimental collection.

```sh
npm run rag:hybrid:init -- --embed-missing
npm run rag:search -- --strategy dense "deployment rollback"
npm run rag:search -- --strategy hybrid "deployment rollback"
npm run rag:compare
```

For a controlled failure run `RAG_CANDIDATE_LIMIT=2 RAG_TOP_K=5 npm run rag:search -- --strategy sparse "rollback"`. Expect a candidate limit error before search. Remove the overrides and retry.

Use **Offline tests** and set breakpoints under `packages/rag/src`.

| Location                      | Inspect                                                                  |
| ----------------------------- | ------------------------------------------------------------------------ |
| hybrid.ts, reusable           | Compare chunk IDs, hashes and widths. A stale row contributes no vector. |
| search.ts, queryPlan          | Watch strategy, cache.size and depth. Inspect both prefetch filters.     |
| search.ts, after client.query | Inspect point IDs and scores in server order.                            |
| compare.ts, after searchNamed | Follow representationMs, retrievalMs and totalMs.                        |
| evaluation.ts, scoreAtK       | Compare ranked slots with distinct matching IDs.                         |

Keep keys, clients, headers and full vectors out of debugger output.

## Reading the benchmark

The original 15 cases and 10 [challenge cases](../../evaluations/datasets/challenge.json) run against the same experimental collection and owner. Expected IDs are validated against loaded fixtures before spending tokens. Each strategy returns five chunks once per case. Prefixes of length 1, 3 and 5 feed the original scoring function. The quality table averages answerable cases separately by dataset.

- Hit rate counts questions with any relevant document in the prefix.
- Recall divides distinct relevant documents found by the number expected.
- Precision divides that same count by K, even for short lists.
- MRR averages the reciprocal of the first relevant one-based rank, with zero for a miss.

For [ecs, ecs, alb] with both documents expected, precision at 3 is 2/3 and recall is 1. Repeats consume slots. Even a chunk lacking the actual answer can earn credit for its document. The four unsupported cases appear separately for inspection. Retrieved neighbors alone do not establish support.

Latency includes all questions. Representation time covers client preparation and any embedding call. Retrieval includes network time, server-side BM25 encoding, search, fusion when used and payload validation. Total spans both intervals and excludes collection checks and reporting. Compare retrieval times separately. Dense runs first and pays the embedding cost. Hybrid reuses the vector, so its measured total understates standalone latency. A run-scoped cache shares identical questions across datasets. Provider metrics count actual requests and reported tokens once, with coverage shown. No generation or judge runs.

## Official references

- [Qdrant BM25 sparse inference](https://qdrant.tech/documentation/inference/inference-bm25/)
- [Sparse indexing and IDF](https://qdrant.tech/documentation/manage-data/indexing/#idf-modifier)
- [Hybrid queries and RRF](https://qdrant.tech/documentation/search/hybrid-queries/)
- [Qdrant JavaScript client](https://github.com/qdrant/qdrant-js)
