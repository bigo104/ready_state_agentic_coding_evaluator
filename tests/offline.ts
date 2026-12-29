import { vi } from "vitest";
for (const key of [
  "LANGSMITH_TRACING",
  "LANGCHAIN_TRACING",
  "LANGCHAIN_TRACING_V2",
])
  vi.stubEnv(key, "false");
for (const key of ["LANGSMITH_API_KEY", "LANGCHAIN_API_KEY", "OPENAI_API_KEY"])
  vi.stubEnv(key, undefined);
vi.stubGlobal(
  "fetch",
  vi.fn(() => {
    throw new Error("Offline test attempted network access");
  }),
);
