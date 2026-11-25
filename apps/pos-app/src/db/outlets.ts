import dayjs from "dayjs";
import { and, asc, eq } from "drizzle-orm";
import { getSyncClient } from "~/lib/api/sync";
import {
  currentMerchantId,
  currentOutletId,
  DEFAULT_CHARGE_CONFIG,
  type OutletChargeConfig,
  setChargeConfig,
} from "~/lib/auth/session";
import { createLogger } from "~/lib/utils";
import { db, TABLE } from "./index";

const outletLogger = createLogger({
  domain: "SETTINGS",
  module: "outlets",
});

const MIN_PERCENT = 0;
const MAX_PERCENT = 100;

/** Display name of the active outlet, or null when unknown/not loaded. */
export async function getOutletName(): Promise<string | null> {
  const outletId = currentOutletId();
  if (!outletId) {
    return null;
  }
  const rows = await db
    .select({ name: TABLE.outlets.name })
    .from(TABLE.outlets)
    .where(eq(TABLE.outlets.id, outletId));
  return rows[0]?.name ?? null;
}

export interface OutletReceiptHeader {
  /** Derived print header: receiptName, else "Merchant - Outlet". */
  readonly address: string | null;
  readonly merchantName: string;
  readonly name: string;
  readonly outletAddress: string | null;
  readonly outletId: string;
  readonly outletName: string;
  readonly receiptAddress: string | null;
  readonly receiptName: string | null;
}

/** Header for the printed struk: receiptName falls back to
    "Merchant - Outlet" (e.g. "Warmindo Titik Temu - Pusat"); address
    falls back to the outlet address. All synced outlet fields. */
export async function getOutletReceiptHeader(): Promise<OutletReceiptHeader> {
  const outletId = currentOutletId();
  if (!outletId) {
    return {
      address: null,
      merchantName: "",
      name: "",
      outletAddress: null,
      outletId: "",
      outletName: "",
      receiptAddress: null,
      receiptName: null,
    };
  }
  const rows = await db
    .select({
      address: TABLE.outlets.address,
      id: TABLE.outlets.id,
      merchantName: TABLE.merchants.name,
      name: TABLE.outlets.name,
      receiptAddress: TABLE.outlets.receiptAddress,
      receiptName: TABLE.outlets.receiptName,
    })
    .from(TABLE.outlets)
    .innerJoin(
      TABLE.merchants,
      eq(TABLE.outlets.merchantId, TABLE.merchants.id)
    )
    .where(eq(TABLE.outlets.id, outletId));
  const row = rows[0];
  if (!row) {
    return {
      address: null,
      merchantName: "",
      name: "",
      outletAddress: null,
      outletId: "",
      outletName: "",
      receiptAddress: null,
      receiptName: null,
    };
  }
  return {
    address: row.receiptAddress || row.address,
    merchantName: row.merchantName,
    name: row.receiptName || `${row.merchantName} - ${row.name}`,
    outletAddress: row.address,
    outletId: row.id,
    outletName: row.name,
    receiptAddress: row.receiptAddress,
    receiptName: row.receiptName,
  };
}

/** Active outlets of the merchant — the switcher's list (owner/supervisor). */
export async function listActiveOutlets(
  merchantId: string
): Promise<{ id: string; name: string }[]> {
  return await db
    .select({ id: TABLE.outlets.id, name: TABLE.outlets.name })
    .from(TABLE.outlets)
    .where(
      and(
        eq(TABLE.outlets.merchantId, merchantId),
        eq(TABLE.outlets.isActive, true)
      )
    )
    .orderBy(asc(TABLE.outlets.name));
}

export interface OutletDetails {
  readonly address: string | null;
  readonly id: string;
  readonly name: string;
  readonly receiptAddress: string | null;
  readonly receiptName: string | null;
}

/** All active outlets with their editable details (Cabang section). */
export async function listOutletDetails(): Promise<readonly OutletDetails[]> {
  const merchantId = currentMerchantId();
  if (!merchantId) {
    outletLogger.warn("list_skipped_no_merchant");
    return [];
  }
  const rows = await db
    .select({
      id: TABLE.outlets.id,
      name: TABLE.outlets.name,
      address: TABLE.outlets.address,
      receiptAddress: TABLE.outlets.receiptAddress,
      receiptName: TABLE.outlets.receiptName,
    })
    .from(TABLE.outlets)
    .where(
      and(
        eq(TABLE.outlets.merchantId, merchantId),
        eq(TABLE.outlets.isActive, true)
      )
    )
    .orderBy(asc(TABLE.outlets.name));
  outletLogger.info("list_loaded", {
    count: rows.length,
    merchant_id: merchantId,
  });
  return rows;
}

/** Edit one outlet's identity + struk fields; rides the sync outbox. */
export async function saveOutletDetails(input: {
  readonly address: string;
  readonly id: string;
  readonly name: string;
  readonly receiptAddress: string | null;
  readonly receiptName: string | null;
}): Promise<void> {
  const now = new Date().toISOString();
  await getSyncClient().writeTransaction(db, async (tx) => {
    const updated = await tx
      .update(TABLE.outlets)
      .set({
        address: input.address,
        isSynced: false,
        name: input.name,
        receiptAddress: input.receiptAddress,
        receiptName: input.receiptName,
        updatedAt: now,
      })
      .where(eq(TABLE.outlets.id, input.id))
      .returning({ id: TABLE.outlets.id });

    const row = updated[0];
    if (!row) {
      throw new Error("outlets: update matched no row");
    }

    await getSyncClient().enqueueChange(tx, {
      operation: "update",
      rowId: row.id,
      table: TABLE.outlets,
    });
  });
}

export function isValidPercent(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= MIN_PERCENT &&
    value <= MAX_PERCENT
  );
}

/** Persist tax/service-charge config to the outlet row and enqueue it for
 * sync. Updates the session signal + localStorage cache on success. */
export async function saveChargeConfig(
  config: OutletChargeConfig
): Promise<void> {
  const outletId = currentOutletId();
  if (!outletId) {
    throw new Error("saveChargeConfig: no active outlet");
  }
  if (!isValidPercent(config.taxPercentage)) {
    throw new Error("saveChargeConfig: taxPercentage must be an integer 0-100");
  }
  if (!isValidPercent(config.serviceChargePercentage)) {
    throw new Error(
      "saveChargeConfig: serviceChargePercentage must be an integer 0-100"
    );
  }
  const effective: OutletChargeConfig = {
    useTax: config.useTax,
    taxPercentage: config.useTax ? config.taxPercentage : 0,
    useServiceCharge: config.useServiceCharge,
    serviceChargePercentage: config.useServiceCharge
      ? config.serviceChargePercentage
      : 0,
  };
  const now = dayjs().toISOString();

  await getSyncClient().writeTransaction(db, async (tx) => {
    const updated = await tx
      .update(TABLE.outlets)
      .set({
        useTax: effective.useTax,
        taxPercentage: effective.taxPercentage,
        useServiceCharge: effective.useServiceCharge,
        serviceChargePercentage: effective.serviceChargePercentage,
        updatedAt: now,
        isSynced: false,
      })
      .where(eq(TABLE.outlets.id, outletId))
      .returning({ id: TABLE.outlets.id });
    if (updated.length === 0) {
      throw new Error(
        "saveChargeConfig: outlet row is not present locally yet (sync pending); refusing to enqueue a phantom update"
      );
    }
    await getSyncClient().enqueueChange(tx, {
      operation: "update",
      rowId: outletId,
      table: TABLE.outlets,
    });
  });
  setChargeConfig(effective);
  outletLogger.info("charge_config_saved", {
    useTax: effective.useTax,
    taxPercentage: effective.taxPercentage,
    useServiceCharge: effective.useServiceCharge,
    serviceChargePercentage: effective.serviceChargePercentage,
  });
}

/** Read the outlet row's charge columns into the session (startup hydrate).
 * Falls back silently to the cached config when the row is unreachable. */
export async function hydrateChargeConfigFromDb(): Promise<void> {
  const outletId = currentOutletId();
  if (!outletId) {
    return;
  }
  try {
    const rows = await db
      .select({
        useTax: TABLE.outlets.useTax,
        taxPercentage: TABLE.outlets.taxPercentage,
        useServiceCharge: TABLE.outlets.useServiceCharge,
        serviceChargePercentage: TABLE.outlets.serviceChargePercentage,
      })
      .from(TABLE.outlets)
      .where(eq(TABLE.outlets.id, outletId));
    const row = rows[0];
    if (!row) {
      return;
    }
    setChargeConfig({
      useTax: row.useTax,
      taxPercentage: row.taxPercentage,
      useServiceCharge: row.useServiceCharge,
      serviceChargePercentage: row.serviceChargePercentage,
    });
    outletLogger.info("charge_config_hydrated", {
      useTax: row.useTax,
      taxPercentage: row.taxPercentage,
      useServiceCharge: row.useServiceCharge,
      serviceChargePercentage: row.serviceChargePercentage,
    });
  } catch (err) {
    outletLogger.warn("charge_config_hydrate_failed", {
      error: err instanceof Error ? err.message : String(err),
      fallback: DEFAULT_CHARGE_CONFIG,
    });
  }
}
