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

const syncServer = createSyncServer<ScopeContext, ResolvedScope>({
  db,
  resolveScope: async ({ scopeId, context }) =>
    resolveSyncScope(scopeId, context.syncAuth),
  push: {
    upsertOrder: repository.tableNames,
    applyPushChanges: async ({ changes, scope, syncUpdatedAt }) =>
      repository.applyPushChanges({
        changes,
        scopeId: scope.scopeId,
        syncUpdatedAt,
      }),
  },
  pull: {
    limit: 1000,
    loadPullChanges: async ({ cursor, scope, tables }) =>
      repository.loadPullChanges({
        cursor,
        scopeId: scope.scopeId,
        tables,
      }),
  },
  status: {
    loadSyncStatus: async ({ cursor, scope }) =>
      repository.loadSyncStatus({
        cursor,
        scopeId: scope.scopeId,
      }),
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
