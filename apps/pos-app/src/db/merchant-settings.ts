import dayjs from "dayjs";
import { eq } from "drizzle-orm";
import { getSyncClient } from "~/lib/api/sync";
import { currentMerchantId } from "~/lib/auth/session";
import { db, TABLE } from "./index";

type MerchantSettingsRow = typeof TABLE.merchantSettings.$inferSelect;

export interface MerchantSettingsPatch {
  readonly allowSellWhenOutOfStock?: boolean;
}

export async function getMerchantSettings(): Promise<
  MerchantSettingsRow | undefined
> {
  const merchantId = currentMerchantId();
  if (!merchantId) {
    return;
  }

  const [row] = await db
    .select()
    .from(TABLE.merchantSettings)
    .where(eq(TABLE.merchantSettings.merchantId, merchantId))
    .limit(1);
  return row;
}

/** The merchant-level default — mirrors the DB column default so a row
    that was never written behaves like the toggle being ON. */
export async function getAllowSellWhenOutOfStock(): Promise<boolean> {
  const row = await getMerchantSettings();
  return row?.deletedAt == null
    ? (row?.allowSellWhenOutOfStock ?? true)
    : true;
}

/**
 * Upsert the merchant's single merchant_settings row (create if absent)
 * and enqueue the change for sync. Only provided fields are updated.
 */
export async function upsertMerchantSettings(
  patch: MerchantSettingsPatch
): Promise<MerchantSettingsRow> {
  const merchantId = currentMerchantId();
  if (!merchantId) {
    throw new Error("upsertMerchantSettings: no active merchant");
  }

  const now = dayjs().toISOString();

  return await getSyncClient().writeTransaction(db, async (tx) => {
    const [existing] = await tx
      .select()
      .from(TABLE.merchantSettings)
      .where(eq(TABLE.merchantSettings.merchantId, merchantId))
      .limit(1);

    if (existing) {
      const [row] = await tx
        .update(TABLE.merchantSettings)
        .set({
          ...(patch.allowSellWhenOutOfStock !== undefined
            ? { allowSellWhenOutOfStock: patch.allowSellWhenOutOfStock }
            : {}),
          updatedAt: now,
          isSynced: false,
        })
        .where(eq(TABLE.merchantSettings.id, existing.id))
        .returning();
      await getSyncClient().enqueueChange(tx, {
        operation: "update",
        rowId: row.id,
        table: TABLE.merchantSettings,
      });
      return row;
    }

    const [row] = await tx
      .insert(TABLE.merchantSettings)
      .values({
        merchantId,
        allowSellWhenOutOfStock: patch.allowSellWhenOutOfStock ?? true,
        createdAt: now,
        updatedAt: now,
        isSynced: false,
      })
      .returning();
    await getSyncClient().enqueueChange(tx, {
      operation: "insert",
      rowId: row.id,
      table: TABLE.merchantSettings,
    });
    return row;
  });
}
