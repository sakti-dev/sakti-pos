import type { Client } from "@libsql/client";

/**
 * Create the business tables the AI tools read, empty — for tests that
 * need valid SQL targets but zero data (empty-result-is-data).
 */
export async function createEmptyBusinessTables(client: Client): Promise<void> {
  const ddl = [
    `CREATE TABLE outlets (id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL, timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta', name TEXT NOT NULL, address TEXT, receipt_name TEXT, receipt_address TEXT, is_active INTEGER NOT NULL DEFAULT 1, use_tax INTEGER NOT NULL DEFAULT 0, tax_percentage INTEGER NOT NULL DEFAULT 0, use_service_charge INTEGER NOT NULL DEFAULT 0, service_charge_percentage INTEGER NOT NULL DEFAULT 0, deleted_at TEXT, sync_updated_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
    "CREATE TABLE orders (id TEXT PRIMARY KEY, outlet_id TEXT NOT NULL, register_id TEXT, staff_id TEXT, order_number TEXT NOT NULL, total_minor_units INTEGER NOT NULL, payment_method TEXT NOT NULL, amount_paid_minor_units INTEGER, change_amount_minor_units INTEGER, tax_minor_units INTEGER NOT NULL DEFAULT 0, service_charge_minor_units INTEGER NOT NULL DEFAULT 0, tax_percentage INTEGER NOT NULL DEFAULT 0, service_charge_percentage INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL, wallet_id TEXT, cancelled_by_staff_id TEXT, approved_by_staff_id TEXT, deleted_at TEXT, sync_updated_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
    "CREATE TABLE order_items (id TEXT PRIMARY KEY, order_id TEXT NOT NULL, outlet_id TEXT NOT NULL, product_id TEXT, product_name TEXT NOT NULL, quantity INTEGER NOT NULL, unit_price_minor_units INTEGER NOT NULL, original_price_minor_units INTEGER, subtotal_minor_units INTEGER NOT NULL, deleted_at TEXT, sync_updated_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
    "CREATE TABLE inventory_stocks (id TEXT PRIMARY KEY, outlet_id TEXT NOT NULL, target_type TEXT NOT NULL, target_id TEXT NOT NULL, on_hand_qty REAL NOT NULL DEFAULT 0, low_stock_threshold REAL NOT NULL DEFAULT 0, deleted_at TEXT, sync_updated_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
    "CREATE TABLE cash_shifts (id TEXT PRIMARY KEY, outlet_id TEXT NOT NULL, register_id TEXT, opened_by_staff_id TEXT, closed_by_staff_id TEXT, opened_at TEXT NOT NULL, closed_at TEXT, initial_float_minor_units INTEGER NOT NULL, expected_cash_minor_units INTEGER, actual_cash_minor_units INTEGER, difference_minor_units INTEGER, status TEXT NOT NULL, note TEXT, deleted_at TEXT, sync_updated_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
    "CREATE TABLE categories (id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL, name TEXT NOT NULL, sort_order INTEGER NOT NULL DEFAULT 0, is_active INTEGER NOT NULL DEFAULT 1, deleted_at TEXT, sync_updated_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
    "CREATE TABLE products (id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL, category_id TEXT, name TEXT NOT NULL, price_minor_units INTEGER NOT NULL, image_asset_id TEXT, is_active INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 0, deleted_at TEXT, sync_updated_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
    "CREATE TABLE wallets (id TEXT PRIMARY KEY, outlet_id TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, account_number TEXT, is_default INTEGER NOT NULL DEFAULT 0, current_balance_minor_units INTEGER NOT NULL DEFAULT 0, deleted_at TEXT, sync_updated_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
    "CREATE TABLE wallet_transactions (id TEXT PRIMARY KEY, outlet_id TEXT NOT NULL, wallet_id TEXT NOT NULL, type TEXT NOT NULL, amount_minor_units INTEGER NOT NULL, category TEXT, reference_id TEXT, notes TEXT, created_by_staff_id TEXT NOT NULL, deleted_at TEXT, sync_updated_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
    "CREATE TABLE ingredients (id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL, name TEXT NOT NULL, sku TEXT, unit TEXT NOT NULL DEFAULT 'Pcs', category TEXT, is_active INTEGER NOT NULL DEFAULT 1, deleted_at TEXT, sync_updated_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
    "CREATE TABLE cooking_recipes (id TEXT PRIMARY KEY, merchant_id TEXT NOT NULL, name TEXT NOT NULL, payload TEXT NOT NULL, deleted_at TEXT, sync_updated_at INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)",
  ];
  for (const sql of ddl) {
    await client.execute(sql);
  }
}
