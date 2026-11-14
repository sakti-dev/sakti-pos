import { encodeVoucher } from "@repo/voucher-core";
import { describe, expect, it } from "vitest";
import type { SplitDeps } from "../src/routes/split";
import { deriveCredentials, handleSplit } from "../src/routes/split";
import { getTenantRuntimeConfig } from "../src/routes/tenant";
import { createTenantDb, WARMINDO_SEED } from "./db-fixture";

const SECRET = "test-secret";
const NOW = Math.floor(Date.now() / 1000);
const PAYLOAD = {
  dur: 180,
  exp: NOW + 3600,
  max_s: 3,
  nonce: "a8f3b",
  tid: "warmindo-titik-temu",
  tx: "TX-20261110-0842",
};

const makeDeps = (overrides?: {
  claim?: SplitDeps["claim"];
  mikrotikUpsert?: () => Promise<void> | void;
}) => {
  const events: string[] = [];
  const mikrotikUpsert =
    overrides?.mikrotikUpsert ??
    (() => {
      events.push("upsert");
      return Promise.resolve();
    });
  // tenant lookup goes through the real drizzle chain over the DB fixture —
  // seeded slug resolves, unknown slug returns null (→ 404 in handleSplit)
  const tenantDb = createTenantDb([WARMINDO_SEED]);
  const base: SplitDeps = {
    claim:
      overrides?.claim ??
      (() => {
        events.push("claim");
        return Promise.resolve({ ok: true });
      }),
    getTenant: (tid) => getTenantRuntimeConfig(tenantDb, tid),
    mikrotikApiPassword: "router-pass",
    mikrotikFor: () => ({
      close: () => Promise.resolve(),
      createUser: () => Promise.resolve({ ".id": "*1", name: "x" }),
      findUser: () => Promise.resolve(null),
      setUser: () => Promise.resolve(),
      upsertUser: async () => {
        await mikrotikUpsert();
      },
    }),
    release:
      overrides?.release ??
      (() => {
        events.push("release");
        return Promise.resolve();
      }),
    voucherSecret: SECRET,
  };
  return { deps: base, events };
};

const voucher = async (
  overrides?: Partial<typeof PAYLOAD>,
  secret = SECRET
) => {
  const payload = { ...PAYLOAD, ...overrides };
  const { p, sig } = await encodeVoucher(payload, secret);
  return { p, payload, sig };
};

describe(deriveCredentials, () => {
  it("is deterministic for the same tx + index", async () => {
    const a = await deriveCredentials(SECRET, "TX-1", 0);
    const b = await deriveCredentials(SECRET, "TX-1", 0);
    expect(a).toStrictEqual(b);
  });

  it("differs per index and per tx", async () => {
    const a = await deriveCredentials(SECRET, "TX-1", 0);
    const b = await deriveCredentials(SECRET, "TX-1", 1);
    const c = await deriveCredentials(SECRET, "TX-2", 0);
    expect(a.username).not.toBe(b.username);
    expect(a.password).not.toBe(b.password);
    expect(a.username).not.toBe(c.username);
  });
});

describe(handleSplit, () => {
  it("happy path: 180 min / 3 devices → 3 derived accounts of 60m", async () => {
    const { deps } = makeDeps();
    const { p, sig } = await voucher();

    const outcome = await handleSplit(deps, { p, sig, splitCount: 3 });

    expect(outcome.status).toBe(200);
    expect(outcome.body.success).toBeTruthy();
    expect(outcome.body.routerHost).toBe("192.168.1.1");
    const accounts = outcome.body.accounts as {
      username: string;
      password: string;
      duration: number;
    }[];
    expect(accounts.map((a) => a.duration)).toStrictEqual([60, 60, 60]);
    // deterministic usernames
    const derived = await deriveCredentials(SECRET, PAYLOAD.tx, 0);
    expect(accounts[0].username).toBe(derived.username);
  });

  it("happy path claims once, upserts per device, never releases", async () => {
    const { deps, events } = makeDeps();
    const { p, sig } = await voucher();

    await handleSplit(deps, { p, sig, splitCount: 3 });

    expect(events.filter((e) => e === "claim")).toHaveLength(1);
    expect(events.filter((e) => e === "upsert")).toHaveLength(3);
    expect(events).not.toContain("release");
  });

  it("returns the derived accounts with already_claimed for a duplicate tx", async () => {
    const { deps, events } = makeDeps({
      claim: () => Promise.resolve({ ok: false, reason: "claimed" }),
    });
    const { p, sig } = await voucher();

    const outcome = await handleSplit(deps, { p, sig, splitCount: 2 });
    expect(outcome.status).toBe(200);
    expect(outcome.body.success).toBeTruthy();
    expect(outcome.body).toHaveProperty("already_claimed", true);
    // the accounts are re-derived, NOT re-created on the router
    expect(events).not.toContain("upsert");
  });

  it("releases the claim and returns 502 when the router fails (retryable)", async () => {
    const { deps, events } = makeDeps({
      mikrotikUpsert: () => {
        events.push("upsert");
        throw new Error("tunnel down");
      },
    });
    const { p, sig } = await voucher();

    const outcome = await handleSplit(deps, { p, sig, splitCount: 2 });
    expect(outcome.status).toBe(502);
    expect(events).toContain("release");
  });

  it("a retry after a released claim succeeds", async () => {
    let fail = true;
    const { deps } = makeDeps({
      mikrotikUpsert: () => {
        if (fail) {
          fail = false;
          throw new Error("tunnel down");
        }
      },
    });
    const { p, sig } = await voucher();

    const first = await handleSplit(deps, { p, sig, splitCount: 2 });
    expect(first.status).toBe(502);
    const second = await handleSplit(deps, { p, sig, splitCount: 2 });
    expect(second.status).toBe(200);
  });

  it("rejects a bad signature with 401", async () => {
    const { deps } = makeDeps();
    const { p } = await voucher();

    const outcome = await handleSplit(deps, {
      p,
      sig: "0".repeat(64),
      splitCount: 1,
    });
    expect(outcome.status).toBe(401);
  });

  it("rejects an expired voucher with 401", async () => {
    const { deps } = makeDeps();
    const { p, sig } = await voucher({ exp: NOW - 1 });

    const outcome = await handleSplit(deps, { p, sig, splitCount: 1 });
    expect(outcome.status).toBe(401);
  });

  it("rejects splitCount above max_s with 422", async () => {
    const { deps } = makeDeps();
    const { p, sig } = await voucher();

    const outcome = await handleSplit(deps, { p, sig, splitCount: 4 });
    expect(outcome.status).toBe(422);
  });

  it("rejects splitCount below 1 with 422", async () => {
    const { deps } = makeDeps();
    const { p, sig } = await voucher();

    const outcome = await handleSplit(deps, { p, sig, splitCount: 0 });
    expect(outcome.status).toBe(422);
  });

  it("rejects when duration per child drops below 1 minute with 422", async () => {
    const { deps } = makeDeps();
    const { p, sig } = await voucher({ dur: 2 });

    const outcome = await handleSplit(deps, { p, sig, splitCount: 5 });
    expect(outcome.status).toBe(422);
  });

  it("rejects an unknown tenant with 404", async () => {
    const { deps } = makeDeps();
    const { p, sig } = await voucher({ tid: "warung-lain" });

    const outcome = await handleSplit(deps, { p, sig, splitCount: 1 });
    expect(outcome.status).toBe(404);
  });

  it("rejects a voucher signed with a different secret with 401", async () => {
    const { deps } = makeDeps();
    const { p, sig } = await voucher({}, "attacker-secret");

    const outcome = await handleSplit(deps, { p, sig, splitCount: 1 });
    expect(outcome.status).toBe(401);
  });
});
