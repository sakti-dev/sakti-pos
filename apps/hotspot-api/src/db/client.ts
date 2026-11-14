import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";

/** Minimal env slice the DB needs (from wrangler vars + secrets). */
export interface DbEnv {
  TURSO_AUTH_TOKEN?: string;
  TURSO_DATABASE_URL?: string;
}

/** Build the Drizzle client. Fail fast with a clear message if not configured. */
export const createDb = (env: DbEnv) => {
  const url = env.TURSO_DATABASE_URL;
  if (!url) {
    throw new Error(
      "TURSO_DATABASE_URL kosong — isi .dev.vars (local) atau wrangler vars/secret (production)."
    );
  }
  const client = createClient({
    authToken: env.TURSO_AUTH_TOKEN,
    url,
  });
  // drizzle-orm 0.45: positional client form (single-object form is a v1 RC API)
  return drizzle(client);
};

export type Db = ReturnType<typeof createDb>;
