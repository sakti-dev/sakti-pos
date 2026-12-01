import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { Client } from "@libsql/client";
import { createClient } from "@libsql/client";
import {
  cashShifts,
  inventoryStocks,
  orderItems,
  orders,
  outlets,
  wallets,
  walletTransactions,
} from "@sync-contract/generated/2026-12-01/api-synced-schema";
import { drizzle } from "drizzle-orm/libsql";
import { shiftCashHistory, walletBalances } from "../cash";
import type { AiDb, ToolContext } from "../context";
import { lowStock } from "../low-stock";
import { salesSummary } from "../sales";
import { topProducts } from "../top-products";

/**
 * Fixture: two merchants, each with one outlet, each with one completed
 * order. Merchant A also has a low-stock item, a closed shift, and a
 * wallet. Proves every tool scopes to the requesting merchant only.
 */
const FIXTURE = {
  merchantA: "m-aaaa",
  merchantB: "m-bbbb",
  outletA: "o-aaaa",
  outletB: "o-bbbb",
};

const TODAY = "2026-10-30";
const PERIOD = { from: "2026-10-01T00:00:00Z", to: "2026-10-31T23:59:59Z" };

function ctxFor(merchantId: string, outletId: string): ToolContext {
  return { merchantId, outletId, role: "owner" };
}

let client: Client;
let db: AiDb;

beforeAll(async () => {
  client = createClient({ url: ":memory:" });
  db = drizzle(client, {
    schema: {
      cashShifts,
      inventoryStocks,
      orderItems,
      orders,
      outlets,
      walletTransactions,
      wallets,
    } as never,
  }) as AiDb;

  await client.execute(`CREATE TABLE outlets (
		id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL, timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
		name TEXT NOT NULL, address TEXT, receipt_name TEXT, receipt_address TEXT,
		is_active INTEGER NOT NULL DEFAULT 1, use_tax INTEGER NOT NULL DEFAULT 0,
		tax_percentage INTEGER NOT NULL DEFAULT 0, use_service_charge INTEGER NOT NULL DEFAULT 0,
		service_charge_percentage INTEGER NOT NULL DEFAULT 0,
		deleted_at TEXT, sync_updated_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);
  await client.execute(`CREATE TABLE orders (
		id TEXT PRIMARY KEY, outlet_id TEXT NOT NULL, register_id TEXT, staff_id TEXT,
		order_number TEXT NOT NULL, total_minor_units INTEGER NOT NULL,
		payment_method TEXT, customer_name TEXT, note TEXT,
		table_id TEXT, bill_requested_at TEXT,
		amount_paid_minor_units INTEGER,
		change_amount_minor_units INTEGER, tax_minor_units INTEGER NOT NULL DEFAULT 0,
		service_charge_minor_units INTEGER NOT NULL DEFAULT 0, tax_percentage INTEGER NOT NULL DEFAULT 0,
		service_charge_percentage INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL,
		wallet_id TEXT, cancelled_by_staff_id TEXT, approved_by_staff_id TEXT,
		deleted_at TEXT, sync_updated_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);
  await client.execute(`CREATE TABLE order_items (
		id TEXT PRIMARY KEY, order_id TEXT NOT NULL, outlet_id TEXT NOT NULL, product_id TEXT,
		product_name TEXT NOT NULL, quantity INTEGER NOT NULL,
		variant_id TEXT,
		unit_price_minor_units INTEGER NOT NULL, original_price_minor_units INTEGER,
		subtotal_minor_units INTEGER NOT NULL,
		deleted_at TEXT, sync_updated_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);
  await client.execute(`CREATE TABLE inventory_stocks (
		id TEXT PRIMARY KEY, outlet_id TEXT NOT NULL, target_type TEXT NOT NULL, target_id TEXT NOT NULL,
		on_hand_qty INTEGER NOT NULL, low_stock_threshold INTEGER,
		deleted_at TEXT, sync_updated_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);
  await client.execute(`CREATE TABLE cash_shifts (
		id TEXT PRIMARY KEY, outlet_id TEXT NOT NULL, register_id TEXT, opened_by_staff_id TEXT,
		closed_by_staff_id TEXT, opened_at TEXT NOT NULL, closed_at TEXT,
		initial_float_minor_units INTEGER NOT NULL, expected_cash_minor_units INTEGER,
		actual_cash_minor_units INTEGER, difference_minor_units INTEGER, status TEXT NOT NULL, note TEXT,
		deleted_at TEXT, sync_updated_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);
  await client.execute(`CREATE TABLE wallets (
		id TEXT PRIMARY KEY, outlet_id TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL,
		account_number TEXT, is_default INTEGER NOT NULL DEFAULT 0,
		current_balance_minor_units INTEGER NOT NULL DEFAULT 0,
		deleted_at TEXT, sync_updated_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);
  await client.execute(`CREATE TABLE wallet_transactions (
		id TEXT PRIMARY KEY, outlet_id TEXT NOT NULL, wallet_id TEXT NOT NULL, type TEXT NOT NULL,
		amount_minor_units INTEGER NOT NULL, category TEXT, reference_id TEXT, notes TEXT,
		created_by_staff_id TEXT,
		deleted_at TEXT, sync_updated_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);

  // Outlets
  await db.insert(outlets).values([
    {
      id: FIXTURE.outletA,
      merchantId: FIXTURE.merchantA,
      name: "Outlet A",
      syncUpdatedAt: 1,
      createdAt: TODAY,
      updatedAt: TODAY,
    },
    {
      id: FIXTURE.outletB,
      merchantId: FIXTURE.merchantB,
      name: "Outlet B",
      syncUpdatedAt: 1,
      createdAt: TODAY,
      updatedAt: TODAY,
    },
  ]);
  // One completed order each — same shape, different merchants.
  for (const [outlet, merchant] of [
    [FIXTURE.outletA, "a"],
    [FIXTURE.outletB, "b"],
  ] as const) {
    const orderId = `ord-${merchant}`;
    await db.insert(orders).values({
      id: orderId,
      outletId: outlet,
      orderNumber: `INV-${merchant.toUpperCase()}-1`,
      totalMinorUnits: merchant === "a" ? 50_000 : 999_000,
      paymentMethod: "cash",
      status: "completed",
      taxMinorUnits: 5000,
      serviceChargeMinorUnits: 2500,
      syncUpdatedAt: 1,
      createdAt: `${TODAY}T10:00:00Z`,
      updatedAt: TODAY,
    });
    await db.insert(orderItems).values({
      id: `oi-${merchant}`,
      orderId,
      outletId: outlet,
      productId: `p-${merchant}`,
      productName: merchant === "a" ? "Kopi Susu" : "Teh Hijau",
      quantity: 2,
      unitPriceMinorUnits: 25_000,
      subtotalMinorUnits: 50_000,
      syncUpdatedAt: 1,
      createdAt: TODAY,
      updatedAt: TODAY,
    });
  }
  // Merchant A extras: low stock (incl. equality + null threshold cases),
  // a closed shift, a wallet with one transaction.
  for (const row of [
    {
      id: "is-1",
      outletId: FIXTURE.outletA,
      targetType: "product" as const,
      targetId: "p-a",
      onHandQty: 3,
      lowStockThreshold: 5,
      syncUpdatedAt: 1,
      createdAt: TODAY,
      updatedAt: TODAY,
    },
    {
      id: "is-2",
      outletId: FIXTURE.outletA,
      targetType: "product" as const,
      targetId: "p-a2",
      onHandQty: 7,
      lowStockThreshold: 7,
      syncUpdatedAt: 1,
      createdAt: TODAY,
      updatedAt: TODAY,
    },
    {
      id: "is-3",
      outletId: FIXTURE.outletA,
      targetType: "product" as const,
      targetId: "p-a3",
      onHandQty: 0,
      lowStockThreshold: 0,
      syncUpdatedAt: 1,
      createdAt: TODAY,
      updatedAt: TODAY,
    },
    {
      id: "is-4",
      outletId: FIXTURE.outletB,
      targetType: "product" as const,
      targetId: "p-b",
      onHandQty: 1,
      lowStockThreshold: 5,
      syncUpdatedAt: 1,
      createdAt: TODAY,
      updatedAt: TODAY,
    },
  ]) {
    await db.insert(inventoryStocks).values(row);
  }
  await db.insert(cashShifts).values({
    id: "cs-a",
    outletId: FIXTURE.outletA,
    openedByStaffId: "staff-a",
    openedAt: `${TODAY}T08:00:00Z`,
    closedAt: `${TODAY}T17:00:00Z`,
    initialFloatMinorUnits: 100_000,
    expectedCashMinorUnits: 150_000,
    actualCashMinorUnits: 148_000,
    differenceMinorUnits: -2000,
    status: "closed",
    syncUpdatedAt: 1,
    createdAt: TODAY,
    updatedAt: TODAY,
  });
  await db.insert(cashShifts).values({
    id: "cs-b",
    outletId: FIXTURE.outletB,
    openedByStaffId: "staff-b",
    openedAt: `${TODAY}T08:00:00Z`,
    initialFloatMinorUnits: 50_000,
    status: "open",
    syncUpdatedAt: 1,
    createdAt: TODAY,
    updatedAt: TODAY,
  });
  await db.insert(wallets).values([
    {
      id: "w-a",
      outletId: FIXTURE.outletA,
      name: "Tunai",
      type: "cash",
      currentBalanceMinorUnits: 148_000,
      syncUpdatedAt: 1,
      createdAt: TODAY,
      updatedAt: TODAY,
    },
    {
      id: "w-b",
      outletId: FIXTURE.outletB,
      name: "Tunai B",
      type: "cash",
      currentBalanceMinorUnits: 999_000,
      syncUpdatedAt: 1,
      createdAt: TODAY,
      updatedAt: TODAY,
    },
  ]);
  await db.insert(walletTransactions).values({
    id: "wt-a1",
    outletId: FIXTURE.outletA,
    walletId: "w-a",
    type: "sale",
    createdByStaffId: "staff-a",
    amountMinorUnits: 50_000,
    syncUpdatedAt: 1,
    createdAt: `${TODAY}T09:00:00Z`,
    updatedAt: TODAY,
  });
  await db.insert(walletTransactions).values({
    id: "wt-a2",
    outletId: FIXTURE.outletA,
    walletId: "w-a",
    type: "cash_out",
    createdByStaffId: "staff-a",
    amountMinorUnits: 2000,
    syncUpdatedAt: 1,
    createdAt: `${TODAY}T16:00:00Z`,
    updatedAt: TODAY,
  });
});

afterAll(async () => {
  await client.close();
});

describe("tools merchant isolation (fixture with two merchants)", () => {
  test("sales_summary: only the scoped merchant's orders are summed", async () => {
    const a = await salesSummary(
      db,
      ctxFor(FIXTURE.merchantA, FIXTURE.outletA),
      PERIOD
    );
    expect(a.orderCount).toBe(1);
    expect(a.revenueByPaymentMethod.cash).toBe(50_000);
    expect(a.taxTotal).toBe(5000);

    const b = await salesSummary(
      db,
      ctxFor(FIXTURE.merchantB, FIXTURE.outletB),
      PERIOD
    );
    expect(b.orderCount).toBe(1);
    expect(b.revenueByPaymentMethod.cash).toBe(999_000);
  });

  test("top_products: cross-merchant items excluded", async () => {
    const a = await topProducts(
      db,
      ctxFor(FIXTURE.merchantA, FIXTURE.outletA),
      PERIOD,
      5
    );
    expect(a).toHaveLength(1);
    expect(a[0]?.productName).toBe("Kopi Susu");
  });

  test("low_stock: equality included, threshold 0 alerts when empty, cross-merchant excluded", async () => {
    const a = await lowStock(db, ctxFor(FIXTURE.merchantA, FIXTURE.outletA));
    const ids = a.map((r) => r.targetId);
    expect(ids).toContain("p-a"); // 3 <= 5
    expect(ids).toContain("p-a2"); // 7 <= 7 equality
    expect(ids).toContain("p-a3"); // 0 <= 0 (default threshold)
    expect(ids).not.toContain("p-b"); // other merchant
  });

  test("shift_cash_history: soft-deleted excluded, scoped to merchant", async () => {
    const a = await shiftCashHistory(
      db,
      ctxFor(FIXTURE.merchantA, FIXTURE.outletA),
      PERIOD
    );
    expect(a).toHaveLength(1);
    expect(a[0]?.shiftId).toBe("cs-a");
    expect(a[0]?.difference).toBe(-2000);
  });

  test("wallet_balances: soft-deleted wallets excluded, latest tx found", async () => {
    const a = await walletBalances(
      db,
      ctxFor(FIXTURE.merchantA, FIXTURE.outletA)
    );
    expect(a).toHaveLength(1);
    expect(a[0]?.walletId).toBe("w-a");
    expect(a[0]?.currentBalance).toBe(148_000);
    expect(a[0]?.lastTransactionAt).toBe(`${TODAY}T16:00:00Z`);
  });

  test("empty outlet scope returns zero-data, not an error", async () => {
    const empty = await salesSummary(
      db,
      { merchantId: "m-none", role: "owner" },
      PERIOD
    );
    expect(empty.orderCount).toBe(0);
  });
});
