import { env } from "cloudflare:workers";
import { userMerchants } from "@sync-contract/api-schema";
import {
  outlets,
  paymentSettings,
  wallets,
} from "@sync-contract/generated/2026-12-01/api-synced-schema";
import { and, eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { db } from "../db";
import { getActiveDeviceByToken, isDeviceToken } from "../devices/service";
import { ForbiddenRequestError, throwIfFalse } from "../lib/request-auth";
import { getBearerToken, getSessionFromRequest } from "../lib/session";
import { BadRequestError, requireNonEmptyString } from "../lib/validation";
import { StartupRequest } from "./startup.model";

const DEFAULT_CASH_WALLET_NAME = "Tunai";
const DEFAULT_QRIS_WALLET_NAME = "QRIS";

/**
 * The startup endpoint is a store-update trigger, not a person-scoped call:
 * whenever a release adds new server-side invariants, the next login on ANY
 * device of the outlet — owner session or device token — applies them.
 */
type StartupAuth =
  | { kind: "cloud"; userId: string }
  | {
      kind: "device";
      deviceId: string;
      merchantId: string;
      staffId: string | null;
    };

async function resolveStartupAuth(
  request: Request
): Promise<StartupAuth | null> {
  const bearer = getBearerToken(request);
  if (bearer && isDeviceToken(bearer)) {
    const device = await getActiveDeviceByToken(bearer);
    if (!device) {
      return null;
    }
    return {
      kind: "device",
      deviceId: device.id,
      merchantId: device.merchantId,
      staffId: device.staffId,
    };
  }

  const session = await getSessionFromRequest(request);
  if (!session) {
    return null;
  }
  return { kind: "cloud", userId: session.userId };
}

function logStartup(entry: {
  applied: string[];
  lvl?: "info" | "warn";
  msg: string;
  outletId: string;
  userId: string;
}): void {
  console.log(
    JSON.stringify({
      applied: entry.applied,
      lvl: entry.lvl ?? "info",
      msg: entry.msg,
      origin: "API",
      outlet_id: entry.outletId,
      user_id: entry.userId,
    })
  );
}

export const startupRoutes = new Elysia({ prefix: "/api/v1/startup" }).post(
  "/",
  {
    body: StartupRequest,
  },
  async ({ body, request, set }) => {
    let outletId: string;
    try {
      outletId = requireNonEmptyString(body.outletId, "outletId");
    } catch (error) {
      if (error instanceof BadRequestError) {
        set.status = error.status;
        return { error: error.message };
      }
      throw error;
    }

    const auth = await resolveStartupAuth(request);
    if (!auth) {
      set.status = 401;
      return { error: "Unauthorized" };
    }

    const [outlet] = await db
      .select({ id: outlets.id, merchantId: outlets.merchantId })
      .from(outlets)
      .where(eq(outlets.id, outletId))
      .limit(1)
      .catch((error: unknown) => {
        console.log(
          JSON.stringify({
            lvl: "error",
            msg: "startup outlet_lookup_failed",
            origin: "API",
            outlet_id: outletId,
            reason: error instanceof Error ? error.message : String(error),
          })
        );
        throw error;
      });

    if (!outlet) {
      set.status = 404;
      return { error: "Outlet not found" };
    }

    let actorId: string;
    if (auth.kind === "device") {
      // A device token is scoped to its merchant: it may only trigger
      // startup for outlets of its own store.
      throwIfFalse(
        auth.merchantId === outlet.merchantId,
        new ForbiddenRequestError()
      );
      actorId = auth.staffId
        ? `staff:${auth.staffId}`
        : `device:${auth.deviceId}`;
    } else {
      const [access] = await db
        .select({ id: userMerchants.id })
        .from(userMerchants)
        .where(
          and(
            eq(userMerchants.userId, auth.userId),
            eq(userMerchants.merchantId, outlet.merchantId)
          )
        )
        .limit(1);

      throwIfFalse(!!access, new ForbiddenRequestError());
      actorId = auth.userId;
    }

    const fail = (error: unknown): never => {
      console.log(
        JSON.stringify({
          lvl: "error",
          msg: "startup failed",
          origin: "API",
          outlet_id: outletId,
          reason: error instanceof Error ? error.message : String(error),
        })
      );
      throw error;
    };

    const now = new Date().toISOString();
    const applied: string[] = [];

    await db
      .transaction(async (tx) => {
        const existing = await tx
          .select({
            id: wallets.id,
            type: wallets.type,
          })
          .from(wallets)
          .where(eq(wallets.outletId, outletId));
        const existingTypes = new Set(existing.map((row) => row.type));

        /* Step: ensure_default_wallets — the outlet's cash drawer. */
        if (!existingTypes.has("cash")) {
          await tx.insert(wallets).values({
            id: crypto.randomUUID(),
            outletId,
            name: DEFAULT_CASH_WALLET_NAME,
            type: "cash",
            isDefault: true,
            currentBalanceMinorUnits: 0,
            syncUpdatedAt: Date.now(),
            createdAt: now,
            updatedAt: now,
          });
          applied.push("ensure_default_wallets");
        }

        /* Step: ensure_qris_wallet — only when the merchant has QRIS on. */
        const [settings] = await tx
          .select({
            qrisDinamisEnabled: paymentSettings.qrisDinamisEnabled,
            qrisStatisEnabled: paymentSettings.qrisStatisEnabled,
          })
          .from(paymentSettings)
          .where(eq(paymentSettings.merchantId, outlet.merchantId))
          .limit(1);
        const qrisEnabled = Boolean(
          settings?.qrisStatisEnabled || settings?.qrisDinamisEnabled
        );
        if (qrisEnabled && !existingTypes.has("qris")) {
          await tx.insert(wallets).values({
            id: crypto.randomUUID(),
            outletId,
            name: DEFAULT_QRIS_WALLET_NAME,
            type: "qris",
            isDefault: true,
            currentBalanceMinorUnits: 0,
            syncUpdatedAt: Date.now(),
            createdAt: now,
            updatedAt: now,
          });
          applied.push("ensure_qris_wallet");
        }
      })
      .catch((error: unknown) => {
        console.log(
          JSON.stringify({
            lvl: "error",
            msg: "startup failed",
            origin: "API",
            outlet_id: outletId,
            reason: error instanceof Error ? error.message : String(error),
          })
        );
        throw error;
      })
      .catch(fail);

    logStartup({
      applied,
      msg: applied.length > 0 ? "startup applied" : "startup noop",
      outletId,
      userId: actorId,
    });

    // MIN_APP_VERSION deploys as a wrangler secret — the generated Env
    // interface never carries it, hence the narrow cast (fleet rollout).
    const fleetEnv = env as {
      MIN_APP_VERSION?: string;
      MIN_APP_VERSION_DEADLINE?: string;
    };
    const minAppVersion = fleetEnv.MIN_APP_VERSION;
    const deadline = fleetEnv.MIN_APP_VERSION_DEADLINE;
    return {
      applied,
      ok: true,
      ...(minAppVersion ? { minAppVersion } : {}),
      ...(minAppVersion && deadline ? { deadline } : {}),
    };
  }
);
