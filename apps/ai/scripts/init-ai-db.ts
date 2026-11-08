import { createClient } from "@libsql/client";
import { LibSQLStore } from "@mastra/libsql";

/**
 * Pre-create the Mastra chat/OM tables in the AI DB. LibSQLStore creates
 * its schema lazily on first chat — this makes the tables exist right
 * after deploy instead. Idempotent (CREATE TABLE IF NOT EXISTS under the
 * hood); safe to run on every deploy.
 *
 * Env: AI_TURSO_DATABASE_URL + AI_TURSO_AUTH_TOKEN (see packages/deploy/.env).
 */
const url = process.env.AI_TURSO_DATABASE_URL;
const authToken = process.env.AI_TURSO_AUTH_TOKEN;
if (!url) {
  console.error("[init-ai-db] AI_TURSO_DATABASE_URL missing");
  process.exit(1);
}
console.log(`[init-ai-db] target: ${url.replace(/^turso:\/\//, "libsql://")}`);

const storage = new LibSQLStore({
  id: "sakti-pos-ai-chat",
  url: url.replace(/^turso:\/\//, "libsql://"),
  authToken,
});
await storage.init();
console.log("[init-ai-db] Mastra schema ready");

// Report what actually exists now.
const client = createClient({ url, authToken });
const tables = await client.execute(
  `SELECT name FROM sqlite_master
   WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'
     AND name NOT LIKE '\\_\\_turso%' ESCAPE '\\'
   ORDER BY name`
);
console.log(
  `[init-ai-db] ${tables.rows.length} table(s): ${tables.rows.map((r) => r.name).join(", ")}`
);
