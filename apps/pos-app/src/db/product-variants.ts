import dayjs from "dayjs";
import { and, asc, eq, isNull } from "drizzle-orm";
import { getSyncClient } from "~/lib/api/sync";
import { currentMerchantId } from "~/lib/auth/session";
import { db, TABLE } from "./index";

type ProductVariantRow = typeof TABLE.productVariants.$inferSelect;

/** Live variants of a product, display order. */
export async function getProductVariants(productId: string): Promise<
  ProductVariantRow[]
> {
  const merchantId = currentMerchantId();
  if (!merchantId) {
    return [];
  }
  return await db
    .select()
    .from(TABLE.productVariants)
    .where(
      and(
        eq(TABLE.productVariants.productId, productId),
        isNull(TABLE.productVariants.deletedAt)
      )
    )
    .orderBy(asc(TABLE.productVariants.sortOrder), asc(TABLE.productVariants.id));
}

export interface ProductVariantDraft {
  /** Present = existing row (update); absent = insert. */
  readonly id?: string;
  readonly name: string;
  readonly priceMinorUnits: number;
}

/**
 * Diff-sync the product's variants against the form's draft list:
 * removed drafts are soft-deleted, changed drafts updated, new drafts
 * inserted (SKU generated server-side of the UI — uuid, no input field).
 */
export async function setProductVariants(
  productId: string,
  drafts: readonly ProductVariantDraft[]
): Promise<void> {
  const merchantId = currentMerchantId();
  if (!merchantId) {
    throw new Error("setProductVariants: no active merchant");
  }
  const now = dayjs().toISOString();

  await getSyncClient().writeTransaction(db, async (tx) => {
    const existing = await tx
      .select()
      .from(TABLE.productVariants)
      .where(
        and(
          eq(TABLE.productVariants.productId, productId),
          isNull(TABLE.productVariants.deletedAt)
        )
      );

    const wantedIds = new Set(
      drafts.flatMap((d) => (d.id ? [d.id] : []))
    );
    for (const row of existing) {
      if (wantedIds.has(row.id)) {
        continue;
      }
      await tx
        .update(TABLE.productVariants)
        .set({ deletedAt: now, updatedAt: now, isSynced: false })
        .where(eq(TABLE.productVariants.id, row.id));
      await getSyncClient().enqueueChange(tx, {
        operation: "update",
        rowId: row.id,
        table: TABLE.productVariants,
      });
    }

    let sortOrder = 0;
    for (const draft of drafts) {
      if (draft.id) {
        const current = existing.find((row) => row.id === draft.id);
        if (
          current &&
          current.name === draft.name &&
          current.priceMinorUnits === draft.priceMinorUnits &&
          current.sortOrder === sortOrder
        ) {
          continue; // fully in sync, including position
        }
        await tx
          .update(TABLE.productVariants)
          .set({
            name: draft.name,
            priceMinorUnits: draft.priceMinorUnits,
            // Position is part of the draft's identity: a moved row is a
            // changed row even when name and price did not move.
            sortOrder,
            updatedAt: now,
            isSynced: false,
          })
          .where(eq(TABLE.productVariants.id, draft.id));
        await getSyncClient().enqueueChange(tx, {
          operation: "update",
          rowId: draft.id,
          table: TABLE.productVariants,
        });
      } else {
        const [row] = await tx
          .insert(TABLE.productVariants)
          .values({
            merchantId,
            productId,
            name: draft.name,
            priceMinorUnits: draft.priceMinorUnits,
            sku: crypto.randomUUID(),
            sortOrder,
            createdAt: now,
            updatedAt: now,
          })
          .returning();
        await getSyncClient().enqueueChange(tx, {
          operation: "insert",
          rowId: row.id,
          table: TABLE.productVariants,
        });
      }
      sortOrder += 1;
    }
  });
}
