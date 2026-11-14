import { Elysia, t } from "elysia";

import { buildSplitDeps, handleSplit } from "./routes/split";
import type { SplitBody, TenantRuntimeConfig } from "./routes/split";
import { getTenantPublicConfig, parseTenantsJson } from "./routes/tenant";
import { serveSpa } from "./spa";

/**
 * Exported (not compiled inline) for build-time AOT: build.ts compiles route
 * handlers for workerd via elysia/plugin/aot/esbuild.
 * Docs: https://next.elysiajs.com/integrations/cloudflare-worker/
 */
export const app = new Elysia()
  .get("/", () => "umkm-hotspot api")
  .get("/api/v1/health", () => ({ ok: true }))
  .post(
    "/api/v1/split",
    {
      // Elysia v2 RC argument order: (path, hook, handler)
      body: t.Object({
        p: t.String(),
        sig: t.String(),
        splitCount: t.Number(),
      }),
    },
    async ({ body, set }) => {
      // Bindings accessed lazily inside the handler (see comment above the
      // default export in earlier revisions) — workerd-only module must not
      // be resolved by the esbuild AOT step.
      const { env } = await import("cloudflare:workers");
      const deps = buildSplitDeps(env);
      const outcome = await handleSplit(deps, body as SplitBody);
      set.status = outcome.status;
      return outcome.body;
    }
  )
  .get("/api/v1/tenant/:tid/config", async ({ params, set }) => {
    const { env } = await import("cloudflare:workers");
    const tenants = parseTenantsJson(env.TENANTS_JSON);
    const config = getTenantPublicConfig(
      tenants as Record<string, TenantRuntimeConfig>,
      params.tid
    );
    if (!config) {
      set.status = 404;
      return { error: "tenant tidak dikenal" };
    }
    return config;
  });

/**
 * Bindings (R2, vars, secrets) are accessed inside handlers via
 * `const { env } = await import("cloudflare:workers")` — keep that import
 * inside the handler so the esbuild AOT step does not try to resolve the
 * Worker-only module.
 */
/**
 * Dispatch: /api/* goes to the Elysia app; everything else is the portals SPA
 * from R2 (extension rule in serveSpa). Runs on the hotspot.hieka.id domain.
 */
export default {
  fetch: (request: Request, env: Env): Promise<Response> => {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return app.handle(request);
    }
    return serveSpa(env.SPA, url.pathname);
  },
};
