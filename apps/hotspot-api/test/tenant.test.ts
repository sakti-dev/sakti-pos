import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import {
  getTenantPublicConfig,
  publicTenantFields,
} from "../src/routes/tenant";

describe("getTenantPublicConfig (pure)", () => {
  const tenants = {
    warmindo: {
      apiUser: "hotspot-api",
      maxSplits: 5,
      name: "Warmindo Titik Temu",
      restBaseUrl: "http://id-x.tunnel.id:8080",
      routerHost: "192.168.1.1",
    },
  };

  it("returns public fields only", () => {
    const config = getTenantPublicConfig(tenants, "warmindo");
    expect(config).toStrictEqual({
      name: "Warmindo Titik Temu",
      routerHost: "192.168.1.1",
    });
  });

  it("returns null for unknown tid", () => {
    expect(getTenantPublicConfig(tenants, "warung-lain")).toBeNull();
  });

  it("never leaks tunnel credentials", () => {
    const config = getTenantPublicConfig(tenants, "warmindo") as Record<
      string,
      unknown
    >;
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

describe("GET /api/v1/tenant/:tid/config (integration via SELF)", () => {
  it("serves the pilot tenant's public config", async () => {
    const response = await SELF.fetch(
      "https://example.com/api/v1/tenant/warmindo-titik-temu/config"
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as Record<string, unknown>;
    // exact public shape — never tunnelHost/tunnelPort/apiUser/maxSplits
    expect(Object.keys(body).toSorted()).toStrictEqual(["name", "routerHost"]);
    expect([body.name, body.routerHost].every(Boolean)).toBeTruthy();
  });

  it("404 for unknown tenant", async () => {
    const response = await SELF.fetch(
      "https://example.com/api/v1/tenant/warung-lain/config"
    );
    expect(response.status).toBe(404);
  });
});
