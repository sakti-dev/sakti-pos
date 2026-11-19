import { Elysia, t } from "elysia";
import { cors } from "./cors";
import { createDb } from "./db/client";
import {
  createTenantOutcome,
  getTenantOutcome,
  listTenantsOutcome,
  meOutcome,
  proxyAuthOutcome,
  publicConfigOutcome,
  updateTenantOutcome,
} from "./routes/admin-tenants";
import { templatePublishOutcome } from "./routes/portal-bundle";
import {
  tenantConfigOutcome as portalDataConfigOutcome,
  scriptDownloadOutcome,
  tenantBrandingOutcome,
} from "./routes/script-code";
import type { SplitBody } from "./routes/split";
import { buildSplitDeps, handleSplit } from "./routes/split";
import { tenantConfigOutcome } from "./routes/tenant";

/**
 * Exported (not compiled inline) for build-time AOT: build.ts compiles route
 * handlers for workerd via elysia/plugin/aot/esbuild.
 * Docs: https://next.elysiajs.com/integrations/cloudflare-worker/
 */
const TRAILING_SLASHES = /\/+$/u;

interface AdminEnv {
  API_URL?: string;
  INTERNAL_KEY?: string;
}

/**
 * Admin deps built per-request: origin = THIS worker (script URLs are
 * same-domain). The Env cast is the ONE place secrets/vars are decoded.
 */
const adminDeps = (env: unknown, request: Request) => {
  const e = env as AdminEnv & { SAKTI_API?: { fetch: typeof fetch } };
  const bound = e.SAKTI_API;
  return {
    db: createDb(env as never),
    fetchImpl: bound ? bound.fetch.bind(bound) : undefined,
    // local dev: the second worker isn't running, so a failed/503 binding
    // may fall back to plain internet fetch (prod binding always resolves)
    plainFallback: true,
    internalKey: e.INTERNAL_KEY ?? "",
    publicBaseUrl: new URL(request.url).origin,
    saktiBaseUrl: (e.API_URL ?? "").replace(TRAILING_SLASHES, ""),
  };
};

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
  // ── admin platform UI (MVP) — identity delegated to the sakti API worker:
  // auth calls proxy verbatim, every tenants call re-validates the bearer via
  // /api/v1/ai/authorize + INTERNAL_KEY (the same handshake as the AI worker).
  .post("/console/api/auth/:action", async ({ params, request, set }) => {
    const { env } = await import("cloudflare:workers");
    const outcome = await proxyAuthOutcome(
      adminDeps(env, request),
      params.action,
      request
    );
    set.status = outcome.status;
    for (const [key, value] of Object.entries(outcome.headers ?? {})) {
      set.headers[key] = value;
    }
    return outcome.body;
  })
  .get("/console/api/me", async ({ request, set }) => {
    const { env } = await import("cloudflare:workers");
    const outcome = await meOutcome(adminDeps(env, request), request);
    set.status = outcome.status;
    return outcome.body;
  })
  .get("/console/api/public-config", async ({ set }) => {
    const { env } = await import("cloudflare:workers");
    const outcome = publicConfigOutcome(env.GOOGLE_CLIENT_ID ?? "");
    set.status = outcome.status;
    return outcome.body;
  })
  .get("/console/api/tenants/:slug", async ({ params, request, set }) => {
    const { env } = await import("cloudflare:workers");
    const outcome = await getTenantOutcome(adminDeps(env, request), request, params.slug);
    set.status = outcome.status;
    return outcome.body;
  })
  .get("/console/api/tenants", async ({ request, set }) => {
    const { env } = await import("cloudflare:workers");
    const outcome = await listTenantsOutcome(adminDeps(env, request), request);
    set.status = outcome.status;
    return outcome.body;
  })
  .post("/console/api/tenants", async ({ request, set }) => {
    const { env } = await import("cloudflare:workers");
    const outcome = await createTenantOutcome(adminDeps(env, request), request);
    set.status = outcome.status;
    return outcome.body;
  })
  .patch("/console/api/tenants/:slug", async ({ params, request, set }) => {
    const { env } = await import("cloudflare:workers");
    const outcome = await updateTenantOutcome(
      adminDeps(env, request),
      request,
      params.slug
    );
    set.status = outcome.status;
    return outcome.body;
  })
  .post(
    "/api/v1/portal-template/:template/publish",
    async ({ params, request, set }) => {
      const { env } = await import("cloudflare:workers");
      // publish = write the SHARED template bundle to R2 (immutable versioned
      // files + current pointer). Tenant-agnostic: branding is per-tenant
      // data served live by /portal-data/:code/* — never baked into files.
      const outcome = await templatePublishOutcome(
        {
          bucket: env.SPA,
          internalKey: env.HOTSPOT_INTERNAL_KEY ?? "",
        },
        params.template,
        request
      );
      set.status = outcome.status;
      return outcome.body;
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
 * Landing page + console SPA come from the ASSETS binding (wrangler serves
 * them before the worker); /script, /portal-file, /portal-data and
 * /console/api/* are handled here. Runs on hotspot.hieka.id.
 */
export default {
  fetch: async (request: Request, env: Env): Promise<Response> => {
    const url = new URL(request.url);
    if (
      url.pathname.startsWith("/api/") ||
      url.pathname.startsWith("/console/api/")
    ) {
      return app.handle(request);
    }
    if (url.pathname.startsWith("/admin/")) {
      // the console moved from /admin/* to /console/* — old links follow
      return new Response(null, {
        status: 301,
        headers: { location: url.pathname.replace("/admin/", "/console/") },
      });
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
    if (url.pathname.startsWith("/portal-file/")) {
      // immutable shared template files — served straight from R2 with
      // permanent edge caching (the version path is content-hashed)
      const rest = url.pathname
        .slice("/portal-file/".length)
        .replace(TRAILING_SLASHES, "");
      const [template, version, ...pathParts] = rest.split("/");
      if (!(template && version) || pathParts.length === 0) {
        return new Response("not found\n", { status: 404 });
      }
      const key = `portal-templates/${template}/v${version}/${pathParts.join("/")}`;
      const object = await env.SPA.get(key);
      if (!object) {
        return new Response("not found\n", { status: 404 });
      }
      return new Response(object.body, {
        headers: {
          "cache-control": "public, max-age=31536000, immutable",
          "content-type":
            object.httpMetadata?.contentType ?? "application/octet-stream",
        },
      });
    }
    if (url.pathname.startsWith("/portal-data/")) {
      // tiny per-tenant branding files — generated live from hotspot_tenants
      const rest = url.pathname
        .slice("/portal-data/".length)
        .replace(TRAILING_SLASHES, "");
      const [code, file] = rest.split("/");
      const dataDeps = {
        bucket: env.SPA,
        db: createDb(env),
        publicBaseUrl: "",
      };
      const outcome =
        file === "branding.css"
          ? await tenantBrandingOutcome(dataDeps, code ?? "")
          : await portalDataConfigOutcome(dataDeps, code ?? "");
      return new Response(outcome.body, {
        headers: outcome.headers,
        status: outcome.status,
      });
    }
    // landing page, console SPA, and every other static path are served by
    // the wrangler assets binding BEFORE the worker (only /console/api/* has
    // run_worker_first) — the old R2 guest-SPA serving is gone: the guest
    // portal is router-hosted now (design §8)
    return env.ASSETS.fetch(request);
  },
};
