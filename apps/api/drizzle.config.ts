import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "drizzle-kit";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  dialect: "turso",
  schema: [
    path.resolve(__dirname, "../../packages/sync-contract/src/api-schema.ts"),
    path.resolve(
      __dirname,
      "../../packages/sync-contract/src/api-synced-schema.ts"
    ),
    path.resolve(__dirname, "../../packages/hotspot-db/src/index.ts"),
  ],
  out: "./drizzle",
  dbCredentials: {
    url: process.env.BUSINESS_TURSO_DATABASE_URL ?? "http://127.0.0.1:8080",
    authToken: process.env.BUSINESS_TURSO_AUTH_TOKEN || undefined,
  },
});
