# Follow one document into Qdrant

`npm run rag:ingest` reads only the explicit allowlist in [loader.ts](../../packages/rag/src/loader.ts). It includes ten synthetic Markdown files and one text file. Extra files, including the fixture README, are ignored. Never put private content into a fixture. Regular-file checks and basic secret-pattern checks are safeguards, not a comprehensive secret scanner.

```mermaid
sequenceDiagram
    participant R as ReadyState
    participant N as Node fs and crypto
    participant L as LangChain
    participant S as OpenAI SDK
    participant A as OpenAI API
    participant Q as Local Qdrant
    R->>Q: Ensure compatible collection and page through owned payloads
    loop Each allowed file
        R->>N: Open regular file and SHA-256 hash UTF-8 content
        N-->>R: Document and hash
        R->>R: Check slots, hashes and settings
        opt New, changed or incomplete
            R->>L: RecursiveCharacterTextSplitter.splitText
            L-->>R: Ordered chunks
            R->>R: Attach source metadata and deterministic IDs
            R->>L: embedDocuments over chunk texts
            loop Each HTTP batch
                L->>S: Request embeddings
                S->>A: POST embeddings via metrics hook
                A-->>S: Vectors and available usage
                S-->>L: Parsed response
            end
            L-->>R: Ordered vector rows
            R->>R: Validate rows and pair by index
            R->>Q: Upsert all replacement points and wait
            Q-->>R: Completed
            R->>Q: Remove surplus owned IDs if any
        end
    end
    opt Explicit sync with successful nonempty scan
        R->>Q: Delete missing fixture points by ID and owner
    end
```

## Identity and change detection

| Field       | Example or rule                           | What it tracks                                                 |
| ----------- | ----------------------------------------- | -------------------------------------------------------------- |
| sourcePath  | knowledge/fixtures/ecs.md                 | Repository-relative provenance                                 |
| documentId  | ecs                                       | File stem used in citations and evaluation. Keep stems unique. |
| chunkIndex  | 0                                         | Zero-based position within this document                       |
| chunkId     | UUIDv8 derived from owner, path and index | Stable point slot across edits                                 |
| contentHash | SHA-256 of complete file text             | Content version shared by all chunks                           |
| chunkCount  | Number of rows for the document           | Detects truncated writes and trailing obsolete slots           |
| indexedAt   | ISO timestamp created when splitting      | Time this version was prepared                                 |

An **upsert** inserts a missing ID or replaces an existing one. Stable slots prevent duplicate points on retries. A rename changes the path and therefore the UUIDs. Update the allowlist and explicitly synchronize old paths.

The [recursive splitter](https://docs.langchain.com/oss/javascript/integrations/splitters/recursive_text_splitter) tries larger text boundaries before smaller ones. Defaults are 1,000 JavaScript UTF-16 code units per chunk with a target overlap of 150. Overlap carries boundary context into a neighbor and can repeat billable text. Actual overlap can be smaller at paragraph boundaries. Neither setting measures tokens. Overlap must be nonnegative and strictly less than size.

## Failure and cost

A changed hash, width, model, chunk size, overlap or incomplete slot set invalidates reuse. Collection compatibility is checked first. Width or model changes require a compatible new collection. Unchanged runs still read files and local payloads. No unchanged document is sent to OpenAI.

A failed embedding leaves prior points intact. Upsert and deletion are separate writes. A failure between them can temporarily expose mixed versions. Run one writer at a time and retry before serving results. An excess slot prevents a false skip. A document is processed only after cleanup succeeds. `--sync` removes previously owned files missing from a successful scan, while normal ingestion only trims surplus chunks on updated files. Empty scans and failed scans do not trigger missing-file cleanup.

`requests` counts HTTP attempts. `usageByRequest` retains reported usage. `reportedTokens` sums only returned total_tokens, and `requestsWithTokenTotals` indicates coverage. Counts are not price estimates. A large batch can produce multiple responses for one measured operation.

**Offline exercise.** In VS Code run Offline tests. In the “skips complete files” test, watch `doc.contentHash === rows[0]?.contentHash` in ingestion.ts. The second pass skips every file. A simulated short vector then fails before upsert. See [breakpoint guide](../phases/02.md).
