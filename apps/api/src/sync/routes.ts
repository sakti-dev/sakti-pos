import { createSyncServer } from "baresync/server";
import { Elysia } from "elysia";
import { db } from "../db";
import { repository } from "./service";
import {
  authenticateSyncRequest,
  resolveSyncScope,
  type SyncAuth,
} from "./sync-auth";

interface ScopeContext {
  syncAuth: SyncAuth;
}

interface ResolvedScope {
  merchantId: string;
  scopeId: string;
  scopeType: "merchant" | "outlet";
}

/**
 * Baresync's error envelope carries only `error.message` — drizzle's
 * "Failed query: ..." text — and swallows `error.cause`, which holds the
 * actual driver error (e.g. Turso's real complaint). Without this log a
 * worker-side sync 500 is undiagnosable: nothing but the SQL text survives.
 * Visible in `wrangler tail` and `logs/api.log`.
 */
function logSyncError(kind: string, error: unknown): void {
  const chain: string[] = [];
  const stacks: (string | undefined)[] = [];
  let current = error;
  for (let depth = 0; current instanceof Error && depth < 5; depth++) {
    chain.push(`${current.name}: ${current.message}`);
    // message alone hides WHERE the error came from (e.g. a bare TypeError
    // with no cause) — the stack's first frames are the actual culprit site.
    stacks.push(current.stack?.split("\n").slice(0, 4).join(" | "));
    current = current.cause as Error | undefined;
  }
  console.log(
    JSON.stringify({
      lvl: "error",
      origin: "API",
      msg: "sync_failed",
      kind,
      chain,
      stacks,
    })
  );
}

const syncServer = createSyncServer<ScopeContext, ResolvedScope>({
  db,
  resolveScope: async ({ scopeId, context }) =>
    resolveSyncScope(scopeId, context.syncAuth),
  push: {
    upsertOrder: repository.tableNames,
    applyPushChanges: async ({ changes, scope, syncUpdatedAt }) => {
      try {
        return await repository.applyPushChanges({
          changes,
          scopeId: scope.scopeId,
          syncUpdatedAt,
        });
      } catch (error) {
        logSyncError("push", error);
        throw error;
      }
    },
  },
  pull: {
    limit: 1000,
    loadPullChanges: async ({ cursor, scope, tables }) => {
      try {
        return await repository.loadPullChanges({
          cursor,
          scopeId: scope.scopeId,
          tables,
        });
      } catch (error) {
        logSyncError("pull", error);
        throw error;
      }
    },
  },
  status: {
    loadSyncStatus: async ({ cursor, scope }) => {
      try {
        return await repository.loadSyncStatus({
          cursor,
          scopeId: scope.scopeId,
        });
      } catch (error) {
        logSyncError("status", error);
        throw error;
      }
    },
  },
});

const syncAuthenticated = new Elysia({ name: "sync-authenticated" })
  .derive(async ({ request, status }) => {
    const result = await authenticateSyncRequest(request);
    if (!result.ok) {
      return status(result.status, result.body);
    }
    return { syncAuth: result.auth };
  })
  .as("plugin");

export const syncRoutes = new Elysia({ prefix: "/api/v1/sync/v1" })
  .use(syncAuthenticated)
  .post("/push", { parse: "none" }, (c) =>
    syncServer.push(c.request, { syncAuth: c.syncAuth })
  )
  .post("/pull", { parse: "none" }, (c) =>
    syncServer.pull(c.request, { syncAuth: c.syncAuth })
  )
  .post("/status", { parse: "none" }, (c) =>
    syncServer.status(c.request, { syncAuth: c.syncAuth })
  );
