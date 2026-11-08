import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * Vitest runner for apps/ai (migrated from bun test — vitest's vi shim is
 * the repo-wide standard; bun's shim wipes mock implementations on
 * clearAllMocks). Uses the same tsconfig path mappings as the worker.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@sync-contract/api-schema": path.resolve(
        import.meta.dirname,
        "../../packages/sync-contract/src/api-schema.ts"
      ),
      "@sync-contract/generated": path.resolve(
        import.meta.dirname,
        "../../packages/sync-contract/generated"
      ),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/__test__/**/*.test.ts"],
  },
});
