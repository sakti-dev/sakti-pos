import { hotspotTenants } from "@repo/hotspot-db";
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/client";
import type { TenantKnobs } from "./script-code";
import { DEFAULT_KNOBS, newScriptCode } from "./script-code";

/**
 * Admin API (design: platform UI MVP — docs/plans/2026-11-19-hotspot-admin-mvp.md).
 * Identity NEVER lives here: auth proxies to the sakti API worker (the only
 * credential authority) and every tenants call is authorized through the same
 * bearer-delegation the AI worker uses (/api/v1/ai/authorize + INTERNAL_KEY).
 * Tenants are strictly scoped to the owner's merchantId.
 */

const SAKTI_TIMEOUT_MS = 10_000;
const BEARER_PREFIX = "Bearer ";
const SLUG_MAX_LENGTH = 40;
const LAN_PATTERN = /^(\d+\.\d+\.\d+)\.0\/24$/u;

export interface AdminDeps {
  db: Db;
  fetchImpl?: typeof fetch;
  internalKey: string;
  /** local-dev only: binding target missing → retry over plain internet */
  plainFallback?: boolean;
  publicBaseUrl: string;
  saktiBaseUrl: string;
}

const doFetch = (deps: AdminDeps): typeof fetch => deps.fetchImpl ?? fetch;

/**
 * Binding first (prod — plain cross-worker fetch is blocked there); if the
 * binding target is missing (LOCAL dev: umkm-smart-api isn't running as a
 * second local worker), fall back to a plain internet fetch, which works
 * fine from a developer machine.
 */
async function saktiFetch(
  deps: AdminDeps,
  url: string,
  init: RequestInit
): Promise<Response> {
  const impl = deps.fetchImpl;
  if (impl) {
    try {
      const response = await impl(url, init);
      // wrangler dev answers a MISSING local binding target with a 503
      // response (not a throw) — fall through to a plain internet fetch,
      // which works fine from a developer machine
      if (response.status !== 503 || !deps.plainFallback) {
        return response;
      }
    } catch (error) {
      if (!deps.plainFallback) {
        throw error;
      }
    }
  }
  return fetch(url, init);
}

export interface DelegateContext {
  merchantId: string;
  outletId: string | null;
  principalId: string;
  role: string;
  staffId: string | null;
}

export interface AdminOutcome {
  body: unknown;
  headers?: Record<string, string>;
  status: number;
}

// ── auth proxy (login / register / google-native) ────────────────────

const AUTH_PATHS: Record<string, string> = {
  google: "/api/v1/auth/google/native",
  login: "/api/v1/auth/login",
  register: "/api/v1/auth/register",
};

/**
 * Forward the admin SPA's auth call to the sakti API worker verbatim
 * (JSON in, JSON out — status passthrough). No credentials stored here.
 */
export const proxyAuthOutcome = async (
  deps: AdminDeps,
  action: string,
  request: Request
): Promise<AdminOutcome> => {
  const path = AUTH_PATHS[action];
  if (!path) {
    return { body: { error: "unknown auth action" }, status: 404 };
  }
  const raw = await request.text();
  let upstream: Response;
  try {
    upstream = await saktiFetch(deps, `${deps.saktiBaseUrl}${path}`, {
      body: raw,
      headers: { "content-type": "application/json" },
      method: "POST",
      signal: AbortSignal.timeout(SAKTI_TIMEOUT_MS),
    });
  } catch {
    return {
      body: { error: "authorization service unavailable" },
      status: 502,
    };
  }
  return {
    body: await upstream.text(),
    headers: {
      "content-type":
        upstream.headers.get("content-type") ?? "application/json",
    },
    status: upstream.status,
  };
};

// ── bearer delegation (authorize) ────────────────────────────────────

/**
 * Validate the caller's sakti bearer via the API worker (same handshake as
 * apps/ai). Returns the delegation context, or an AdminOutcome error to
 * return as-is.
 */
export const delegate = async (
  deps: AdminDeps,
  request: Request
): Promise<{ ctx?: DelegateContext; error?: AdminOutcome }> => {
  const bearer = request.headers.get("authorization");
  console.info(
    "[admin-debug] delegate: bearer ada =",
    Boolean(bearer),
    "| internalKey terisi =",
    deps.internalKey.length > 0
  );
  if (!(bearer && bearer.startsWith(BEARER_PREFIX))) {
    return {
      error: { body: { error: "missing bearer token" }, status: 401 },
    };
  }
  if (!deps.internalKey) {
    return {
      error: { body: { error: "admin api not configured" }, status: 500 },
    };
  }
  let upstream: Response;
  try {
    upstream = await saktiFetch(deps, `${deps.saktiBaseUrl}/api/v1/ai/authorize`, {
      body: "{}",
      headers: {
        Authorization: bearer,
        "content-type": "application/json",
        "x-internal-key": deps.internalKey,
      },
      method: "POST",
      signal: AbortSignal.timeout(SAKTI_TIMEOUT_MS),
    });
  } catch {
    return {
      error: {
        body: { error: "authorization service unavailable" },
        status: 502,
      },
    };
  }
  console.info(
    "[admin-debug] delegate: authorize status =",
    upstream.status
  );
  if (upstream.status === 401 || upstream.status === 403) {
    return { error: { body: { error: "unauthorized" }, status: 401 } };
  }
  if (!upstream.ok) {
    return {
      error: { body: { error: "authorization service error" }, status: 502 },
    };
  }
  const payload = (await upstream.json()) as Record<string, unknown>;
  if (
    typeof payload.merchantId !== "string" ||
    typeof payload.principalId !== "string" ||
    typeof payload.role !== "string"
  ) {
    return {
      error: {
        body: { error: "authorization response malformed" },
        status: 502,
      },
    };
  }
  return {
    ctx: {
      merchantId: payload.merchantId,
      outletId: typeof payload.outletId === "string" ? payload.outletId : null,
      principalId: payload.principalId,
      role: payload.role,
      staffId: typeof payload.staffId === "string" ? payload.staffId : null,
    },
  };
};

/** Admin dashboard is owner-only in the MVP (kasir/supervisor denied). */
export const meOutcome = async (
  deps: AdminDeps,
  request: Request
): Promise<AdminOutcome> => {
  const result = await delegate(deps, request);
  if (result.error) {
    return result.error;
  }
  const ctx = result.ctx as DelegateContext;
  return {
    body: {
      merchantId: ctx.merchantId,
      principalId: ctx.principalId,
      role: ctx.role,
    },
    status: 200,
  };
};

// ── tenants ──────────────────────────────────────────────────────────

const slugify = (name: string): string =>
  name
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .replaceAll(/^-+|-+$/gu, "")
    .slice(0, SLUG_MAX_LENGTH);

const KNOWN_KNOB_KEYS = new Set([
  "dnsMode",
  "dnsServers",
  "dohServer",
  "lanSubnet",
  "portalBaseline",
  "portalDomain",
  "rateLimit",
  "wanBandwidthMbps",
  "romon",
  "tunnelServer",
  "tunnelUser",
  "tunnelPassword",
  "tunnelSubnet",
]);

/**
 * Accept ONLY known knob keys, and keep the stored config column as pure
 * overrides (null/absent keys fall back to the proven warmindo defaults
 * inside renderOnboardingRsc's caller — see knobsForTenant).
 */
export const sanitizeKnobs = (input: unknown): TenantKnobs => {
  const raw = (input ?? {}) as Record<string, unknown>;
  const knobs: TenantKnobs = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!KNOWN_KNOB_KEYS.has(key)) {
      continue;
    }
    if (key === "lanSubnet") {
      if (typeof value !== "string" || !LAN_PATTERN.test(value)) {
        throw new Error("lanSubnet harus 192.168.x.0/24");
      }
      knobs.lanSubnet = value;
      continue;
    }
    if (key === "dnsMode") {
      if (value !== "doh" && value !== "isp") {
        throw new Error("dnsMode harus doh | isp");
      }
      knobs.dnsMode = value;
      continue;
    }
    if (key === "romon") {
      knobs.romon = value === true;
      continue;
    }
    if (key === "portalBaseline") {
      if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) {
        throw new Error("portalBaseline harus array of string");
      }
      (knobs.portalBaseline as string[]) = value as string[];
      continue;
    }
    if (typeof value !== "string" || value.length === 0 || value.length > 200) {
      throw new Error(`${key} harus string 1–200`);
    }
    (knobs as Record<string, unknown>)[key] = value;
  }
  return knobs;
};

const scriptUrlFor = (deps: AdminDeps, code: string): string =>
  `${deps.publicBaseUrl}/script/${code}`;

const tenantView = (
  tenant: typeof hotspotTenants.$inferSelect,
  deps: AdminDeps
) => ({
  name: tenant.name,
  scriptCode: tenant.scriptCode,
  scriptUrl: tenant.scriptCode ? scriptUrlFor(deps, tenant.scriptCode) : null,
  slug: tenant.slug,
  status: tenant.status,
  templateId: tenant.templateId,
});

export const listTenantsOutcome = async (
  deps: AdminDeps,
  request: Request
): Promise<AdminOutcome> => {
  const result = await delegate(deps, request);
  if (result.error) {
    return result.error;
  }
  const ctx = result.ctx as DelegateContext;
  if (ctx.role !== "owner") {
    return { body: { error: "owner only" }, status: 403 };
  }
  const rows = await deps.db
    .select()
    .from(hotspotTenants)
    .where(eq(hotspotTenants.merchantId, ctx.merchantId));
  return {
    body: { tenants: rows.map((row) => tenantView(row, deps)) },
    status: 200,
  };
};

/** Owner-only tenant detail incl. the stored knob snapshot (wizard prefill). */
export const getTenantOutcome = async (
  deps: AdminDeps,
  request: Request,
  slug: string
): Promise<AdminOutcome> => {
  const result = await delegate(deps, request);
  if (result.error) {
    return result.error;
  }
  const ctx = result.ctx as DelegateContext;
  if (ctx.role !== "owner") {
    return { body: { error: "owner only" }, status: 403 };
  }
  const [row] = await deps.db
    .select()
    .from(hotspotTenants)
    .where(
      and(eq(hotspotTenants.slug, slug), eq(hotspotTenants.merchantId, ctx.merchantId))
    )
    .limit(1);
  if (!row) {
    return { body: { error: "tenant tidak dikenal" }, status: 404 };
  }
  return {
    body: { config: row.config ?? null, tenant: tenantView(row, deps) },
    status: 200,
  };
};

/** Unauthenticated: only the Google client id (public by design). */
export const publicConfigOutcome = (googleClientId: string): AdminOutcome => ({
  body: { googleClientId },
  status: 200,
});

export interface CreateTenantBody {
  apiPassword?: string;
  name?: string;
  knobs?: unknown;
  restBaseUrl?: string;
}

export const createTenantOutcome = async (
  deps: AdminDeps,
  request: Request
): Promise<AdminOutcome> => {
  const result = await delegate(deps, request);
  if (result.error) {
    return result.error;
  }
  const ctx = result.ctx as DelegateContext;
  if (ctx.role !== "owner") {
    return { body: { error: "owner only" }, status: 403 };
  }
  let body: CreateTenantBody;
  try {
    body = (await request.json()) as CreateTenantBody;
  } catch {
    return { body: { error: "invalid json" }, status: 400 };
  }
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const restBaseUrl = typeof body.restBaseUrl === "string" ? body.restBaseUrl.trim() : "";
  if (name.length < 2 || name.length > 100) {
    return { body: { error: "nama warung 2–100 karakter" }, status: 400 };
  }
  const slug = slugify(name);
  if (!slug) {
    return { body: { error: "nama tidak menghasilkan slug" }, status: 400 };
  }
  let knobs: TenantKnobs;
  try {
    knobs = sanitizeKnobs(body.knobs);
  } catch (error) {
    return { body: { error: (error as Error).message }, status: 400 };
  }
  const existing = await deps.db
    .select({ id: hotspotTenants.id })
    .from(hotspotTenants)
    .where(eq(hotspotTenants.slug, slug))
    .limit(1);
  if (existing.length > 0) {
    return { body: { error: `slug sudah dipakai: ${slug}` }, status: 409 };
  }
  const now = new Date().toISOString();
  const [row] = await deps.db
    .insert(hotspotTenants)
    .values({
      apiPassword: typeof body.apiPassword === "string" ? body.apiPassword : "",
      apiUser: "hotspot-api",
      branding: null,
      config: Object.keys(knobs).length > 0 ? knobs : null,
      createdAt: now,
      merchantId: ctx.merchantId,
      name,
      routerHost: "",
      routerRestUrl: restBaseUrl,
      scriptCode: newScriptCode(),
      secret: Array.from(crypto.getRandomValues(new Uint8Array(24)))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join(""),
      slug,
      status: "active",
      templateId: "default",
      updatedAt: now,
    })
    .returning();
  return { body: { tenant: tenantView(row, deps) }, status: 201 };
};

export interface UpdateTenantBody {
  knobs?: unknown;
}

export const updateTenantOutcome = async (
  deps: AdminDeps,
  request: Request,
  slug: string
): Promise<AdminOutcome> => {
  const result = await delegate(deps, request);
  if (result.error) {
    return result.error;
  }
  const ctx = result.ctx as DelegateContext;
  if (ctx.role !== "owner") {
    return { body: { error: "owner only" }, status: 403 };
  }
  let body: UpdateTenantBody;
  try {
    body = (await request.json()) as UpdateTenantBody;
  } catch {
    return { body: { error: "invalid json" }, status: 400 };
  }
  let knobs: TenantKnobs;
  try {
    knobs = sanitizeKnobs(body.knobs);
  } catch (error) {
    return { body: { error: (error as Error).message }, status: 400 };
  }
  const [row] = await deps.db
    .update(hotspotTenants)
    .set({
      // overrides only — absent keys keep following DEFAULT_KNOBS, so an
      // "Auto" field stays "Auto" and default improvements propagate
      config: Object.keys(knobs).length > 0 ? knobs : null,
      updatedAt: new Date().toISOString(),
    })
    .where(
      and(
        eq(hotspotTenants.slug, slug),
        eq(hotspotTenants.merchantId, ctx.merchantId)
      )
    )
    .returning();
  if (!row) {
    return { body: { error: "tenant tidak dikenal" }, status: 404 };
  }
  return { body: { tenant: tenantView(row, deps) }, status: 200 };
};
