# Follow an AI operation from npm to stdout

Read the diagrams in order. The first shows entry into the CLI, the second expands one measured call, and the last two show how the examples use those calls. Everything runs locally except the OpenAI service in the second diagram. This assumes the default disabled tracing. The commands below are live and billable. To study them offline, use the [debugger exercises](debugging-ai-operations.md).

## 1. Select one path

Each root script runs `npm run dev -- <action>`. Node loads the optional .env, enables the readystate export condition for workspace TypeScript source and registers tsx. [main.ts](../../apps/cli/src/main.ts) reads `process.argv[2]`. The config package is statically imported. The AI import waits until tracing is configured.

```mermaid
sequenceDiagram
    participant N as npm and Node
    participant C as CLI main
    participant Z as readConfig and Zod
    participant A as AI index
    N->>C: Start with action
    C->>C: Check supported command
    C->>Z: Validate tracing settings
    Z-->>C: Tracing flags and optional project
    C->>C: Set tracing flags
    C->>A: await import("@readystate/ai")
    A-->>C: generate and embedExample
    alt chat or structured
        C->>A: generate(action === "structured")
    else embeddings or similarity
        C->>A: embedExample(action === "similarity")
    end
    A-->>C: Resolved result after operations below
    C->>C: Print indented JSON
```

## 2. Expand one measured call

Follow [index.ts](../../packages/ai/src/index.ts) into [openai.ts](../../packages/ai/src/openai.ts) and [metrics.ts](../../packages/ai/src/metrics.ts). Each `generate` or `embed` invocation has its own client and metrics object. The factory captures the object in a fetch closure and returns the same reference to the operation. Construction sends no prompt.

```mermaid
sequenceDiagram
    participant A as generate or embed
    participant F as Client factory
    participant Z as readConfig
    participant M as measure
    participant R as Async callback
    participant L as LangChain
    participant S as OpenAI SDK
    participant H as Custom fetch
    participant O as Hosted OpenAI
    A->>F: Create chat or embedding client
    F->>Z: Validate just the relevant settings
    Z-->>F: Validated options
    F->>F: Create metrics with requested model
    F->>L: Construct client with custom fetch capturing metrics
    F-->>A: Client and metrics, plus dimensions for embeddings
    A->>M: Pass operation, metrics and callback
    M->>M: Start clock and define report
    M->>R: Call run once and await
    R->>L: invoke, embedDocuments or embedQuery
    L->>S: Submit provider request
    S->>H: Call configured fetch
    H->>O: Global fetch POST /v1/responses or /v1/embeddings
    O->>O: Generate output or vectors
    O-->>H: HTTP response
    H->>H: Record status
    opt HTTP success
        H->>H: Parse cloned body and assign usage and responseModel
    end
    H-->>S: Original response with unread body
    S-->>L: Parsed payload or error
    L-->>R: Message, structured data, vectors or rejection
    alt Valid result
        R->>R: Check text, schema or vector shape
        R-->>M: Fulfill with validated value
        M->>M: Print success metrics to stdout
        M-->>A: Return same value
    else Request or validation failure
        R-->>M: Reject
        M->>M: Print category and available metrics to stderr
        M-->>A: Throw sanitized error
    end
```

The SDK reads the original stream once. Reading a clone lets the hook see provider usage before LangChain reduces an embedding response to vectors. Missing fields serialize as omitted when undefined. A transport failure can precede any HTTP status. An invalid structured response can fail after a 200. Configuration errors occur before `measure`. On rejection the CLI reports a safe message and sets exit code 1.

## 3. Text and structured output

```mermaid
sequenceDiagram
    participant C as CLI
    participant G as generate
    participant M as Measured callback
    participant L as LangChain and provider path
    C->>G: Select structured flag
    G->>M: Start chat or structured operation
    alt npm run demo:chat
        M->>L: client.invoke(prompt)
        L-->>M: Message
        M->>M: Check trimmed text is nonempty
        M-->>G: Original text
    else npm run demo:structured
        M->>L: Prepare strict JSON schema then invoke prompt
        L-->>M: Structured result
        M->>M: Locally run assessment.parse
        M-->>G: Validated risk and reason
    end
    G-->>C: Result after metrics line
    C->>C: Print JSON string or object
```

Both send the same synthetic migration question. `withStructuredOutput` configures the runnable locally. Only `invoke` sends the prompt. The local schema accepts low, medium or high risk and trims the reason before requiring a nonempty string.

## 4. Embeddings and ranking

```mermaid
sequenceDiagram
    participant C as CLI
    participant E as embedExample
    participant B as embed via measure and provider
    participant R as Local rank and cosine
    C->>E: Start outer timer
    alt npm run demo:embeddings
        E->>B: single via embedDocuments with deploy
        B-->>E: One row
        E->>B: batch via embedDocuments with database and ui
        B-->>E: Two rows in input order
    else npm run demo:similarity
        E->>B: batch via embedDocuments with all three texts
        B-->>E: Three rows in input order
    end
    E->>B: query via embedQuery
    B-->>E: One vector wrapped as one row
    E->>E: Take row zero as target and build search preview
    alt Similarity
        E->>R: rank(vectors, target)
        R->>R: Attach IDs by index and score each full row
        R->>R: Sort descending
        R-->>E: IDs, dimensions, previews and scores
        E-->>C: Search, results and outer durationMs
    else Embeddings
        E-->>C: Single, batch and search previews
    end
    C->>C: Print final JSON after individual metrics lines
```

With dimension `D`, `embedDocuments` resolves to an N × D matrix. `embedQuery` resolves to one D-element array. The helper wraps that array to share the same checks for row count, width and finite numbers. The caller takes `[0]` to recover the query. Only text goes into embedding inputs. The IDs remain local. No database participates.

## Count the requests

Expected successful path with current fixtures, one run per command, valid configuration and tracing off.

| Command                   | Logical LangChain calls         | Responses POSTs | Embedding POSTs | Vectors returned |
| ------------------------- | ------------------------------- | --------------: | --------------: | ---------------: |
| `npm run demo:chat`       | 1 invoke                        |               1 |               0 |                0 |
| `npm run demo:structured` | 1 structured invoke             |               1 |               0 |                0 |
| `npm run demo:embeddings` | 2 embedDocuments + 1 embedQuery |               0 |               3 |    1 + 2 + 1 = 4 |
| `npm run demo:similarity` | 1 embedDocuments + 1 embedQuery |               0 |               2 |        3 + 1 = 4 |

The current document groups each fit in one HTTP batch. The factories set `maxRetries: 0`. Larger groups could split across POSTs and enabling retries could add attempts. A failed call can stop subsequent operations. Count physical requests at the fetch hook. One metrics line counts a logical operation, and usageByRequest retains available usage across responses. The status and responseModel fields describe individual responses. Cloning a response creates no extra request.

The per-operation timer begins after factory setup and ends when the report is built. The similarity timer spans setup, the sequential requests, metric logging, preview creation and [local ranking](vector-mathematics.md). It excludes printing the final CLI result. The embeddings branch returns no outer duration.
