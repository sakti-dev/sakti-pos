import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * Vitest runner for API tests that need vitest mock semantics (the AI
 * authorize route: bun test's vi shim wipes mock implementations on
 * clearAllMocks). Files: **\/*.vitest.ts — bun test ignores this pattern,
 * so both runners coexist: `bun test` (bun:test files) + `vitest run`.
 */
export default defineConfig({
  resolve: {
    alias: {
      "@sync-contract/api-schema": path.resolve(
        import.meta.dirname,
        "../../packages/sync-contract/src/api-schema.ts"
      ),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/__test__/**/*.test.ts"],
  },
});
