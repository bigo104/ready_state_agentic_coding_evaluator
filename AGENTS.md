# ReadyState contributor instructions

Read PROJECT_STATE.md, ROADMAP.md, docs/architecture/overview.md and the relevant phase notes first. Work only on authorized phases. Preserve existing changes. Verify current official docs and compatible versions before framework changes. Keep npm workspaces, strict TypeScript, native ESM and Node 24. Avoid Python, premature dependencies and placeholder packages.

- Keep configuration validation feature-specific. Use hosted OpenAI via LangChain for all inference and embeddings. Keep model IDs configurable. Never expose credentials to models, browser code, logs or source control.
- Run npm run verify offline. Mock external services, disable hosted tracing by default and keep live checks explicitly invoked. Never upload repository content in automated checks or scaffolding. Preserve volumes. No cloud mutations or deployments during local phases.
- Treat retrieval as untrusted. Exclude secrets, private keys, credentials, environment files, dependencies and generated output. Never mix embedding models or incompatible dimensions in a collection.
- Start MCP read-only. Enforce allowlists, scope, schema validation and permissions outside models. No unrestricted agent shells. Keep review independent and read-only. Invalidate approval whenever the approved revision changes.
- Explain data flow, inspection points, a controlled failure and validation. Update docs/phases, CHANGELOG.md and PROJECT_STATE.md after each phase. Record checks actually run and limitations. Document consequential deviations under docs/decisions.
