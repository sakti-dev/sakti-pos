import { LibSQLStore } from "@mastra/libsql";
import { Memory } from "@mastra/memory";

export interface ChatEnv {
  AI_TURSO_AUTH_TOKEN?: string;
  AI_TURSO_DATABASE_URL: string;
}

/**
 * The AI chat store (D6, task 5.1): Mastra storage on the DEDICATED AI
 * Turso database — never the business DB — plus Observational Memory on
 * the coding-plan GLM model so long-running threads compact into
 * per-thread observations instead of unbounded raw history.
 *
 * OM `scope` stays at its default ('thread'): the 'resource' scope is
 * deprecated upstream and cross-thread observations degrade synthesis
 * quality. Tenancy isolation comes from resourceId = merchantId on
 * every memory operation.
 */
export function createChatMemory(env: ChatEnv): Memory {
  const storage = new LibSQLStore({
    id: "sakti-pos-ai-chat",
    url: env.AI_TURSO_DATABASE_URL,
    authToken: env.AI_TURSO_AUTH_TOKEN,
    // Schema is managed by scripts/init-ai-db.ts on every deploy (run from
    // the laptop, outside the Workers 50-subrequest cap). Mastra's lazy DDL
    // init re-runs ~40 tables' create/alter checks per cold start — well
    // over the cap — so it MUST stay disabled in the worker.
    disableInit: true,
  });
  return new Memory({
    storage,
    options: {
      observationalMemory: {
        model: "zai-coding-plan/glm-5.3-flash",
        // Insert a marker when a thread resumes after a gap (>= 10
        // min) so synthesis doesn't blend pre-gap context with new
        // turns as if continuous (stale-facts guard, docs-verified).
        temporalMarkers: true,
      },
    },
  });
}
