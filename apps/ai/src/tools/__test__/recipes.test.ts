import { beforeEach, describe, expect, test } from "vitest";
import { type Client, createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import type { AiDb, ToolContext } from "../context";
import { displayQty, recipes } from "../recipes";
import { createEmptyBusinessTables } from "./fixture";

const CTX: ToolContext = { merchantId: "m-1", outletId: "o-1", role: "owner" };

let client: Client;
let db: AiDb;

const recipe = (
  id: string,
  merchantId: string,
  name: string,
  payload: {
    products?: Array<{ productId: string; portions: number }>;
    extraIngredients?: Array<{ ingredientId: string; qty: number }>;
  }
) =>
  client.execute({
    sql: `INSERT OR IGNORE INTO cooking_recipes (id, merchant_id, name, payload, sync_updated_at, created_at, updated_at)
          VALUES (?, ?, ?, ?, 1, '2026-10-01', '2026-10-01')`,
    args: [id, merchantId, name, JSON.stringify(payload)],
  });

const ingredient = (id: string, merchantId: string, name: string, unit: string) =>
  client.execute({
    sql: `INSERT OR IGNORE INTO ingredients (id, merchant_id, name, unit, sync_updated_at, created_at, updated_at)
          VALUES (?, ?, ?, ?, 1, '2026-10-01', '2026-10-01')`,
    args: [id, merchantId, name, unit],
  });

const product = (id: string, merchantId: string, name: string) =>
  client.execute({
    sql: `INSERT OR IGNORE INTO products (id, merchant_id, name, price_minor_units, sync_updated_at, created_at, updated_at)
          VALUES (?, ?, ?, 15000, 1, '2026-10-01', '2026-10-01')`,
    args: [id, merchantId, name],
  });

beforeEach(async () => {
  client = createClient({ url: ":memory:" });
  await createEmptyBusinessTables(client);
  await client.execute({
    sql: `INSERT INTO outlets (id, merchant_id, name, sync_updated_at, created_at, updated_at)
          VALUES ('o-1', 'm-1', 'Outlet', 1, '2026-10-01', '2026-10-01')`,
  });
  await ingredient("ing-ayam", "m-1", "Ayam", "g");
  await ingredient("ing-bawang", "m-1", "Bawang Putih", "g");
  await ingredient("ing-kecap", "m-1", "Kecap Manis", "ml");
  await product("prod-ayam", "m-1", "Ayam Bawang Putih Goreng");
  await recipe("rec-1", "m-1", "Ayam Bawang Putih Goreng", {
    products: [{ productId: "prod-ayam", portions: 1 }],
    extraIngredients: [
      { ingredientId: "ing-ayam", qty: 500 },
      { ingredientId: "ing-bawang", qty: 50 },
      { ingredientId: "ing-kecap", qty: 30 },
    ],
  });
  await recipe("rec-2", "m-1", "Sambal Matah", {
    extraIngredients: [{ ingredientId: "ing-bawang", qty: 100 }],
  });
  // Other merchant — must never leak.
  await recipe("rec-x", "m-2", "Ayam Geprek Rahasia", {});
  db = drizzle(client) as never as AiDb;
});

describe("recipes — saved batch plans", () => {
  test("returns all merchant recipes with resolved names (no filter)", async () => {
    const rows = await recipes(db, CTX);
    expect(rows.map((r) => r.name).sort()).toEqual([
      "Ayam Bawang Putih Goreng",
      "Sambal Matah",
    ]);
  });

  test("filter with REVERSED word order matches (token-AND)", async () => {
    // User says "ayam goreng"; the recipe is "Ayam Bawang Putih Goreng".
    const rows = await recipes(db, CTX, "ayam goreng");
    expect(rows.map((r) => r.name)).toEqual(["Ayam Bawang Putih Goreng"]);
  });

  test("zero filter hits fall back to ALL recipes (never empty)", async () => {
    const rows = await recipes(db, CTX, "nasi uduk");
    expect(rows.map((r) => r.name).sort()).toEqual([
      "Ayam Bawang Putih Goreng",
      "Sambal Matah",
    ]);
  });

  test("resolves bahan to ingredient names + units, not raw ids", async () => {
    const rows = await recipes(db, CTX, "ayam goreng");
    expect(rows[0].bahan).toEqual([
      { nama: "Ayam", qty: 500, satuan: "g" },
      { nama: "Bawang Putih", qty: 50, satuan: "g" },
      { nama: "Kecap Manis", qty: 30, satuan: "ml" },
    ]);
    expect(rows[0].produk).toEqual([
      { nama: "Ayam Bawang Putih Goreng", porsi: 1 },
    ]);
  });

  test("scopes to the merchant — other merchants' recipes never leak", async () => {
    const rows = await recipes(db, CTX);
    expect(rows.map((r) => r.name)).not.toContain("Ayam Geprek Rahasia");
  });

  test("soft-deleted recipes are excluded", async () => {
    await client.execute({
      sql: `UPDATE cooking_recipes SET deleted_at = '2026-11-01' WHERE id = 'rec-2'`,
    });
    const rows = await recipes(db, CTX);
    expect(rows.map((r) => r.name)).toEqual(["Ayam Bawang Putih Goreng"]);
  });

  test("payload displayUnit (what the user typed) drives the display", async () => {
    // Real brine case: Air typed as 1 l (base 1000 ml, displayUnit "l"),
    // Garam Krosok typed as 35 g while its REGISTERED unit is kg.
    await client.execute({
      sql: `UPDATE cooking_recipes SET payload = ? WHERE id = 'rec-1'`,
      args: [
        JSON.stringify({
          extraIngredients: [
            { ingredientId: "ing-air", qty: 1000, displayUnit: "l" },
            { ingredientId: "ing-garam", qty: 35, displayUnit: "g" },
          ],
        }),
      ],
    });
    await ingredient("ing-air", "m-1", "Air", "l");
    await ingredient("ing-garam", "m-1", "Garam Krosok", "kg");
    const rows = await recipes(db, CTX, "brine");
    const bahan = rows[0].bahan;
    expect(bahan).toEqual([
      { nama: "Air", qty: 1, satuan: "l" },
      { nama: "Garam Krosok", qty: 35, satuan: "g" },
    ]);
  });

  test("missing displayUnit falls back to the ingredient's registered unit", async () => {
    // Garam Krosok registered in kg: base 35000 g -> 35 kg.
    await ingredient("ing-garam", "m-1", "Garam Krosok", "kg");
    await client.execute({
      sql: `UPDATE cooking_recipes SET payload = ? WHERE id = 'rec-1'`,
      args: [
        JSON.stringify({
          extraIngredients: [{ ingredientId: "ing-garam", qty: 35000 }],
        }),
      ],
    });
    const rows = await recipes(db, CTX);
    expect(rows[0].bahan).toEqual([
      { nama: "Garam Krosok", qty: 35, satuan: "kg" },
    ]);
  });

  test("unparseable payload degrades to empty bahan/produk, never throws", async () => {
    await client.execute({
      sql: `UPDATE cooking_recipes SET payload = '{not json' WHERE id = 'rec-1'`,
    });
    const rows = await recipes(db, CTX, "ayam goreng");
    expect(rows[0].name).toBe("Ayam Bawang Putih Goreng");
    expect(rows[0].bahan).toEqual([]);
    expect(rows[0].produk).toEqual([]);
  });
});

/**
 * EXHAUSTIVE unit-conversion matrix: every unit code the recipe payload
 * can carry, against base quantities. Guards the "1000 l should be 1 l"
 * class of bug forever.
 */
describe("displayQty — exhaustive conversion matrix", () => {
  const cases: Array<{
    label: string;
    baseQty: number;
    unit: string;
    wantQty: number;
    wantUnit: string;
  }> = [
    // Mass
    { label: "g stays g", baseQty: 35, unit: "g", wantQty: 35, wantUnit: "g" },
    { label: "g -> kg", baseQty: 1500, unit: "kg", wantQty: 1.5, wantUnit: "kg" },
    { label: "big g -> kg", baseQty: 35000, unit: "kg", wantQty: 35, wantUnit: "kg" },
    // Volume
    { label: "ml stays ml", baseQty: 250, unit: "ml", wantQty: 250, wantUnit: "ml" },
    { label: "THE BUG: 1000 base ml + displayUnit l = 1 l", baseQty: 1000, unit: "l", wantQty: 1, wantUnit: "l" },
    { label: "big ml -> l", baseQty: 2500, unit: "l", wantQty: 2.5, wantUnit: "l" },
    { label: "l stays l (already base-scaled value)", baseQty: 1, unit: "l", wantQty: 0.001, wantUnit: "l" },
    // Count
    { label: "pcs stays pcs", baseQty: 3, unit: "pcs", wantQty: 3, wantUnit: "pcs" },
    // Recipe-only volume units
    { label: "sdm: 45 base ml -> 3 sdm", baseQty: 45, unit: "sdm", wantQty: 3, wantUnit: "sdm" },
    { label: "sdt: 10 base ml -> 2 sdt", baseQty: 10, unit: "sdt", wantQty: 2, wantUnit: "sdt" },
    { label: "sdm stays sdm when exact", baseQty: 15, unit: "sdm", wantQty: 1, wantUnit: "sdm" },
    // Unknown / legacy free text — never converted, never breaks
    { label: "unknown unit passes through verbatim", baseQty: 7, unit: "sachet", wantQty: 7, wantUnit: "sachet" },
    { label: "empty unit verbatim", baseQty: 7, unit: "", wantQty: 7, wantUnit: "" },
  ];

  for (const c of cases) {
    test(`${c.label} (${c.baseQty} base -> ${c.wantQty} ${c.wantUnit})`, () => {
      expect(displayQty(c.baseQty, c.unit)).toEqual({
        qty: c.wantQty,
        satuan: c.wantUnit,
      });
    });
  }

  test("float precision: 500 base g as kg = 0.5", () => {
    expect(displayQty(500, "kg")).toEqual({ qty: 0.5, satuan: "kg" });
  });
});
