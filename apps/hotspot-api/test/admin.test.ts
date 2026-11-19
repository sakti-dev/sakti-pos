import { describe, expect, it } from "vitest";

import type { Db } from "../src/db/client";
import {
  createTenantOutcome,
  delegate,
  listTenantsOutcome,
  meOutcome,
  proxyAuthOutcome,
  sanitizeKnobs,
  updateTenantOutcome,
} from "../src/routes/admin-tenants";
import { DEFAULT_KNOBS } from "../src/routes/script-code";

// ── fakes ────────────────────────────────────────────────────────────

const mkFetch = (routes: Record<string, { status: number; body: string }>) => {
  const calls: { url: string; body: string; headers: HeadersInit }[] = [];
  const impl = (async (url: string | URL, init?: RequestInit) => {
    const urlStr = String(url);
    calls.push({
      body: String(init?.body ?? ""),
      headers: init?.headers ?? {},
      url: urlStr,
    });
    const route = routes[urlStr];
    if (!route) {
      throw new Error(`no fake route for ${urlStr}`);
    }
    return new Response(route.body, { status: route.status });
  }) as typeof fetch;
  return { calls, impl };
};

/** Minimal drizzle-shaped fake: chains only what admin-tenants uses. */
const mkDb = (state: {
  rows?: Record<string, unknown>[];
  inserted?: Record<string, unknown>;
  updated?: Record<string, unknown> | null;
  /** how many rows the UPDATE's WHERE clause matches (0 = no such tenant) */
  updateCount?: number;
}) => {
  return {
    insert() {
      return {
        values(values: Record<string, unknown>) {
          state.inserted = values;
          return {
            returning: async () => [state.inserted],
          };
        },
      };
    },
    select() {
      // awaitable chain: .where() may be awaited directly (list) or continued
      // with .limit(n) (unique checks) — both resolve to the same rows
      const chain = {
        limit: async () => chain.rows,
        rows: [] as Record<string, unknown>[],
        then: (resolve: (rows: Record<string, unknown>[]) => void) =>
          resolve(chain.rows),
      };
      chain.rows = state.rows ?? [];
      return {
        from() {
          return { where: () => chain };
        },
      };
    },
    update() {
      return {
        set(values: Record<string, unknown>) {
          state.updated = values;
          return {
            where: () => ({
              returning: async () =>
                (state.updateCount ?? 1) > 0 && state.updated
                  ? [state.updated]
                  : [],
            }),
          };
        },
      };
    },
  } as unknown as Db;
};

const OWNER_BEARER = "Bearer owner-token";
const BASE = {
  internalKey: "internal-key-test",
  publicBaseUrl: "https://hotspot.hieka.id",
  saktiBaseUrl: "https://umkm-smart.hieka.id",
};

const authedRequest = (body?: unknown): Request =>
  new Request("https://hotspot.hieka.id/admin/api/x", {
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      authorization: OWNER_BEARER,
      "content-type": "application/json",
    },
    method: body === undefined ? "GET" : "POST",
  });

// ── auth proxy ───────────────────────────────────────────────────────

describe("proxyAuthOutcome", () => {
  it("unknown action → 404 tanpa outbound call", async () => {
    const { impl, calls } = mkFetch({});
    const outcome = await proxyAuthOutcome(
      { ...BASE, db: mkDb({}), fetchImpl: impl },
      "unexistent",
      authedRequest({ email: "a@b.c" })
    );
    expect(outcome.status).toBe(404);
    expect(calls).toHaveLength(0);
  });

  it("login → forward verbatim ke sakti, status + body passthrough", async () => {
    const { impl, calls } = mkFetch({
      "https://umkm-smart.hieka.id/api/v1/auth/login": {
        body: '{"sessionToken":"t","user":{"id":"u"}}',
        status: 200,
      },
    });
    const outcome = await proxyAuthOutcome(
      { ...BASE, db: mkDb({}), fetchImpl: impl },
      "login",
      authedRequest({ email: "a@b.c", password: "secret123" })
    );
    expect(outcome.status).toBe(200);
    expect(outcome.body).toContain("sessionToken");
    expect(calls[0]?.url).toBe("https://umkm-smart.hieka.id/api/v1/auth/login");
    expect(calls[0]?.body).toBe('{"email":"a@b.c","password":"secret123"}');
  });

  it("google → /api/v1/auth/google/native", async () => {
    const { impl, calls } = mkFetch({
      "https://umkm-smart.hieka.id/api/v1/auth/google/native": {
        body: "{}",
        status: 200,
      },
    });
    await proxyAuthOutcome(
      { ...BASE, db: mkDb({}), fetchImpl: impl },
      "google",
      authedRequest({ idToken: "x.y.z" })
    );
    expect(calls[0]?.url.endsWith("/api/v1/auth/google/native")).toBe(true);
  });

  it("sakti unreachable → 502 (bukan crash)", async () => {
    const impl = (async () => {
      throw new Error("network down");
    }) as typeof fetch;
    const outcome = await proxyAuthOutcome(
      { ...BASE, db: mkDb({}), fetchImpl: impl },
      "login",
      authedRequest({})
    );
    expect(outcome.status).toBe(502);
  });
});

// ── bearer delegation ────────────────────────────────────────────────

describe("delegate + meOutcome", () => {
  const AUTH_URL = "https://umkm-smart.hieka.id/api/v1/ai/authorize";

  it("tanpa bearer → 401 tanpa outbound", async () => {
    const { impl, calls } = mkFetch({});
    const request = new Request("https://x/admin/api/me");
    const result = await delegate(
      { ...BASE, db: mkDb({}), fetchImpl: impl },
      request
    );
    expect(result.error?.status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("internal key kosong → 500 fail-closed", async () => {
    const { impl, calls } = mkFetch({});
    const result = await delegate(
      { ...BASE, internalKey: "", db: mkDb({}), fetchImpl: impl },
      authedRequest()
    );
    expect(result.error?.status).toBe(500);
    expect(calls).toHaveLength(0);
  });

  it("authorize sukses → ctx + internal key diteruskan", async () => {
    const { impl, calls } = mkFetch({
      [AUTH_URL]: {
        body: '{"merchantId":"m1","principalId":"u1","role":"owner","outletId":null,"staffId":null}',
        status: 200,
      },
    });
    const result = await delegate(
      { ...BASE, db: mkDb({}), fetchImpl: impl },
      authedRequest()
    );
    expect(result.ctx?.role).toBe("owner");
    expect(result.ctx?.merchantId).toBe("m1");
    const headers = calls[0]?.headers as Record<string, string>;
    expect(headers["x-internal-key"]).toBe("internal-key-test");
    expect(headers.Authorization).toBe(OWNER_BEARER);
  });

  it("authorize 401 → 401; role kasir tetap lewat authorize (gate di tenants)", async () => {
    const { impl } = mkFetch({
      [AUTH_URL]: { body: "no", status: 401 },
    });
    const result = await delegate(
      { ...BASE, db: mkDb({}), fetchImpl: impl },
      authedRequest()
    );
    expect(result.error?.status).toBe(401);
  });

  it("meOutcome → principal subset saja", async () => {
    const { impl } = mkFetch({
      [AUTH_URL]: {
        body: '{"merchantId":"m1","principalId":"u1","role":"owner"}',
        status: 200,
      },
    });
    const outcome = await meOutcome(
      { ...BASE, db: mkDb({}), fetchImpl: impl },
      authedRequest()
    );
    expect(outcome.status).toBe(200);
    expect(outcome.body).toEqual({
      merchantId: "m1",
      principalId: "u1",
      role: "owner",
    });
  });
});

// ── sanitizeKnobs ────────────────────────────────────────────────────

describe("sanitizeKnobs", () => {
  it("key tak dikenal dibuang (bukan error)", () => {
    const knobs = sanitizeKnobs({
      dnsMode: "doh",
      hacker: "DROP TABLE",
      lanSubnet: "192.168.42.0/24",
    });
    expect(knobs).toEqual({
      dnsMode: "doh",
      lanSubnet: "192.168.42.0/24",
    });
  });

  it("lanSubnet tidak valid → throw", () => {
    expect(() => sanitizeKnobs({ lanSubnet: "10.0.0.0/8" })).toThrow();
  });

  it("dnsMode di luar doh|isp → throw", () => {
    expect(() => sanitizeKnobs({ dnsMode: "opendns" })).toThrow();
  });

  it("romon boolean; extraDomains array-of-string divalidasi", () => {
    expect(sanitizeKnobs({ extraDomains: ["a.id"], romon: true })).toEqual({
      extraDomains: ["a.id"],
      romon: true,
    });
    expect(() => sanitizeKnobs({ extraDomains: [1] })).toThrow();
  });
});

// ── tenants CRUD ─────────────────────────────────────────────────────

const AUTHORIZE_OK = {
  "https://umkm-smart.hieka.id/api/v1/ai/authorize": {
    body: '{"merchantId":"m-own","principalId":"u1","role":"owner"}',
    status: 200,
  },
};

describe("listTenantsOutcome", () => {
  it("owner → daftar tenant milik merchant-nya + scriptUrl", async () => {
    const { impl } = mkFetch(AUTHORIZE_OK);
    const deps = {
      ...BASE,
      db: mkDb({
        rows: [
          {
            merchantId: "m-own",
            name: "Warung A",
            scriptCode: "a".repeat(32),
            slug: "warung-a",
            status: "active",
            templateId: "default",
          },
        ],
      }),
      fetchImpl: impl,
    };
    const outcome = await listTenantsOutcome(deps, authedRequest());
    expect(outcome.status).toBe(200);
    const body = outcome.body as { tenants: { scriptUrl: string }[] };
    expect(body.tenants).toHaveLength(1);
    expect(body.tenants[0]?.scriptUrl).toBe(
      "https://hotspot.hieka.id/script/" + "a".repeat(32)
    );
  });

  it("bukan owner → 403", async () => {
    const { impl } = mkFetch({
      "https://umkm-smart.hieka.id/api/v1/ai/authorize": {
        body: '{"merchantId":"m1","principalId":"u1","role":"kasir"}',
        status: 200,
      },
    });
    const outcome = await listTenantsOutcome(
      { ...BASE, db: mkDb({}), fetchImpl: impl },
      authedRequest()
    );
    expect(outcome.status).toBe(403);
  });
});

describe("createTenantOutcome", () => {
  it("valid → insert dgn script_code, merchant scoping, config object", async () => {
    const { impl } = mkFetch(AUTHORIZE_OK);
    const state: { inserted?: Record<string, unknown> } = {};
    const deps = {
      ...BASE,
      db: mkDb(state),
      fetchImpl: impl,
    };
    const outcome = await createTenantOutcome(
      deps,
      authedRequest({
        apiPassword: "router-pass",
        knobs: { dnsMode: "isp", lanSubnet: "192.168.30.0/24" },
        name: "Warung Kopi Baru",
      })
    );
    expect(outcome.status).toBe(201);
    const inserted = state.inserted as Record<string, unknown>;
    expect(inserted.slug).toBe("warung-kopi-baru");
    expect(inserted.merchantId).toBe("m-own");
    expect(inserted.templateId).toBe("default");
    expect(typeof inserted.scriptCode).toBe("string");
    expect(inserted.scriptCode).toHaveLength(32);
    expect(inserted.config).toEqual({
      dnsMode: "isp",
      lanSubnet: "192.168.30.0/24",
    });
    expect(inserted.secret).toBeTruthy();
    const body = outcome.body as { tenant: { scriptUrl: string } };
    expect(body.tenant.scriptUrl).toContain("/script/");
  });

  it("nama pendek → 400", async () => {
    const { impl } = mkFetch(AUTHORIZE_OK);
    const outcome = await createTenantOutcome(
      { ...BASE, db: mkDb({}), fetchImpl: impl },
      authedRequest({ name: "x" })
    );
    expect(outcome.status).toBe(400);
  });

  it("slug bentrok → 409", async () => {
    const { impl } = mkFetch(AUTHORIZE_OK);
    const deps = {
      ...BASE,
      db: mkDb({ rows: [{ id: "existing" }] }),
      fetchImpl: impl,
    };
    const outcome = await createTenantOutcome(
      deps,
      authedRequest({ name: "Warung A" })
    );
    expect(outcome.status).toBe(409);
  });
});

describe("updateTenantOutcome", () => {
  it("knob baru → config disimpan, scriptUrl stabil", async () => {
    const { impl } = mkFetch(AUTHORIZE_OK);
    const state: { updated: Record<string, unknown> | null } = {
      updated: null,
    };
    const deps = {
      ...BASE,
      db: mkDb(state),
      fetchImpl: impl,
    };
    const outcome = await updateTenantOutcome(
      deps,
      new Request("https://x/admin/api/tenants/warung-a", {
        body: JSON.stringify({
          knobs: { dnsMode: "doh", dohServer: "https://dns.google/resolve" },
        }),
        headers: {
          authorization: OWNER_BEARER,
          "content-type": "application/json",
        },
        method: "PATCH",
      }),
      "warung-a"
    );
    expect(outcome.status).toBe(200);
    // explicit edit = pinned snapshot (defaults merged in, so re-push stays
    // deterministic even if DEFAULT_KNOBS evolves later)
    expect(state.updated?.config).toEqual({
      ...DEFAULT_KNOBS,
      dnsMode: "doh",
      dohServer: "https://dns.google/resolve",
    });
  });

  it("tenant bukan milik merchant → 404 (bukan 200 bocor)", async () => {
    const { impl } = mkFetch(AUTHORIZE_OK);
    const deps = {
      ...BASE,
      db: mkDb({ updateCount: 0, updated: null }),
      fetchImpl: impl,
    };
    const outcome = await updateTenantOutcome(
      deps,
      new Request("https://x/admin/api/tenants/other", {
        body: JSON.stringify({ knobs: {} }),
        headers: {
          authorization: OWNER_BEARER,
          "content-type": "application/json",
        },
        method: "PATCH",
      }),
      "other"
    );
    expect(outcome.status).toBe(404);
  });
});

// ── detail + public config ───────────────────────────────────────────

import { getTenantOutcome, publicConfigOutcome } from "../src/routes/admin-tenants";

describe("getTenantOutcome", () => {
  it("owner → tenant miliknya + config snapshot", async () => {
    const { impl } = mkFetch(AUTHORIZE_OK);
    const deps = {
      ...BASE,
      db: mkDb({
        rows: [
          {
            config: { dnsMode: "isp" },
            merchantId: "m-own",
            name: "Warung A",
            slug: "warung-a",
          },
        ],
      }),
      fetchImpl: impl,
    };
    const outcome = await getTenantOutcome(deps, authedRequest(), "warung-a");
    expect(outcome.status).toBe(200);
    const body = outcome.body as { config: unknown; tenant: { slug: string } };
    expect(body.config).toEqual({ dnsMode: "isp" });
    expect(body.tenant.slug).toBe("warung-a");
  });

  it("foreign slug → 404", async () => {
    const { impl } = mkFetch(AUTHORIZE_OK);
    const outcome = await getTenantOutcome(
      { ...BASE, db: mkDb({ rows: [] }), fetchImpl: impl },
      authedRequest(),
      "other"
    );
    expect(outcome.status).toBe(404);
  });
});

describe("publicConfigOutcome", () => {
  it("hanya client id google", () => {
    const outcome = publicConfigOutcome("gid-apps.example");
    expect(outcome.body).toEqual({ googleClientId: "gid-apps.example" });
  });
});
