# Follow one request

Start the Offline tests launch configuration in VS Code. Use these breakpoints in order.

1. In packages/config/src/index.ts stop after safeParse. Check success and issue paths. Avoid expanding environment objects containing secrets.
2. In packages/ai/src/openai.ts step through createChatClient or createEmbeddingClient. Stop at response.clone inside createConfiguration and inspect metrics.status and metrics.usage. The original body remains available to the SDK.
3. Stop at assessment.parse or at the vector length check. Inspect dimensions, batch count and a small slice only.
4. In packages/ai/src/similarity.ts stop at the score calculation. Compare dot and magnitudes, then inspect sorted IDs in embedExample. The mocked ranking test deliberately makes database the best match.
5. In apps/cli/src/main.ts inspect output before serialization during an explicitly selected live demo.

For a controlled failure run OPENAI_API_KEY='' npm run demo:chat. Expect exit 1 and the variable name before any network request. Step through the mocked 401 test to inspect failure handling. Set a breakpoint on the zero-vector test to see why cosine is undefined. Re-run npm run verify after edits.
