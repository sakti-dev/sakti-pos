/**
 * Typed bindings for the AI worker. Regenerate with `bun run cf-typegen`
 * after changing wrangler.jsonc. Secrets (ZHIPU_API_KEY, SUBQ_API_KEY,
 * INTERNAL_KEY) are set via `wrangler secret put` and appear here so code
 * can read them off the Env binding — never from process.env.
 */
interface Env {
	/** Worker-to-worker binding to the api worker (prod). Falls back to a
	 * plain fetch against API_URL when absent (local/dev/test). */
	API?: Fetcher;
	API_URL: string;
	NODE_ENV: string;
	/** Shared secret for the apps/api authorize handshake (D2). */
	INTERNAL_KEY?: string;
	/** z.ai key for the GLM synthesis model (model router: ZHIPU_API_KEY). */
	ZHIPU_API_KEY?: string;
	/** SubQ key for the snap decision model (the router loop engine, D4). */
	SUBQ_API_KEY?: string;
	/** Dedicated AI chat DB (turso dev :8082 locally; sakti-pos-ai remotely). */
	AI_TURSO_DATABASE_URL: string;
	AI_TURSO_AUTH_TOKEN?: string;
	/** Read-only connection to the business Turso DB for analytics tools. */
	BUSINESS_TURSO_DATABASE_URL: string;
	BUSINESS_TURSO_AUTH_TOKEN?: string;
}
