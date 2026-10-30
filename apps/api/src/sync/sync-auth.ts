import { merchants, outlets } from "@sync-contract/api-schema";
import { eq } from "drizzle-orm";
import { db } from "../db";
import {
  type DeviceRow,
  getActiveDeviceByToken,
  isDeviceToken,
  resolveDeviceScope,
  touchDevice,
} from "../devices/service";
import { getBearerToken, getSessionFromRequest } from "../lib/session";

export type SyncAuth =
  | { kind: "user"; userId: string }
  | { kind: "device"; device: DeviceRow };

export type SyncAuthResult =
  | { ok: true; auth: SyncAuth }
  | { ok: false; status: 401; body: { error: string } };

/**
 * Sync accepts two credential kinds: device tokens (register-bound tablets,
 * staff-bound personal devices) and cloud user sessions (grandfathered
 * devices that still hold one).
 */
export async function authenticateSyncRequest(
  request: Request
): Promise<SyncAuthResult> {
  const bearerToken = getBearerToken(request);

  if (bearerToken && isDeviceToken(bearerToken)) {
    const device = await getActiveDeviceByToken(bearerToken);
    if (!device) {
      return { ok: false, status: 401, body: { error: "Unauthorized" } };
    }
    touchDevice(device.id).catch(() => undefined);
    return { ok: true, auth: { kind: "device", device } };
  }

  const session = await getSessionFromRequest(request);
  if (!session) {
    return { ok: false, status: 401, body: { error: "Unauthorized" } };
  }
  return { ok: true, auth: { kind: "user", userId: session.userId } };
}

export interface ResolvedSyncScope {
  merchantId: string;
  scopeId: string;
  scopeType: "merchant" | "outlet";
}

export async function resolveSyncScope(
  scopeId: string,
  auth: SyncAuth
): Promise<
  | { ok: true; scope: ResolvedSyncScope }
  | { ok: false; status: number; body: { error: string } }
> {
  if (auth.kind === "device") {
    const allowed = resolveDeviceScope(auth.device);
    if (scopeId !== allowed.scopeId) {
      return {
        ok: false,
        status: 403,
        body: { error: "Scope not allowed for this device" },
      };
    }
    return {
      ok: true,
      scope: {
        scopeId: allowed.scopeId,
        merchantId: auth.device.merchantId,
        scopeType: allowed.scopeType,
      },
    };
  }

  const merchant = await getMerchantById(scopeId);
  if (merchant) {
    return {
      ok: true,
      scope: { scopeId, merchantId: merchant.id, scopeType: "merchant" },
    };
  }

  const merchantId = await getOutletMerchantId(scopeId);
  if (merchantId) {
    return {
      ok: true,
      scope: { scopeId, merchantId, scopeType: "outlet" },
    };
  }

  return { ok: false, status: 404, body: { error: "Scope not found" } };
}

async function getMerchantById(id: string): Promise<{ id: string } | null> {
  const [row] = await db
    .select({ id: merchants.id })
    .from(merchants)
    .where(eq(merchants.id, id))
    .limit(1);
  return row ?? null;
}

async function getOutletMerchantId(outletId: string): Promise<string | null> {
  const [outlet] = await db
    .select({ merchantId: outlets.merchantId })
    .from(outlets)
    .where(eq(outlets.id, outletId))
    .limit(1);
  return outlet?.merchantId ?? null;
}
