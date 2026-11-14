import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";

/** Minimal env slice the DB needs (from wrangler vars + secrets). */
export interface DbEnv {
  TURSO_DATABASE_URL?: string;
  TURSO_AUTH_TOKEN?: string;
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
  // drizzle-orm v1 RC: single-object form; `schema` no longer exists here
  // (renamed `relations`, RQBv2) and we don't use relational queries.
  return drizzle({ client });
};

export type Db = ReturnType<typeof createDb>;
