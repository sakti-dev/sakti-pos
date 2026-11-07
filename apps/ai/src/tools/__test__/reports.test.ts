import { beforeEach, describe, expect, test } from "bun:test";
import { type Client, createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import type { AiDb, ToolContext } from "../context";
import { periodToRange } from "../loop";
import {
  cashExpenses,
  categoryBreakdown,
  dayOfWeekOmzet,
  hourlyOmzet,
  salesSummaryDetailed,
  topItemsTable,
} from "../reports";
import { createEmptyBusinessTables } from "./fixture";

const CTX: ToolContext = { merchantId: "m-1", outletId: "o-1", role: "owner" };

let client: Client;
let db: AiDb;

/** 2026-10-31 is a Saturday. Insert an order at WIB hour H on that day. */
async function seedOrder(
  id: string,
  wibHour: number,
  total: number,
  method = "cash"
): Promise<void> {
  // 2026-10-31T12:00Z = 19:00 WIB. Date.UTC(y, m, d, h) is UTC → subtract
  // 7h to get the UTC instant whose WIB hour is `h`.
  const utcMs = Date.UTC(2026, 9, 31, wibHour, 0, 0) - 7 * 3_600_000;
  await client.execute({
    sql: `INSERT OR IGNORE INTO orders (id, outlet_id, order_number, total_minor_units, payment_method, status, sync_updated_at, created_at, updated_at)
          VALUES (?, 'o-1', ?, ?, ?, 'completed', 1, ?, ?)`,
    args: [
      id,
      `INV-${id}`,
      total,
      method,
      new Date(utcMs).toISOString(),
      new Date(utcMs).toISOString(),
    ],
  });
}

async function seedItem(
  id: string,
  orderId: string,
  productName: string,
  productId: string | null,
  qty: number,
  price: number,
  originalPrice: number | null = null
): Promise<void> {
  await client.execute({
    sql: `INSERT OR IGNORE INTO order_items (id, order_id, outlet_id, product_id, product_name, quantity, unit_price_minor_units, original_price_minor_units, subtotal_minor_units, sync_updated_at, created_at, updated_at)
          VALUES (?, ?, 'o-1', ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    args: [
      id,
      orderId,
      productId,
      productName,
      qty,
      price,
      originalPrice,
      qty * price,
      new Date().toISOString(),
      new Date().toISOString(),
    ],
  });
}

beforeEach(async () => {
  client = createClient({ url: ":memory:" });
  await createEmptyBusinessTables(client);
  db = drizzle(client) as never as AiDb;
});

describe("reports — salesSummaryDetailed", () => {
  test("computes gross/discounts/net/avg from item rows", async () => {
    // outlet row (scope check) + 2 orders with discounted items
    await client.execute({
      sql: `INSERT INTO outlets (id, merchant_id, name, sync_updated_at, created_at, updated_at)
            VALUES ('o-1', 'm-1', 'Outlet', 1, '2026-10-01', '2026-10-01')`,
    });
    await seedOrder("ord-1", 10, 25_000);
    await seedItem("it-1", "ord-1", "Kopi", "p-1", 1, 25_000, 30_000); // gross 30k, disc 5k
    await seedOrder("ord-2", 11, 20_000);
    await seedItem("it-2", "ord-2", "Matcha", "p-2", 2, 10_000); // gross = net 20k

    const range = periodToRange("today", new Date("2026-10-31T23:59:00+07:00"));
    const s = await salesSummaryDetailed(db, CTX, range);
    expect(s.transactions).toBe(2);
    expect(s.grossMinorUnits).toBe(50_000);
    expect(s.discountsMinorUnits).toBe(5000);
    expect(s.netMinorUnits).toBe(45_000);
    expect(s.avgNetMinorUnits).toBe(22_500);
    expect(s.revenueByPaymentMethod.cash).toBe(45_000);
  });

  test("other-merchant orders are excluded (scoping)", async () => {
    await client.execute({
      sql: `INSERT INTO outlets (id, merchant_id, name, sync_updated_at, created_at, updated_at)
            VALUES ('o-1', 'm-1', 'Outlet', 1, '2026-10-01', '2026-10-01')`,
    });
    await client.execute({
      sql: `INSERT INTO orders (id, outlet_id, order_number, total_minor_units, payment_method, status, sync_updated_at, created_at, updated_at)
            VALUES ('other', 'o-other', 'X', 999000, 'cash', 'completed', 1, ?, ?)`,
      args: [new Date().toISOString(), new Date().toISOString()],
    });
    const range = periodToRange("today", new Date("2026-10-31T23:59:00+07:00"));
    const s = await salesSummaryDetailed(db, CTX, range);
    expect(s.transactions).toBe(0);
  });
});

describe("reports — hourly/day-of-week buckets (WIB)", () => {
  test("hour buckets use WIB business time", async () => {
    await client.execute({
      sql: `INSERT INTO outlets (id, merchant_id, name, sync_updated_at, created_at, updated_at)
            VALUES ('o-1', 'm-1', 'Outlet', 1, '2026-10-01', '2026-10-01')`,
    });
    await seedOrder("h-8", 8, 50_000); // 08:00 WIB
    await seedOrder("h-20", 20, 90_000); // 20:00 WIB
    const range = periodToRange("today", new Date("2026-10-31T23:59:00+07:00"));
    const hourly = await hourlyOmzet(db, CTX, range);
    expect(hourly[8].omzetMinorUnits).toBe(50_000);
    expect(hourly[20].omzetMinorUnits).toBe(90_000);
    expect(hourly[12].omzetMinorUnits).toBe(0);
    const dow = await dayOfWeekOmzet(db, CTX, range);
    // 2026-10-31 = Saturday → dow 5 (Mon=0)
    expect(dow[5].omzetMinorUnits).toBe(140_000);
    expect(dow[0].omzetMinorUnits).toBe(0);
  });
});

describe("reports — categoryBreakdown", () => {
  test("groups by product category, unknown → Tanpa kategori", async () => {
    await client.execute({
      sql: `INSERT INTO outlets (id, merchant_id, name, sync_updated_at, created_at, updated_at)
            VALUES ('o-1', 'm-1', 'Outlet', 1, '2026-10-01', '2026-10-01')`,
    });
    await client.execute({
      sql: `INSERT INTO categories (id, merchant_id, name, sync_updated_at, created_at, updated_at)
            VALUES ('c-minuman', 'm-1', 'Minuman', 1, '2026-10-01', '2026-10-01')`,
    });
    await client.execute({
      sql: `INSERT INTO products (id, merchant_id, category_id, name, price_minor_units, is_active, sort_order, sync_updated_at, created_at, updated_at)
            VALUES ('p-kopi', 'm-1', 'c-minuman', 'Kopi', 20000, 1, 0, 1, '2026-10-01', '2026-10-01')`,
    });
    await client.execute({
      sql: `INSERT INTO orders (id, outlet_id, order_number, total_minor_units, payment_method, status, sync_updated_at, created_at, updated_at)
            VALUES ('o-x', 'o-1', 'X', 1, 'cash', 'completed', 1, '2026-10-31T04:00:00Z', '2026-10-31T04:00:00Z')`,
    });
    await seedItem("i-kopi", "o-x", "Kopi", "p-kopi", 3, 20_000);
    await seedItem("i-nokat", "o-x", "Snack Misterius", null, 1, 10_000);

    const range = periodToRange("today", new Date("2026-10-31T23:59:00+07:00"));
    const rows = await categoryBreakdown(db, CTX, range);
    expect(rows[0]).toEqual({
      name: "Minuman",
      quantity: 3,
      salesMinorUnits: 60_000,
    });
    expect(rows[1]?.name).toBe("Tanpa kategori");
  });
});

describe("reports — cashExpenses", () => {
  test("sums cash_out only, by category", async () => {
    await client.execute({
      sql: `INSERT INTO outlets (id, merchant_id, name, sync_updated_at, created_at, updated_at)
            VALUES ('o-1', 'm-1', 'Outlet', 1, '2026-10-01', '2026-10-01')`,
    });
    // Fixed WIB-noon instant inside the "today" window (real wall-clock
    // may fall outside it late in the day).
    const iso = "2026-10-31T05:00:00.000Z";
    for (const [id, type, amt, cat] of [
      ["wt-1", "cash_out", 50_000, "supplier"],
      ["wt-2", "cash_out", 20_000, null],
      ["wt-3", "sale", 90_000, null], // deposit — excluded
    ] as const) {
      await client.execute({
        sql: `INSERT INTO wallet_transactions (id, outlet_id, wallet_id, type, amount_minor_units, category, created_by_staff_id, sync_updated_at, created_at, updated_at)
              VALUES (?, 'o-1', 'w-1', ?, ?, ?, 's-1', 1, ?, ?)`,
        args: [id, type, amt, cat, iso, iso],
      });
    }
    const range = periodToRange("today", new Date("2026-10-31T23:59:00+07:00"));
    const e = await cashExpenses(db, CTX, range);
    expect(e.totalMinorUnits).toBe(70_000);
    expect(e.byCategory.supplier).toBe(50_000);
    expect(e.byCategory.lainnya).toBe(20_000);
  });
});

describe("reports — topItemsTable", () => {
  test("groups by product, sorts by net desc, limit applies", async () => {
    await client.execute({
      sql: `INSERT INTO outlets (id, merchant_id, name, sync_updated_at, created_at, updated_at)
            VALUES ('o-1', 'm-1', 'Outlet', 1, '2026-10-01', '2026-10-01')`,
    });
    await client.execute({
      sql: `INSERT INTO orders (id, outlet_id, order_number, total_minor_units, payment_method, status, sync_updated_at, created_at, updated_at)
            VALUES ('o-x', 'o-1', 'X', 1, 'cash', 'completed', 1, '2026-10-31T04:00:00Z', '2026-10-31T04:00:00Z')`,
    });
    await seedItem("i-1", "o-x", "Kopi", "p-kopi", 5, 20_000); // net 100k
    await seedItem("i-2", "o-x", "Matcha", "p-matcha", 1, 50_000); // net 50k
    const range = periodToRange("today", new Date("2026-10-31T23:59:00+07:00"));
    const rows = await topItemsTable(db, CTX, range, 1);
    expect(rows.length).toBe(1);
    expect(rows[0].productName).toBe("Kopi");
    expect(rows[0].netMinorUnits).toBe(100_000);
  });
});
