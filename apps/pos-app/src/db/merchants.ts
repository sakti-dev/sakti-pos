import { eq } from "drizzle-orm";
import { getSyncClient } from "~/lib/api/sync";
import { currentMerchantId } from "~/lib/auth/session";
import { createLogger } from "~/lib/utils";
import { db, TABLE } from "./index";

const log = createLogger({
  domain: "SETTINGS",
  module: "merchants",
});

export interface MerchantProfile {
  readonly email: string | null;
  readonly name: string;
  readonly phone: string | null;
}

/** The active merchant's business profile (synced row). */
export async function getMerchantProfile(): Promise<MerchantProfile | null> {
  const merchantId = currentMerchantId();
  if (!merchantId) {
    return null;
  }
  const rows = await db
    .select({
      email: TABLE.merchants.email,
      name: TABLE.merchants.name,
      phone: TABLE.merchants.phone,
    })
    .from(TABLE.merchants)
    .where(eq(TABLE.merchants.id, merchantId));
  const row = rows[0];
  if (!row) {
    return null;
  }
  return { email: row.email, name: row.name, phone: row.phone };
}

/** Update the business profile; rides the sync outbox to every device. */
export async function saveMerchantProfile(patch: {
  readonly email?: string | null;
  readonly name?: string;
  readonly phone?: string | null;
}): Promise<void> {
  const merchantId = currentMerchantId();
  if (!merchantId) {
    throw new Error("merchants: no active merchant");
  }
  const now = new Date().toISOString();
  await getSyncClient().writeTransaction(db, async (tx) => {
    const updated = await tx
      .update(TABLE.merchants)
      .set({ ...patch, isSynced: false, updatedAt: now })
      .where(eq(TABLE.merchants.id, merchantId))
      .returning({ id: TABLE.merchants.id });

    const row = updated[0];
    if (!row) {
      throw new Error("merchants: profile update matched no row");
    }

    await getSyncClient().enqueueChange(tx, {
      operation: "update",
      rowId: row.id,
      table: TABLE.merchants,
    });
  });
  log.info("profile_saved", { merchantId });
}
