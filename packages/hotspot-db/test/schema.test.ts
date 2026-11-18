import type { Table } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import { claims } from "../src/claims";
import {
  hotspotAccounts,
  hotspotTenants,
  hotspotVouchers,
} from "../src/schema";

/**
 * Structural tests (no DB): assert table names, snake_case column names and
 * keys per design §3 (docs/plans/2026-11-13-hotspot-platform-design.md).
 */
const columnNames = (table: Table): string[] =>
  getTableConfig(table).columns.map((column) => column.name);

const pkNames = (table: Table): string[] => {
  const config = getTableConfig(table);
  return [
    ...config.columns
      .filter((column) => column.primary)
      .map((column) => column.name),
    ...config.primaryKeys.flatMap((key) =>
      key.columns.map((column) => column.name)
    ),
  ];
};

describe("hotspot-db schema (structural, design §3)", () => {
  it("hotspot_tenants has the design §3 columns", () => {
    expect(getTableConfig(hotspotTenants).name).toBe("hotspot_tenants");
    expect(columnNames(hotspotTenants)).toEqual([
      "id",
      "merchant_id",
      "slug",
      "name",
      "secret",
      "router_host",
      "router_rest_url",
      "api_user",
      "api_password",
      "template_id",
      "branding",
      "script_code",
      "config",
      "status",
      "created_at",
      "updated_at",
    ]);
    expect(pkNames(hotspotTenants)).toEqual(["id"]);
  });

  it("hotspot_tenants slug is UNIQUE", () => {
    const slug = getTableConfig(hotspotTenants).columns.find(
      (c) => c.name === "slug"
    );
    expect(slug?.isUnique).toBe(true);
  });

  it("hotspot_vouchers has the design §3 columns with UNIQUE tx", () => {
    expect(getTableConfig(hotspotVouchers).name).toBe("hotspot_vouchers");
    expect(columnNames(hotspotVouchers)).toEqual([
      "id",
      "tenant_id",
      "payload",
      "sig",
      "tx",
      "dur",
      "max_splits",
      "expires_at",
      "nonce",
      "status",
      "claimed_at",
      "created_at",
    ]);
    const tx = getTableConfig(hotspotVouchers).columns.find(
      (c) => c.name === "tx"
    );
    expect(tx?.isUnique).toBe(true);
    expect(pkNames(hotspotVouchers)).toEqual(["id"]);
  });

  it("hotspot_accounts has the design §3 columns", () => {
    expect(getTableConfig(hotspotAccounts).name).toBe("hotspot_accounts");
    expect(columnNames(hotspotAccounts)).toEqual([
      "id",
      "voucher_id",
      "tenant_id",
      "username",
      "password",
      "device_hint",
      "created_at",
    ]);
    expect(pkNames(hotspotAccounts)).toEqual(["id"]);
  });

  it("claims keeps the composite PK (tid + tx) ported from umkm", () => {
    expect(getTableConfig(claims).name).toBe("claims");
    expect(columnNames(claims)).toEqual(["claimed_at", "exp", "tid", "tx"]);
    expect(pkNames(claims)).toEqual(["tid", "tx"]);
  });
});
