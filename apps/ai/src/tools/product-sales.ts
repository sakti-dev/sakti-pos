import {
  categories,
  orderItems,
  orders,
  products,
} from "@sync-contract/generated/2026-11-29/api-synced-schema";
import { and, between, eq, inArray, isNull, like, sql, sum } from "drizzle-orm";
import type { AiDb, Period, ToolContext } from "./context";
import { tokenizeFilter } from "./recipes";
import { scopedOutletIds } from "./scope";

export interface ProductSaleRow {
  productName: string;
  quantitySold: number;
  revenue: number;
}

/**
 * product_sales tool (per-product analytics — closes the known gap):
 * quantity + revenue for ONE product (case-insensitive name match on
 * the denormalized order_items.product_name) or every product in one
 * category. Closes the "penjualan produk X" / "produk paling sedikit
 * di kategori minuman" questions that aggregate tools can't answer.
 */
export async function productSales(
  db: AiDb,
  ctx: ToolContext,
  period: Period,
  productName?: string,
  categoryName?: string
): Promise<ProductSaleRow[]> {
  const outletIds = await scopedOutletIds(db, ctx);
  if (outletIds.length === 0) {
    return [];
  }

  const conditions = [
    inArray(orderItems.outletId, outletIds),
    isNull(orderItems.deletedAt),
    isNull(orders.deletedAt),
    eq(orders.status, "completed"),
    between(orders.createdAt, period.from, period.to),
  ];

  // Category narrowing: resolve category → its products, match items by
  // productId (falling back to nothing — unnamed items have no category).
  if (categoryName) {
    const productRows = await db
      .select({ id: products.id })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(
        and(
          eq(categories.name, categoryName),
          isNull(products.deletedAt),
          isNull(categories.deletedAt)
        )
      );
    if (productRows.length === 0) {
      return [];
    }
    const ids = productRows.map((p) => p.id);
    conditions.push(inArray(orderItems.productId, ids));
  }

  // Token-AND name matching: every whitespace token must appear in the
  // product name, order-free — "goreng ayam" matches "Ayam Bawang Putih".
  for (const token of tokenizeFilter(productName ?? "")) {
    conditions.push(like(orderItems.productName, `%${token}%`));
  }

  const rows = await db
    .select({
      productName: orderItems.productName,
      quantitySold: sum(orderItems.quantity).as("qty"),
      revenue: sum(orderItems.subtotalMinorUnits).as("revenue"),
    })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(and(...conditions))
    .groupBy(orderItems.productName)
    .orderBy(sql`qty DESC`);

  return rows.map((r) => ({
    productName: r.productName,
    quantitySold: Number(r.quantitySold ?? 0),
    revenue: Number(r.revenue ?? 0),
  }));
}
