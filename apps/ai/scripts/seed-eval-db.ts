// Eval DB seeding (reproducible): bun run scripts/seed-eval-db.ts
// Requires turso dev on :8080 with the fixture schema (run once:
//   the first eval run creates tables via the prep step below).
import { createClient } from "@libsql/client";
import { createEmptyBusinessTables } from "../src/tools/__test__/fixture";

const c = createClient({ url: "http://127.0.0.1:8080" });

// Schema (idempotent: CREATE TABLE IF NOT EXISTS via the fixture helper
// would fail on existing tables — so try/catch).
try {
  await createEmptyBusinessTables(c);
} catch {
  // tables exist
}

const iso = new Date().toISOString();
const sync = 1;

await c.execute({
  sql: `INSERT OR IGNORE INTO outlets (id, merchant_id, name, sync_updated_at, created_at, updated_at)
        VALUES ('eval-outlet', 'eval-merchant', 'Eval Outlet', 1, '2026-10-30', '2026-10-30')`,
  args: [],
});

await c.execute({
  sql: `INSERT OR IGNORE INTO wallets (id, outlet_id, name, type, is_default, current_balance_minor_units, sync_updated_at, created_at, updated_at)
        VALUES ('w-cash', 'eval-outlet', 'Tunai', 'cash', 1, 148200000, ?, ?, ?)`,
  args: [sync, iso, iso],
});
await c.execute({
  sql: `INSERT OR IGNORE INTO wallets (id, outlet_id, name, type, is_default, current_balance_minor_units, sync_updated_at, created_at, updated_at)
        VALUES ('w-bank', 'eval-outlet', 'BCA', 'bank', 0, 1250000000, ?, ?, ?)`,
  args: [sync, iso, iso],
});

for (let i = 0; i < 12; i++) {
  await c.execute({
    sql: `INSERT OR IGNORE INTO orders (id, outlet_id, order_number, total_minor_units, payment_method, amount_paid_minor_units, change_amount_minor_units, tax_minor_units, service_charge_minor_units, tax_percentage, service_charge_percentage, status, sync_updated_at, created_at, updated_at)
          VALUES (?, 'eval-outlet', ?, 4500000, 'cash', 4500000, 0, 0, 0, 0, 0, 'completed', ?, ?, ?)`,
    args: [`ord-${i}`, `INV-${i}`, sync, iso, iso],
  });
  await c.execute({
    sql: `INSERT OR IGNORE INTO order_items (id, order_id, outlet_id, product_name, quantity, unit_price_minor_units, subtotal_minor_units, sync_updated_at, created_at, updated_at)
          VALUES (?, ?, 'eval-outlet', 'Kopi Susu Gula Aren', 2, 1500000, 3000000, ?, ?, ?)`,
    args: [`oi-a-${i}`, `ord-${i}`, sync, iso, iso],
  });
  await c.execute({
    sql: `INSERT OR IGNORE INTO order_items (id, order_id, outlet_id, product_name, quantity, unit_price_minor_units, subtotal_minor_units, sync_updated_at, created_at, updated_at)
          VALUES (?, ?, 'eval-outlet', 'Matcha Latte', 1, 1500000, 1500000, ?, ?, ?)`,
    args: [`oi-b-${i}`, `ord-${i}`, sync, iso, iso],
  });
}

await c.execute({
  sql: `INSERT OR IGNORE INTO inventory_stocks (id, outlet_id, target_type, target_id, on_hand_qty, low_stock_threshold, sync_updated_at, created_at, updated_at)
        VALUES ('inv-matcha', 'eval-outlet', 'product', 'prod-matcha', 500, 10, 1, ?, ?)`,
  args: [iso, iso],
});
await c.execute({
  sql: `INSERT OR IGNORE INTO inventory_stocks (id, outlet_id, target_type, target_id, on_hand_qty, low_stock_threshold, sync_updated_at, created_at, updated_at)
        VALUES ('inv-kopi', 'eval-outlet', 'product', 'prod-kopi', 4, 10, 1, ?, ?)`,
  args: [iso, iso],
});

console.log("eval db seeded");
process.exit(0);
