import { describe, expect, it } from "vitest";

import {
  DEFAULT_MAX_SPLITS,
  getTenantRuntimeConfig,
  publicTenantFields,
  tenantConfigOutcome,
  toPublicConfig,
} from "../src/routes/tenant";
import {
  createFakeTenantClient,
  createTenantDb,
  WARMINDO_SEED,
} from "./db-fixture";

const UNEXPECTED_STATEMENT = /fixture db: unexpected statement/u;

describe("getTenantRuntimeConfig (DB-backed fixture)", () => {
  it("maps the hotspot_tenants row to the runtime config", async () => {
    const db = createTenantDb([WARMINDO_SEED]);

    const config = await getTenantRuntimeConfig(db, WARMINDO_SEED.slug);

    expect(config).toStrictEqual({
      apiUser: "hotspot-api",
      maxSplits: DEFAULT_MAX_SPLITS,
      name: "Warmindo Titik Temu",
      restBaseUrl: WARMINDO_SEED.routerRestUrl,
      routerHost: "192.168.1.1",
    });
  });

  it("returns null for an unknown slug", async () => {
    const db = createTenantDb([WARMINDO_SEED]);

    await expect(getTenantRuntimeConfig(db, "warung-lain")).resolves.toBeNull();
  });

  it("rejects statements outside hotspot_tenants (fixture guard)", async () => {
    const client = createFakeTenantClient([]);
    await expect(
      client.execute({ args: [], sql: "delete from claims" })
    ).rejects.toThrow(UNEXPECTED_STATEMENT);
  });
});

describe("toPublicConfig (pure)", () => {
  const runtimeConfig = {
    apiUser: "hotspot-api",
    maxSplits: 3,
    name: "Warmindo Titik Temu",
    restBaseUrl: "http://tunnel.test:3252",
    routerHost: "192.168.1.1",
  };

  it("returns public fields only", () => {
    expect(toPublicConfig(runtimeConfig)).toStrictEqual({
      name: "Warmindo Titik Temu",
      routerHost: "192.168.1.1",
    });
  });

  it("never leaks tunnel credentials", () => {
    const config = toPublicConfig(runtimeConfig) as Record<string, unknown>;
    expect(config).not.toHaveProperty("restBaseUrl");
    expect(config).not.toHaveProperty("apiUser");
    expect(config).not.toHaveProperty("maxSplits");
  });
});

describe("publicTenantFields (key list)", () => {
  it("is exactly name + routerHost", () => {
    expect(publicTenantFields).toStrictEqual(["name", "routerHost"]);
  });
});

describe("tenantConfigOutcome (route core, DB-backed fixture)", () => {
  it("serves the seeded tenant's public config", async () => {
    const db = createTenantDb([WARMINDO_SEED]);

    const outcome = await tenantConfigOutcome(db, WARMINDO_SEED.slug);

    expect(outcome.status).toBe(200);
    expect(outcome.body).toStrictEqual({
      name: "Warmindo Titik Temu",
      routerHost: "192.168.1.1",
    });
  });

  it("404 for unknown slug", async () => {
    const db = createTenantDb([WARMINDO_SEED]);

    const outcome = await tenantConfigOutcome(db, "warung-lain");

    expect(outcome.status).toBe(404);
    expect(outcome.body).toStrictEqual({ error: "tenant tidak dikenal" });
  });
});
