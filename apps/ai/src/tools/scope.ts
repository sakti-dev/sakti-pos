import { outlets } from "@sync-contract/generated/2026-11-26/api-synced-schema";
import { and, eq, isNull } from "drizzle-orm";
import type { AiDb, ToolContext } from "./context";

/**
 * Resolve the merchant-scoped outlet ids for this request. When the
 * handshake carries an outletId, only that outlet is returned (verified
 * to belong to the merchant — the outletId is untrusted client input
 * otherwise). Result feeds `inList` predicates on outlet-scoped tables.
 *
 * Every tool MUST scope through this helper so a tampered outletId can
 * never read another merchant's rows.
 */
export async function scopedOutletIds(
  db: AiDb,
  ctx: ToolContext
): Promise<string[]> {
  const conditions = [
    eq(outlets.merchantId, ctx.merchantId),
    isNull(outlets.deletedAt),
  ];
  if (ctx.outletId !== undefined) {
    conditions.push(eq(outlets.id, ctx.outletId));
  }
  const rows = await db
    .select({ id: outlets.id })
    .from(outlets)
    .where(and(...conditions));
  return rows.map((r) => r.id);
}
