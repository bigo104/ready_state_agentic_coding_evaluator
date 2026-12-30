# Search without generating an answer

After ingestion, run `npm run rag:search -- "How do I roll back an ECS deployment?"`. Add `ecs` as a second argument to restrict results to that document. The programmatic filter also accepts `documentType` and `sourcePath`. Filters are exact matches combined with the fixture owner requirement.

```mermaid
sequenceDiagram
    participant C as CLI
    participant R as ReadyState retrieve
    participant L as LangChain OpenAIEmbeddings
    participant S as OpenAI SDK
    participant A as Hosted OpenAI
    participant Q as Qdrant
    C->>R: Question and optional metadata
    R->>Q: Validate collection before paid work
    R->>L: embedQuery with one string
    L->>S: Create embedding
    S->>A: POST embeddings via configured fetch
    A-->>S: Coordinates and optional usage
    S-->>L: Parsed response
    L-->>R: One number array
    R->>R: Validate width, finite values and nonzero length
    R->>Q: Query vector with must filters and limit
    Q-->>R: Ranked payloads and scores without vectors
    R->>R: Validate each payload with Zod
    R-->>C: Hits and separate durations
```

The question and indexed text share an embedding space. Qdrant ranks eligible points using cosine similarity. Larger scores indicate closer alignment. A score is not a probability. Top K limits chunks, so multiple rows can cite the same document. The default is five and the supported range is 1–100. No application-side sorting or collection download occurs.

`embeddingMs` includes the measured query call and local validation. `retrievalMs` measures filter construction and the local Qdrant request through receipt of the result. Collection preflight and subsequent payload parsing are outside these intervals. A successful query with no eligible data returns an empty array. A missing collection fails before spending tokens.

**Debug.** In retrieval.ts inspect `query.length` and `query.slice(0, 3)` before client.query. After it returns, watch `points.map(p => [p.payload?.documentId, p.score])`. Compare a filtered search with an unrestricted one. Both cost one query embedding under normal conditions. Neither invokes ChatOpenAI.

See the [native query API](https://api.qdrant.tech/api-reference/search/query-points).
