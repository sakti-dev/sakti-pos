import { defineConfig } from "drizzle-kit";

// Credentials come from process env. Local runs load .dev.vars via bun:
//   bun run db:generate   (no credentials needed)
//   bun run db:migrate    (bun --env-file=.dev.vars drizzle-kit migrate)
const url = process.env.TURSO_DATABASE_URL ?? "";
const authToken = process.env.TURSO_AUTH_TOKEN ?? "";

if (!(url && authToken)) {
  console.warn(
    "drizzle.config: TURSO_DATABASE_URL / TURSO_AUTH_TOKEN kosong — `generate` jalan, tapi `migrate`/`push` akan gagal. Isi .dev.vars dulu."
  );
}

export default defineConfig({
  dbCredentials: { authToken, url },
  dialect: "turso",
  out: "./drizzle",
  schema: "./src/db/schema.ts",
});
