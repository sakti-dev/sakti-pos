/**
 * Seed a few completed orders + products for the smoke merchant/outlet
 * so request_data returns real numbers. Idempotent by id.
 */
import { createClient } from "@libsql/client";

const c = createClient({ url: "http://127.0.0.1:8080" });
const owner = await c.execute(
  "SELECT merchant_id, outlet_id FROM staff WHERE role='owner' AND is_active=1 LIMIT 1"
);
const m = owner.rows[0] as { merchant_id: string; outlet_id: string };
const merchantId = m.merchant_id;
const outletId = m.outlet_id;
const now = new Date().toISOString();

// Categories + products (names GLM/evals reference).
await c.execute({
  sql: `INSERT OR IGNORE INTO categories (id, merchant_id, name, sort_order, is_active, sync_updated_at, created_at, updated_at)
        VALUES ('cat-minuman', ?, 'Minuman', 0, 1, 1, ?, ?)`,
  args: [merchantId, now, now],
});
await c.execute({
  sql: `INSERT OR IGNORE INTO categories (id, merchant_id, name, sort_order, is_active, sync_updated_at, created_at, updated_at)
        VALUES ('cat-makanan', ?, 'Makanan', 1, 1, 1, ?, ?)`,
  args: [merchantId, now, now],
});
await c.execute({
  sql: `INSERT OR IGNORE INTO products (id, merchant_id, category_id, name, price_minor_units, is_active, sort_order, sync_updated_at, created_at, updated_at)
        VALUES ('prod-kopi', ?, 'cat-minuman', 'Kopi Susu Gula Aren', 15000, 1, 0, 1, ?, ?)`,
  args: [merchantId, now, now],
});
await c.execute({
  sql: `INSERT OR IGNORE INTO products (id, merchant_id, category_id, name, price_minor_units, is_active, sort_order, sync_updated_at, created_at, updated_at)
        VALUES ('prod-matcha', ?, 'cat-minuman', 'Matcha Latte', 18000, 1, 1, 1, ?, ?)`,
  args: [merchantId, now, now],
});
await c.execute({
  sql: `INSERT OR IGNORE INTO products (id, merchant_id, category_id, name, price_minor_units, is_active, sort_order, sync_updated_at, created_at, updated_at)
        VALUES ('prod-ayam', ?, 'cat-makanan', 'Ayam Bawang Putih', 22000, 1, 0, 1, ?, ?)`,
  args: [merchantId, now, now],
});

// 5 completed orders today with items.
for (let i = 0; i < 5; i++) {
  const oid = `smoke-ord-${i}`;
  const total = 47000;
  await c.execute({
    sql: `INSERT OR IGNORE INTO orders (id, outlet_id, order_number, total_minor_units, payment_method, status, sync_updated_at, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'cash', 'completed', 1, ?, ?)`,
    args: [oid, outletId, `SMOKE-${i}`, total, now, now],
  });
  await c.execute({
    sql: `INSERT OR IGNORE INTO order_items (id, order_id, outlet_id, product_id, product_name, quantity, unit_price_minor_units, subtotal_minor_units, sync_updated_at, created_at, updated_at)
          VALUES (?, ?, ?, 'prod-kopi', 'Kopi Susu Gula Aren', 1, 15000, 15000, 1, ?, ?)`,
    args: [`smoke-oi-a-${i}`, oid, outletId, now, now],
  });
  await c.execute({
    sql: `INSERT OR IGNORE INTO order_items (id, order_id, outlet_id, product_id, product_name, quantity, unit_price_minor_units, subtotal_minor_units, sync_updated_at, created_at, updated_at)
          VALUES (?, ?, ?, 'prod-ayam', 'Ayam Bawang Putih', 1, 22000, 22000, 1, ?, ?)`,
    args: [`smoke-oi-b-${i}`, oid, outletId, now, now],
  });
  await c.execute({
    sql: `INSERT OR IGNORE INTO order_items (id, order_id, outlet_id, product_id, product_name, quantity, unit_price_minor_units, subtotal_minor_units, sync_updated_at, created_at, updated_at)
          VALUES (?, ?, ?, 'prod-matcha', 'Matcha Latte', 1, 10000, 10000, 1, ?, ?)`,
    args: [`smoke-oi-c-${i}`, oid, outletId, now, now],
  });
}
console.log("smoke sales data seeded for", outletId);
process.exit(0);
