import { beforeEach, describe, expect, test } from "vitest";
import { type Client, createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import type { AiDb, ToolContext } from "../context";
import { productSales } from "../product-sales";
import { createEmptyBusinessTables } from "./fixture";

const CTX: ToolContext = { merchantId: "m-1", outletId: "o-1", role: "owner" };

let client: Client;
let db: AiDb;

beforeEach(async () => {
  client = createClient({ url: ":memory:" });
  await createEmptyBusinessTables(client);
  await client.execute({
    sql: `INSERT INTO outlets (id, merchant_id, name, sync_updated_at, created_at, updated_at)
          VALUES ('o-1', 'm-1', 'Outlet', 1, '2026-10-01', '2026-10-01')`,
  });
  const iso = "2026-10-31T04:00:00.000Z"; // 11:00 WIB, inside "today"
  await client.execute({
    sql: `INSERT INTO orders (id, outlet_id, order_number, total_minor_units, payment_method, status, sync_updated_at, created_at, updated_at)
          VALUES ('o-x', 'o-1', 'X', 1, 'cash', 'completed', 1, ?, ?)`,
    args: [iso, iso],
  });
  const item = (id: string, name: string, qty: number, price: number) =>
    client.execute({
      sql: `INSERT OR IGNORE INTO order_items (id, order_id, outlet_id, product_name, quantity, unit_price_minor_units, subtotal_minor_units, sync_updated_at, created_at, updated_at)
            VALUES (?, 'o-x', 'o-1', ?, ?, ?, ?, 1, ?, ?)`,
      args: [id, name, qty, price, qty * price, iso, iso],
    });
  await item("i-1", "Ayam Bawang Putih", 3, 15_000);
  await item("i-2", "Ayam Bawang Putih", 2, 15_000);
  await item("i-3", "Matcha Latte", 9, 20_000);
  db = drizzle(client) as never as AiDb;
});

describe("productSales — per-product sales (the known gap)", () => {
  test("returns quantity + revenue for one product, case-insensitive match", async () => {
    const range = {
      from: "2026-10-01T00:00:00.000Z",
      to: "2026-11-01T00:00:00.000Z",
    };
    const rows = await productSales(db, CTX, range, "ayam bawang putih");
    expect(rows.length).toBe(1);
    expect(rows[0].productName).toBe("Ayam Bawang Putih");
    expect(rows[0].quantitySold).toBe(5);
    expect(rows[0].revenue).toBe(75_000);
  });

  test("name not sold in period → empty array (honest zero)", async () => {
    const range = {
      from: "2026-10-01T00:00:00.000Z",
      to: "2026-11-01T00:00:00.000Z",
    };
    const rows = await productSales(db, CTX, range, "Nasi Goreng");
    expect(rows).toEqual([]);
  });

  test("filter tokens match in ANY order (reversed word order)", async () => {
    // User phrasing "bawang ayam" must still match
    // "Ayam Bawang Putih" — each token must appear, order-free.
    const range = {
      from: "2026-10-01T00:00:00.000Z",
      to: "2026-11-01T00:00:00.000Z",
    };
    const rows = await productSales(db, CTX, range, "putih bawang ayam");
    expect(rows.length).toBe(1);
    expect(rows[0].productName).toBe("Ayam Bawang Putih");
    expect(rows[0].quantitySold).toBe(5);
  });

  test("category filter narrows to that category", async () => {
    // seed category + product, then an item with productId
    await client.execute({
      sql: `INSERT INTO categories (id, merchant_id, name, sync_updated_at, created_at, updated_at)
            VALUES ('c-minuman', 'm-1', 'Minuman', 1, '2026-10-01', '2026-10-01')`,
    });
    await client.execute({
      sql: `INSERT INTO products (id, merchant_id, category_id, name, price_minor_units, is_active, sort_order, sync_updated_at, created_at, updated_at)
            VALUES ('p-matcha', 'm-1', 'c-minuman', 'Matcha Latte', 20000, 1, 0, 1, '2026-10-01', '2026-10-01')`,
    });
    // link existing item to the product via productId update
    await client.execute({
      sql: `UPDATE order_items SET product_id = 'p-matcha' WHERE id = 'i-3'`,
    });
    const range = {
      from: "2026-10-01T00:00:00.000Z",
      to: "2026-11-01T00:00:00.000Z",
    };
    const rows = await productSales(db, CTX, range, undefined, "Minuman");
    expect(rows.length).toBe(1);
    expect(rows[0].productName).toBe("Matcha Latte");
    expect(rows[0].quantitySold).toBe(9);
  });
});
