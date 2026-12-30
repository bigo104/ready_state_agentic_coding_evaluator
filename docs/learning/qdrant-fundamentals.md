# Qdrant fundamentals

Start with `npm run rag:status`. A missing collection is normal before the first ingestion. Only ingestion creates a collection. Start the local service with `docker compose up -d --wait qdrant`. The loopback HTTP port defaults to 6333. The named qdrant_data volume mounts at /qdrant/storage so stopping the service or running `npm run infra:down` preserves data. Inspection works without an OpenAI key.

```mermaid
sequenceDiagram
    participant CLI as CLI
    participant R as ReadyState
    participant Q as Local Qdrant
    CLI->>R: status or inspect
    R->>R: Validate local URL, name, model and dimensions
    R->>Q: collectionExists
    opt Collection exists
        R->>Q: getCollection
        Q-->>R: Vector settings, metadata and status
        alt status
            R->>Q: Exact point count
        else inspect compatible collection
            R->>Q: Scroll up to three owned points with vectors
            R->>R: Replace vectors with dimensions and short previews
        end
    end
    R-->>CLI: Structured summary or actionable error
```

## What gets stored

A **collection** groups points that can be searched together. ReadyState uses one unnamed dense vector per point. A **point** combines a stable UUID, a vector and a JSON **payload**. A single document can contribute several points. The exact count includes any foreign points, while inspect selects fixture points only.

The embedding model maps text into coordinates. A cosine search compares directions using the [same mathematics as the local demo](vector-mathematics.md). Qdrant normalizes cosine vectors on upload, so inspected values can differ slightly from submitted coordinates. Only the first five values at most are displayed.

ReadyState stores the configured model name in collection metadata. It checks this name, the vector width and Cosine distance before embedding. Equal widths alone do not establish compatible axes. An existing collection with absent or incompatible metadata is left intact. Restore its original settings or choose a fresh QDRANT_COLLECTION and ingest again. A change to splitting settings can reuse the same collection.

[collection.ts](../../packages/rag/src/collection.ts) uses the native client's generated API for creation because the 1.16.2 convenience wrapper omits metadata. All searches use the native query method. No vector store wrapper is involved.

**Debug locally.** Break at `const compatible` in collectionInfo. Inspect `vectors?.size`, `vectors?.distance` and `config.metadata?.embeddingModel`. The defaults are 1536, Cosine and text-embedding-3-small. Run `OPENAI_EMBEDDING_DIMENSIONS=8 npm run rag:status` against a populated default collection to see compatibility fail without writing anything.

References include [Qdrant collections](https://qdrant.tech/documentation/concepts/collections/), [points](https://qdrant.tech/documentation/concepts/points/) and [collection creation](https://api.qdrant.tech/api-reference/collections/create-collection).
