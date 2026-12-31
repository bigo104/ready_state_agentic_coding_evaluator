# ReadyState project state

Phases 00 and 01 implemented. [Phase 01.5](docs/phases/01.5.md) educational documentation complete. [Phase 02](docs/phases/02.md) implemented. [Phase 02.5](docs/phases/02.5.md) implemented. Phase 03 remains unstarted. See [roadmap](ROADMAP.md) for all remaining work and [architecture](docs/architecture/overview.md) for intended boundaries.

- Node 24.17.0, npm 11.13.0, TypeScript 6.0.3, tsx, ESLint 10, typescript-eslint, Prettier 3 and Vitest 5. Exact versions in package-lock.json.
- Four private ESM workspaces. Zod 4 checks feature settings and structured output. LangChain core 1.5.7 and OpenAI 1.9.1 provide Responses and embeddings. Hosted OpenAI only. No local inference. Tracing defaults off.
- CLI examples cover text, risk assessment, single and batch documents, query vectors and timed in-memory cosine ranking. Qdrant v1.16.3 is required for persistent RAG. MySQL 8.4 remains optional.
- Run npm ci then npm run verify. See [README](README.md) for live commands and [debugging](docs/learning/debugging.md) for breakpoints.

## Phase 02 — persistent fixture RAG

- packages/rag uses @qdrant/js-client-rest 1.16.2, @langchain/textsplitters 1.0.2, Zod and existing AI factories. Ten Markdown documents and one text document are explicitly authorized. No general repository scan.
- The collection stores model identity, dimensions and Cosine distance. Stable chunk slots, file hashes and splitting settings control incremental ingestion. Cleanup follows confirmed replacement writes. Use one writer and retry interrupted refreshes.
- Start with npm run rag:status and npm run test:qdrant. See [README](README.md) for paid commands and [debugging](docs/phases/02.md) for the walkthrough. No live evaluation results are recorded.

### Phase 02 verification

npm run verify passed type checking, lint, formatting, all 14 offline tests and compilation. Prettier resolved the four historical formatting differences. Compose configuration and workspace resolution passed. A read-only local status check found no readystate_dev collection. Paid ingestion, hosted generation and live quality metrics remain unverified.

npm run test:qdrant passed with synthetic three-dimensional HTTP responses and an isolated Qdrant v1.16.3 container. At size 350 and overlap 40, 31 points survived a new application process and a container restart. Both repeat runs skipped all 11 documents. Filtered retrieval, keyless inspection and removal of obsolete slots while retaining an unrelated point passed. No existing containers or volumes were changed.

## Historical verification

Phase 01.5 changed comments and documentation only. TypeScript syntax matched HEAD after removing comments in all four AI modules. The five worked cosine scores matched the implementation. No dependencies were installed and no live API requests were made.

During Phase 01.5, npm run verify passed type checking and linting, then stopped at the formatting check. Pre-existing differences remain in apps/cli/src/main.ts, packages/ai/package.json, packages/config/src/index.ts and tests/examples.test.ts. All six offline tests and the build passed separately.

### Earlier foundation checks

Workspace dependencies resolved. Type checking, linting, formatting check, six mocked tests and compilation passed. Docker Compose configuration validated. Blank-key checks reached the configuration guard for all demos and smoke tests. Git ignore checks covered environment files, AWS credentials and private keys.

Live OpenAI and tracing remain untested. Containers were not started and runtime health and persistence are unverified. No AWS operations or deployments. Persistent retrieval was added in Phase 02. Agents, graph, MCP servers and UI remain future work.

## Phase 02.5 — hybrid fixture retrieval

The [experimental collection](docs/learning/hybrid-retrieval.md) uses native Qdrant BM25, one IDF modifier, named cosine vectors and RRF. Reuse-only initialization copied all 12 local points without OpenAI calls. Phase 02 stayed read-only. Explicit strategies use the experiment. Existing default searches retain the original collection.

Type checking, lint, 20 offline tests, compilation and isolated Docker integration passed. Repository verification stops at the existing MySQL fixture newline difference. The [phase notes](docs/phases/02.5.md) record runtime checks and outstanding paid validation. No live quality comparison has been made.
