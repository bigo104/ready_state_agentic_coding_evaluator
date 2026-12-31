# ReadyState

A TypeScript learning project for an engineering platform with independent implementation, review, release and analysis roles. See the [Phase 01.5 learning guide](docs/phases/01.5.md) for the AI debugging exercises. Phases 00 and 01 provide a CLI, synthetic examples and local infrastructure.

## First run

Use Node 24 LTS with npm 11. From this directory run

```sh
npm ci
npm run verify
```

Verification runs type checking, linting, formatting checks, mocked Vitest tests and the workspace build. No keys, Docker, hosted tracing or local model required. Use `npm run format` to rewrite formatting. Run checks individually with `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` and `npm run build`.

## Optional hosted examples

Copy the template with `cp -n .env.example .env`. Set OPENAI_API_KEY locally. Keep LANGSMITH_TRACING false unless approved to upload prompts and outputs. Shell variables take precedence. Each command below makes billable OpenAI requests with synthetic inputs.

```sh
npm run demo:chat
npm run demo:structured
npm run demo:embeddings
npm run demo:similarity
npm run test:integration
```

The smoke command checks nonempty text, a validated risk assessment, and single, batch and query vector shapes. It exits on the first failure. For compiled execution after building, use `node --env-file=.env apps/cli/dist/main.js chat` (also live).

## Optional local storage

With Docker Compose v2, set distinct MYSQL_PASSWORD and MYSQL_ROOT_PASSWORD in .env before starting. Use simple random alphanumeric values to avoid shell interpolation. Neither database is needed by the AI examples.

```sh
docker compose config --quiet
npm run infra:up
npm run infra:status
npm run infra:down
```

MySQL listens on 127.0.0.1:3306 by default and Qdrant on 127.0.0.1:6333. Startup waits for health checks. Shutdown preserves named volumes. Initial MySQL credentials persist in the volume. Changing .env alone will not rotate them. Avoid sharing rendered Compose configuration because it contains passwords.

Start with the [foundation](docs/phases/00.md), [OpenAI walkthrough](docs/phases/01.md) and [debugging guide](docs/learning/debugging.md). See [project state](PROJECT_STATE.md), [architecture](docs/architecture/overview.md) and [roadmap](ROADMAP.md) for the next session.

## Phase 02 — persistent retrieval

Node 24, npm ci and Docker Compose are sufficient for local checks. Use the existing .env or copy the template as above. The fixture pipeline uses Qdrant alone. Read the [learning and debugger guide](docs/phases/02.md) before running paid commands.

```sh
docker compose up -d --wait qdrant
npm run rag:status
npm run test:qdrant
```

Status and inspection are read-only and require no OpenAI key. The isolated test creates and removes only its temporary Docker container, with mocked provider responses. A missing collection before first ingestion is expected.

### Hosted operations and cost

Set OPENAI_API_KEY and an accessible OPENAI_CHAT_MODEL supporting structured Responses. Check QDRANT_URL and QDRANT_COLLECTION. The following sequence includes paid calls. Only inspect is free of model calls in this block.

```sh
npm run rag:ingest
npm run rag:inspect
npm run rag:search -- "How do I roll back an ECS deployment?"
npm run rag:search -- "Which revision was healthy?" ecs
npm run rag:ask -- "How does ReadyState handle failed deployments?"
npm run rag:evaluate
npm run test:rag:live
```

- Ingestion creates a missing collection, sends only new or changed authorized synthetic fixtures for embedding and writes local points. Repeating it skips complete unchanged files. Use `npm run rag:ingest -- --sync` only when intentionally removing stored points for missing fixtures. This can also embed changed files.
- Search sends the question for one embedding. Its optional second argument filters by document ID. Evaluation runs 15 such queries without chat. Ask and the live test also send selected evidence to ChatOpenAI when available.
- Defaults are RAG_CHUNK_SIZE=1000, RAG_CHUNK_OVERLAP=150, RAG_TOP_K=5 and RAG_CONTEXT_CHARS=6000. Text limits count UTF-16 code units. Use a new collection when changing embedding model or dimensions. See [collection compatibility](docs/learning/qdrant-fundamentals.md).
- CLI scripts run through tsx without rebuilding. Keep tracing disabled unless approved. Never put private content into fixture files or questions.

## Phase 02.5 — hybrid retrieval

See the [walkthrough](docs/learning/hybrid-retrieval.md) and [verification notes](docs/phases/02.5.md). Keep `QDRANT_HYBRID_COLLECTION=readystate_hybrid_dev` separate from Phase 02. Start with local Qdrant and these keyless commands.

```sh
npm run rag:hybrid:init
npm run rag:hybrid:status
npm run rag:search -- --strategy sparse "deployment rollback"
```

Initialization reuses compatible vectors. If any are missing, `npm run rag:hybrid:init -- --embed-missing` can incur embedding charges. Set `RAG_CANDIDATE_LIMIT` (default 20) at least as high as `RAG_TOP_K` and at least 5 for comparison.

These commands can also incur OpenAI embedding charges.

```sh
npm run rag:search -- --strategy dense "deployment rollback"
npm run rag:search -- --strategy hybrid "deployment rollback"
npm run rag:compare
```

Explicit strategies use the experimental collection. Omitting the strategy retains the original dense collection. Comparison runs 25 questions without generation and shares query embeddings between dense and hybrid.
