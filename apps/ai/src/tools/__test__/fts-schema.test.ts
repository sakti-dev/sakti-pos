import { beforeEach, describe, expect, test } from "vitest";
import { type Client, createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import type { AiDb, ToolContext } from "../context";
import { recipes } from "../recipes";
import { createEmptyBusinessTables } from "./fixture";
import { ensureFts } from "../fts-schema";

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
  } = {}
) =>
  client.execute({
    sql: `INSERT OR IGNORE INTO cooking_recipes (id, merchant_id, name, payload, sync_updated_at, created_at, updated_at)
          VALUES (?, ?, ?, ?, 1, '2026-10-01', '2026-10-01')`,
    args: [id, merchantId, name, JSON.stringify(payload)],
  });

const seedBase = async () => {
  await ingredient("ing-ayam", "m-1", "Ayam", "g");
  await ingredient("ing-bawang", "m-1", "Bawang Putih", "g");
  await product("prod-ayam", "m-1", "Ayam Bawang Putih Goreng");
  await recipe("rec-1", "m-1", "Ayam Bawang Putih Goreng", {
    products: [{ productId: "prod-ayam", portions: 1 }],
    extraIngredients: [
      { ingredientId: "ing-ayam", qty: 500 },
      { ingredientId: "ing-bawang", qty: 50 },
    ],
  });
  await recipe("rec-2", "m-1", "Sambal Matah", {});
};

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
  await seedBase();
  db = drizzle(client) as never as AiDb;
});

describe("ensureFts — schema bootstrap per engine", () => {
  test("fts5 mode creates the external-content search table + triggers", async () => {
    await ensureFts(client, "fts5");
    const t = await client.execute(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='recipes_fts'`
    );
    expect(t.rows).toHaveLength(1);
    const trg = await client.execute(
      `SELECT count(*) as n FROM sqlite_master WHERE type='trigger' AND name LIKE 'recipes_fts_%'`
    );
    expect((trg.rows[0] as unknown as { n: number }).n).toBe(3);
  });

  test("fts5 backfills already-existing recipes on first ensure", async () => {
    await ensureFts(client, "fts5");
    const r = await client.execute(`SELECT count(*) as n FROM recipes_fts`);
    // Two seeded recipes must be in the index after first ensure.
    expect((r.rows[0] as unknown as { n: number }).n).toBe(2);
  });

  test("fts5 triggers keep the index in sync for NEW recipes (no rebuild)", async () => {
    await ensureFts(client, "fts5");
    // Inserted AFTER ensure — the trigger must index it automatically.
    await recipe("rec-new", "m-1", "Gudeg Kendhang Kaleng", {});
    const rows = await recipes(db, CTX, "gudeg kaleng");
    expect(rows.map((r) => r.name)).toEqual(["Gudeg Kendhang Kaleng"]);
  });

  test("turso mode DDL fails on sqld and the tool degrades to LIKE", async () => {
    // On local sqld the USING fts DDL cannot parse — ensure must not
    // throw, and the tool must fall back to LIKE matching.
    await ensureFts(client, "turso");
    const rows = await recipes(db, CTX, "matah sambal");
    expect(rows.map((r) => r.name)).toEqual(["Sambal Matah"]);
  });

  test("turso mode with no FTS available: zero-hit filter still fetches all", async () => {
    await ensureFts(client, "turso");
    const rows = await recipes(db, CTX, "nasi uduk");
    expect(rows.map((r) => r.name).sort()).toEqual([
      "Ayam Bawang Putih Goreng",
      "Sambal Matah",
    ]);
  });
});

describe("recipes with FTS search path (fts5 ensured)", () => {
  beforeEach(async () => {
    await ensureFts(client, "fts5");
  });

  test("reversed word order matches through FTS", async () => {
    const rows = await recipes(db, CTX, "ayam goreng");
    expect(rows.map((r) => r.name)).toEqual(["Ayam Bawang Putih Goreng"]);
    expect(rows[0].bahan.map((b) => b.nama)).toEqual(["Ayam", "Bawang Putih"]);
  });

  test("soft-deleted recipe is excluded even though the index still has it", async () => {
    await client.execute({
      sql: `UPDATE cooking_recipes SET deleted_at = '2026-11-01' WHERE id = 'rec-1'`,
    });
    // The match join filters deleted_at, so FTS finds nothing live —
    // the ladder ends at fetch-all, letting GLM answer honestly
    // ("resep nggak ketemu, yang tersedia: ...") instead of a bare empty.
    const rows = await recipes(db, CTX, "ayam goreng");
    expect(rows.map((r) => r.name)).toEqual(["Sambal Matah"]);
  });

  test("zero FTS hits degrades: LIKE first, then all rows", async () => {
    // "sambal matah" exists — a partial-token query hits via FTS prefix.
    const rows = await recipes(db, CTX, "sambal");
    expect(rows.map((r) => r.name)).toEqual(["Sambal Matah"]);
    // Truly-nothing query: FTS 0 → LIKE 0 → all rows.
    const all = await recipes(db, CTX, "nasi uduk gudeg");
    expect(all).toHaveLength(2);
  });
});
