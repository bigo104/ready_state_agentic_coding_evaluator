# ReadyState project state

Phases 00 and 01 implemented. [Phase 01.5](docs/phases/01.5.md) educational documentation complete. Phase 02 pending approval. See [roadmap](ROADMAP.md) for all remaining work and [architecture](docs/architecture/overview.md) for intended boundaries.

- Node 24.17.0, npm 11.13.0, TypeScript 6.0.3, tsx, ESLint 10, typescript-eslint, Prettier 3 and Vitest 5. Exact versions in package-lock.json.
- Three private ESM workspaces. Zod 4 checks feature settings and structured output. LangChain core 1.5.7 and OpenAI 1.9.1 provide Responses and embeddings. Hosted OpenAI only. No local inference. Tracing defaults off.
- CLI examples cover text, risk assessment, single and batch documents, query vectors and timed in-memory cosine ranking. MySQL 8.4 and Qdrant v1.16.3 are optional Compose services with persistent volumes.
- Run npm ci then npm run verify. See [README](README.md) for live commands and [debugging](docs/learning/debugging.md) for breakpoints.

## Verification

Phase 01.5 changed comments and documentation only. TypeScript syntax matched HEAD after removing comments in all four AI modules. The five worked cosine scores matched the implementation. No dependencies were installed and no live API requests were made.

During Phase 01.5, npm run verify passed type checking and linting, then stopped at the formatting check. Pre-existing differences remain in apps/cli/src/main.ts, packages/ai/package.json, packages/config/src/index.ts and tests/examples.test.ts. All six offline tests and the build passed separately.

### Earlier foundation checks

Workspace dependencies resolved. Type checking, linting, formatting check, six mocked tests and compilation passed. Docker Compose configuration validated. Blank-key checks reached the configuration guard for all demos and smoke tests. Git ignore checks covered environment files, AWS credentials and private keys.

Live OpenAI and tracing remain untested. Containers were not started and runtime health and persistence are unverified. No AWS operations or deployments. No persistent retrieval, agents, graph, MCP servers or UI.

## Recommended Phase 02

Use only synthetic fixtures first. Validate collection model and dimensions before writes, require a new collection or controlled reindex for incompatible changes, and persist text with documentId, chunkId, sourcePath, contentHash, commitHash, branch, language, documentType, embeddingModel, embeddingDimensions and indexedAt where available. Skip unchanged content before embedding. Verify idempotent upsert, attributed top-k search and restart persistence. Keep network checks opt-in. Defer general repository ingestion until exclusions and trust boundaries are tested.
