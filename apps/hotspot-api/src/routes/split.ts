import { hmacHex, verifyVoucher } from "@repo/voucher-core";

import { claimVoucher, releaseClaim } from "../claim";
import { createDb } from "../db/client";
import type { MikroTikClient } from "../mikrotik/client";
import { createMikroTik } from "../mikrotik/client";
import type { TenantRuntimeConfig } from "./tenant";
import { getTenantRuntimeConfig } from "./tenant";

export type ClaimFn = (
  tid: string,
  tx: string,
  exp: number
) => Promise<{ ok: true } | { ok: false; reason: "claimed" }>;
export type ReleaseFn = (tid: string, tx: string) => Promise<void>;

export interface SplitDeps {
  claim: ClaimFn;
  /** per-slug lookup in hotspot_tenants — null when the tenant is unknown */
  getTenant: (tid: string) => Promise<TenantRuntimeConfig | null>;
  mikrotikApiPassword: string;
  /** per-tenant factory — each tenant has its own tunnel URL + API user */
  mikrotikFor: (tenant: TenantRuntimeConfig) => MikroTikClient;
  release: ReleaseFn;
  voucherSecret: string;
}

export interface SplitBody {
  p: string;
  sig: string;
  splitCount: number;
}

export interface SplitOutcome {
  body: Record<string, unknown>;
  status: number;
}

/** Deterministic credentials: same tx + index always derive the same user,
 * so a retried claim overwrites the same router users instead of duplicating. */
export const deriveCredentials = async (
  secret: string,
  tx: string,
  index: number
): Promise<{ username: string; password: string }> => {
  const userHmac = await hmacHex(secret, `user:${tx}:${index}`);
  const username = `u${userHmac.slice(0, 8)}`;
  const passHmac = await hmacHex(secret, `pass:${tx}:${index}`);
  const password = passHmac.slice(0, 8);
  return { password, username };
};

export const handleSplit = async (
  deps: SplitDeps,
  body: SplitBody
): Promise<SplitOutcome> => {
  const started = Date.now();
  // 1. verify voucher (signature + shape + expiry)
  const verified = await verifyVoucher(body.p, body.sig, deps.voucherSecret);
  if (!verified.ok) {
    return {
      body: { error: verified.error, success: false },
      status: verified.code,
    };
  }
  const { payload } = verified;

  // 2. tenant must exist (hotspot_tenants row by slug)
  const tenant = await deps.getTenant(payload.tid);
  if (!tenant) {
    return {
      body: { error: "tenant tidak dikenal", success: false },
      status: 404,
    };
  }

  // 3. split count vs max_s, and duration sanity
  if (body.splitCount < 1 || body.splitCount > payload.max_s) {
    return {
      body: {
        error: `splitCount harus 1..${payload.max_s}`,
        success: false,
      },
      status: 422,
    };
  }
  const perChild = Math.floor(payload.dur / body.splitCount);
  if (perChild < 1) {
    return {
      body: {
        error: "durasi terlalu pendek untuk dibagi sebanyak itu",
        success: false,
      },
      status: 422,
    };
  }

  const claim = await deps.claim(payload.tid, payload.tx, payload.exp);
  if (!claim.ok) {
    // Already claimed: the signed payload IS the entitlement — its holder may
    // always re-login. Re-derive the SAME deterministic accounts (no new users
    // are created, the atomic claim still guards duplicates) and return them
    // with `already_claimed` so the portal shows a reusable credential sheet
    // instead of a dead-end error.
    const accounts = await Promise.all(
      Array.from({ length: body.splitCount }, (_, index) =>
        (async () => {
          const { username, password } = await deriveCredentials(
            deps.voucherSecret,
            payload.tx,
            index
          );
          return { duration: perChild, password, username };
        })()
      )
    );
    return {
      body: {
        accounts,
        already_claimed: true,
        routerHost: tenant.routerHost,
        serverMs: Date.now() - started,
        success: true,
      },
      status: 200,
    };
  }

  // 5. create users on the router; on failure release the claim (retryable)
  const mikrotik = deps.mikrotikFor(tenant);
  try {
    const limitUptime = `${perChild}m`;
    const accounts = await Promise.all(
      Array.from({ length: body.splitCount }, (_, index) =>
        (async () => {
          const { username, password } = await deriveCredentials(
            deps.voucherSecret,
            payload.tx,
            index
          );
          await mikrotik.upsertUser({
            limitUptime,
            name: username,
            password,
            profile: "voucher_user",
          });
          return { duration: perChild, password, username };
        })()
      )
    );

    return {
      body: {
        accounts,
        routerHost: tenant.routerHost,
        serverMs: Date.now() - started,
        success: true,
      },
      status: 200,
    };
  } catch (error) {
    console.error("split: router failure", error);
    await deps.release(payload.tid, payload.tx);
    const message = error instanceof Error ? error.message : "router error";
    return {
      body: {
        error: `router tidak bisa dihubungi: ${message}`,
        success: false,
      },
      status: 502,
    };
  }
};

/** Env interface is the generated Cloudflare.Env — structural subset here.
 * Secrets are optional in the generated types (wrangler secret put) but are
 * required at runtime — fail fast instead of silently mis-signing vouchers. */
export const buildSplitDeps = (env: {
  VOUCHER_SECRET?: string;
  TUNNEL_API_PASS?: string;
  TURSO_DATABASE_URL?: string;
  TURSO_AUTH_TOKEN?: string;
}): SplitDeps => {
  if (!env.VOUCHER_SECRET) {
    throw new Error(
      "VOUCHER_SECRET kosong — set via `wrangler secret put VOUCHER_SECRET` atau .dev.vars."
    );
  }
  const db = createDb(env);
  return {
    claim: (tid, tx, exp) => claimVoucher(db, tid, tx, exp),
    getTenant: (tid) => getTenantRuntimeConfig(db, tid),
    mikrotikApiPassword: env.TUNNEL_API_PASS ?? "",
    mikrotikFor: (tenant) =>
      createMikroTik({
        baseUrl: tenant.restBaseUrl,
        password: env.TUNNEL_API_PASS ?? "",
        user: tenant.apiUser,
      }),
    release: (tid, tx) => releaseClaim(db, tid, tx),
    voucherSecret: env.VOUCHER_SECRET,
  };
};
