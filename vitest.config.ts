import { defineConfig } from "vitest/config";
export default defineConfig({
  ssr: { resolve: { conditions: ["readystate", "node", "import"] } },
  test: { include: ["tests/**/*.test.ts"], setupFiles: ["tests/offline.ts"] },
});
