/**
 * Variant/modifier split data migration (plan: variant-modifier-split).
 *
 * Converts every live product_modifier_groups attachment into per-product
 * variants:
 *   1. one product_variants row per attached option (price = override ?? product base)
 *   2. inventory_stocks rows move modifier_option → product_variant (qty kept)
 *   3. links, groups and their options are soft-deleted (order history keeps
 *      the old option ids — rows are never hard-deleted)
 *
 * Every touched row gets sync_updated_at bumped so devices pull the change.
 * Idempotent: products that already carry variants are skipped.
 *
 * Run (LOCAL dev clone):  BUSINESS_TURSO_DATABASE_URL=file://…/local.db \
 *                           bun apps/api/scripts/migrate-variant-split.ts
 * Run (PROD go-live):     bun --env-file=packages/deploy/.env … (same script)
 */

import { createClient, type Client } from "@libsql/client";

const url = process.env.BUSINESS_TURSO_DATABASE_URL;
if (!url) {
  console.error("[split] BUSINESS_TURSO_DATABASE_URL missing");
  process.exit(1);
}
const authToken = process.env.BUSINESS_TURSO_AUTH_TOKEN;
const client: Client = createClient({ url, authToken });
const now = Date.now();
const nowIso = new Date().toISOString();

const scalar = (v: unknown): number =>
  typeof v === "number" ? v : Number.parseInt(String(v), 10);

// ── Idempotency guard ───────────────────────────────────────────────
const existing = await client.execute("SELECT COUNT(*) AS c FROM product_variants");
if (scalar(existing.rows[0]!.c) > 0 && process.env.FORCE !== "1") {
  console.log("[split] product_variants already populated — nothing to do");
  process.exit(0);
}

// ── 1. Live links grouped per product ───────────────────────────────
const links = await client.execute(`
  SELECT pmg.id AS link_id, pmg.product_id, p.price_minor_units AS base_price
  FROM product_modifier_groups pmg
  JOIN products p ON p.id = pmg.product_id
  WHERE pmg.deleted_at IS NULL
  ORDER BY pmg.product_id`);
const byProduct = new Map<string, { linkId: string; basePrice: number }[]>();
for (const r of links.rows) {
  const pid = String(r.product_id);
  if (!byProduct.has(pid)) {
    byProduct.set(pid, []);
  }
  byProduct.get(pid)!.push({ linkId: String(r.link_id), basePrice: scalar(r.base_price) });
}

/** Serving-choice groups stay MODIFIER templates (delta pricing), never
    become per-product variants. Manual decision — 1 store (plan 2b). */
const KEEP_AS_MODIFIER = new Set(["Hot/Cold"]);

const groupIds: string[] = [];
const exemptGroupIds: string[] = [];
let variantCount = 0;
let stockMoved = 0;
let productCount = 0;

for (const [productId, linksOfProduct] of byProduct) {
  // Resolve group ids + names from the links.
  const linkIds = linksOfProduct.map((l) => l.linkId);
  const ph = linkIds.map(() => "?").join(",");
  const gRes = await client.execute({
    sql: `SELECT pmg.group_id AS gid, g.name AS gname
          FROM product_modifier_groups pmg
          JOIN modifier_groups g ON g.id = pmg.group_id
          WHERE pmg.id IN (${ph})`,
    args: linkIds,
  });
  const convertedGIds: string[] = [];
  for (const r of gRes.rows) {
    if (KEEP_AS_MODIFIER.has(String(r.gname))) {
      exemptGroupIds.push(String(r.gid));
    } else {
      convertedGIds.push(String(r.gid));
    }
  }
  groupIds.push(...convertedGIds);

  const gIds = convertedGIds;
  const gPh = gIds.map(() => "?").join(",");
  if (gIds.length === 0) {
    // Every group on this product stays a modifier — nothing to convert.
    continue;
  }
  const optRes = await client.execute({
    sql: `SELECT id, label, price_override_minor_units FROM modifier_options
          WHERE group_id IN (${gPh}) AND deleted_at IS NULL
          ORDER BY sort_order, label`,
    args: gIds,
  });
  if (optRes.rows.length === 0) {
    continue;
  }
  productCount += 1;

  const basePrice =
    linksOfProduct[0]!.basePrice || 0;
  let sortOrder = 0;
  for (const opt of optRes.rows) {
    const optionId = String(opt.id);
    const variantId = crypto.randomUUID();
    const name = String(opt.label);
    const overrideRaw = opt.price_override_minor_units;
    const price =
      overrideRaw !== null && overrideRaw !== undefined
        ? scalar(overrideRaw)
        : basePrice;
    const sku = crypto.randomUUID();
    const inserted = await client.execute({
      sql: `INSERT INTO product_variants (id, merchant_id, product_id, name, price_minor_units, sku, sort_order, created_at, updated_at, sync_updated_at)
            SELECT ?, merchant_id, ?, ?, ?, ?, ?, ?, ?, ? FROM products WHERE id = ?`,
      args: [variantId, productId, name, price, sku, sortOrder, nowIso, nowIso, now, productId],
    });
    if (inserted.rowsAffected !== 1) {
      throw new Error(
        `[split] variant insert matched ${inserted.rowsAffected} rows for product ${productId} — aborting`
      );
    }
    variantCount += 1;
    sortOrder += 1;

    // Move tracked stock rows for this option → the new variant.
    const moved = await client.execute({
      sql: `UPDATE inventory_stocks
            SET target_type = 'product_variant', target_id = ?, sync_updated_at = ?
            WHERE target_type = 'modifier_option' AND target_id = ?`,
      args: [variantId, now, optionId],
    });
    stockMoved += moved.rowsAffected;
  }
}

// ── 2. Soft-delete links (except exempt modifier groups) ────────────
const ePh = exemptGroupIds.map(() => "?").join(",");
const linksDeleted = await client.execute(
  exemptGroupIds.length === 0
    ? {
        sql: `UPDATE product_modifier_groups
              SET deleted_at = ?, updated_at = ?, sync_updated_at = ?
              WHERE deleted_at IS NULL`,
        args: [nowIso, nowIso, now],
      }
    : {
        sql: `UPDATE product_modifier_groups
              SET deleted_at = ?, updated_at = ?, sync_updated_at = ?
              WHERE deleted_at IS NULL AND group_id NOT IN (${ePh})`,
        args: [nowIso, nowIso, now, ...exemptGroupIds],
      }
);

// ── 2b. Exempt groups: flip option pricing to delta (+Rp) ───────────
let deltaFlipped = 0;
if (exemptGroupIds.length > 0) {
  const flipped = await client.execute({
    sql: `UPDATE modifier_options
          SET price_delta_minor_units = COALESCE(price_override_minor_units, 0),
              price_override_minor_units = NULL,
              updated_at = ?, sync_updated_at = ?
          WHERE group_id IN (${ePh}) AND deleted_at IS NULL`,
    args: [nowIso, now, ...exemptGroupIds],
  });
  deltaFlipped = flipped.rowsAffected;
}

// ── 3. Soft-delete groups + options that became variants ────────────
let groupsDeleted = 0;
let optionsDeleted = 0;
for (const gid of new Set(groupIds)) {
  const g = await client.execute({
    sql: `UPDATE modifier_groups SET deleted_at = ?, updated_at = ?, sync_updated_at = ?
          WHERE id = ? AND deleted_at IS NULL`,
    args: [nowIso, nowIso, now, gid],
  });
  groupsDeleted += g.rowsAffected;
  const o = await client.execute({
    sql: `UPDATE modifier_options SET deleted_at = ?, updated_at = ?, sync_updated_at = ?
          WHERE group_id = ? AND deleted_at IS NULL`,
    args: [nowIso, nowIso, now, gid],
  });
  optionsDeleted += o.rowsAffected;
}

console.log(
  `[split] done: ${productCount} product(s), ${variantCount} variant(s) created, ` +
    `${stockMoved} stock row(s) moved, ${linksDeleted.rowsAffected} link(s), ` +
    `${groupsDeleted} group(s), ${optionsDeleted} option(s) soft-deleted, ` +
    `${deltaFlipped} exempt option(s) flipped to delta pricing`
);
