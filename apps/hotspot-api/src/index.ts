import { Elysia, t } from "elysia";
import { cors } from "./cors";
import { createDb } from "./db/client";
import { portalBundleOutcome } from "./routes/portal-bundle";
import { scriptDownloadOutcome } from "./routes/script-code";
import type { SplitBody } from "./routes/split";
import { buildSplitDeps, handleSplit } from "./routes/split";
import { tenantConfigOutcome } from "./routes/tenant";
import { serveSpa } from "./spa";

/**
 * Exported (not compiled inline) for build-time AOT: build.ts compiles route
 * handlers for workerd via elysia/plugin/aot/esbuild.
 * Docs: https://next.elysiajs.com/integrations/cloudflare-worker/
 */
const TRAILING_SLASHES = /\/+$/u;

export const app = new Elysia()
  // public API CORS (permissive origin — defense is HMAC, design §8)
  .use(cors)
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
    // tenant config lives in the hotspot_tenants table (per plan Task 6)
    const outcome = await tenantConfigOutcome(createDb(env), params.tid);
    set.status = outcome.status;
    return outcome.body;
  })
  .post(
    "/api/v1/tenant/:tid/portal-bundle",
    async ({ params, request, set }) => {
      const { env } = await import("cloudflare:workers");
      // publish = generate portal files + write versioned bundle to R2
      // (design §8 revision: R2 is storage; the router fetches itself)
      try {
        const outcome = await portalBundleOutcome(
          {
            bucket: env.SPA,
            db: createDb(env),
            internalKey: env.HOTSPOT_INTERNAL_KEY ?? "",
            publicBaseUrl: env.R2_PUBLIC_BASE_URL ?? "",
          },
          params.tid,
          request
        );
        set.status = outcome.status;
        return outcome.body;
      } catch (error) {
        console.error("portal-bundle publish failed:", error);
        set.status = 500;
        return { error: String(error) };
      }
    }
  );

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
  fetch: async (request: Request, env: Env): Promise<Response> => {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return app.handle(request);
    }
    if (url.pathname.startsWith("/script/")) {
      // bearer capability URL — the router fetches its portal-update .rsc
      // from here (design §9; phase E layers the full onboarding knobs on)
      const code = decodeURIComponent(
        url.pathname.slice("/script/".length).replace(TRAILING_SLASHES, "")
      );
      const outcome = await scriptDownloadOutcome(
        {
          bucket: env.SPA,
          db: createDb(env),
          publicBaseUrl: env.R2_PUBLIC_BASE_URL ?? "",
        },
        code
      );
      return new Response(outcome.body, {
        headers: outcome.headers,
        status: outcome.status,
      });
    }
    return serveSpa(env.SPA, url.pathname);
  },
};
