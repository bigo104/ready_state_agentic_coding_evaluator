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
