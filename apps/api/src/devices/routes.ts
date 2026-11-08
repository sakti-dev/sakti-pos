import {
  devices,
  merchants,
  outlets,
  registers,
  staff,
  userMerchants,
} from "@sync-contract/api-schema";
import { and, asc, eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { db } from "../db";
import { authenticated } from "../lib/authenticated";
import { hashPin } from "../lib/pin-hash";
import { ForbiddenRequestError, throwIfFalse } from "../lib/request-auth";
import { getBearerToken } from "../lib/session";
import { BadRequestError, requireNonEmptyString } from "../lib/validation";
import {
  DeviceContextRequest,
  DeviceJoinRequest,
  DeviceListRequest,
  DeviceRegisterRequest,
  DeviceRevokeRequest,
  DeviceUpdateOwnPinRequest,
} from "./devices.model";
import {
  type DeviceRow,
  getActiveDeviceByToken,
  isDeviceToken,
  mintDevice,
} from "./service";

export function generateShortId(): string {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

async function getMerchantMembership(
  userId: string,
  merchantId: string
): Promise<{ role: string } | null> {
  const [row] = await db
    .select({ id: userMerchants.id, role: userMerchants.role })
    .from(userMerchants)
    .where(
      and(
        eq(userMerchants.userId, userId),
        eq(userMerchants.merchantId, merchantId)
      )
    )
    .limit(1);
  return row ?? null;
}

function isBadRequest(error: unknown): error is BadRequestError {
  return error instanceof BadRequestError;
}

const SIX_DIGIT_PIN = /^\d{6}$/;

const OUTLET_COLUMNS = {
  id: outlets.id,
  merchantId: outlets.merchantId,
  name: outlets.name,
  timezone: outlets.timezone,
};

interface ContextOutlet {
  id: string;
  merchantId: string;
  name: string;
  timezone: string;
}

type ContextOutletResult =
  | { outlet: ContextOutlet }
  | { error: string; status: number };

/**
 * Outlet resolution for a device: an explicit switcher target (validated
 * against the device's merchant) first, then the staff row's outlet, then
 * the merchant's first active outlet.
 */
async function resolveContextOutlet(
  device: DeviceRow,
  requestedOutletId: string | undefined
): Promise<ContextOutletResult> {
  if (requestedOutletId !== undefined) {
    const [target] = await db
      .select(OUTLET_COLUMNS)
      .from(outlets)
      .where(eq(outlets.id, requestedOutletId))
      .limit(1);
    if (!target) {
      return { error: "Outlet not found", status: 404 };
    }
    if (target.merchantId !== device.merchantId) {
      return { error: "Forbidden", status: 403 };
    }
    return { outlet: target };
  }

  if (device.staffId) {
    const [staffRow] = await db
      .select({ outletId: staff.outletId })
      .from(staff)
      .where(eq(staff.id, device.staffId))
      .limit(1);
    if (staffRow?.outletId) {
      const [resolved] = await db
        .select(OUTLET_COLUMNS)
        .from(outlets)
        .where(eq(outlets.id, staffRow.outletId))
        .limit(1);
      if (!resolved) {
        return { error: "Outlet not found", status: 404 };
      }
      return { outlet: resolved };
    }
  }

  const [firstOutlet] = await db
    .select(OUTLET_COLUMNS)
    .from(outlets)
    .where(
      and(eq(outlets.merchantId, device.merchantId), eq(outlets.isActive, true))
    )
    .orderBy(asc(outlets.createdAt))
    .limit(1);
  if (!firstOutlet) {
    return { error: "Outlet not found", status: 404 };
  }
  return { outlet: firstOutlet };
}

export const devicesRoutes = new Elysia({ prefix: "/api/v1/devices" })
  .post(
    "/join",
    {
      body: DeviceJoinRequest,
    },
    async ({ body, set }) => {
      let code: string;
      try {
        code = requireNonEmptyString(body.code, "code", {
          minLength: 8,
          maxLength: 8,
        });
      } catch (error) {
        if (isBadRequest(error)) {
          set.status = error.status;
          return { error: error.message };
        }
        throw error;
      }

      const [row] = await db
        .select({
          staffId: staff.id,
          staffName: staff.name,
          staffRole: staff.role,
          staffOutletId: staff.outletId,
          merchantId: staff.merchantId,
          inviteExpiresAt: staff.staffInviteExpiresAt,
          merchantName: merchants.name,
          isActive: staff.isActive,
          staffPin: staff.pin,
        })
        .from(staff)
        .innerJoin(merchants, eq(merchants.id, staff.merchantId))
        .where(eq(staff.staffInviteCode, code))
        .limit(1);

      if (!row) {
        set.status = 404;
        return { error: "Kode tidak ditemukan" };
      }
      if (!row.isActive) {
        set.status = 403;
        return { error: "Staff is deactivated" };
      }
      if (
        !row.inviteExpiresAt ||
        new Date(row.inviteExpiresAt).getTime() <= Date.now()
      ) {
        set.status = 410;
        return { error: "Kode sudah kadaluarsa" };
      }

      const { token } = await mintDevice({
        merchantId: row.merchantId,
        outletId: row.staffOutletId,
        registerId: null,
        staffId: row.staffId,
      });

      // Single use: clear the code so it cannot bind another device. The
      // syncUpdatedAt bump makes the pull emit the cleared code to tablets.
      const now = new Date().toISOString();
      await db
        .update(staff)
        .set({
          staffInviteCode: null,
          staffInviteExpiresAt: null,
          syncUpdatedAt: Date.now(),
          updatedAt: now,
        })
        .where(eq(staff.id, row.staffId));

      return {
        deviceToken: token,
        merchantId: row.merchantId,
        merchantName: row.merchantName,
        staffId: row.staffId,
        staffName: row.staffName,
        staffRole: row.staffRole,
        outletId: row.staffOutletId,
        hasPin: row.staffPin !== null,
      };
    }
  )
  .post(
    "/update-own-pin",
    {
      body: DeviceUpdateOwnPinRequest,
    },
    async ({ body, request, set }) => {
      const bearer = getBearerToken(request);
      if (!(bearer && isDeviceToken(bearer))) {
        set.status = 401;
        return { error: "Unauthorized" };
      }
      const device = await getActiveDeviceByToken(bearer);
      // Only staff-bound personal devices may set their own PIN, and only
      // for their own staff row — register-bound tablets have no person.
      if (!device?.staffId) {
        set.status = 401;
        return { error: "Unauthorized" };
      }

      if (!SIX_DIGIT_PIN.test(body.newPin)) {
        set.status = 400;
        return { error: "PIN harus 6 angka" };
      }

      // Initial PIN set only: the device was minted through a single-use
      // invite code, which is the authority — no currentPin exists to
      // verify. A row that already has a PIN is refused; later changes go
      // through owner reset or the device's own local self-change.
      const [row] = await db
        .select({ pin: staff.pin, isActive: staff.isActive })
        .from(staff)
        .where(eq(staff.id, device.staffId))
        .limit(1);

      if (!row?.isActive) {
        set.status = 404;
        return { error: "Staff not found" };
      }
      if (row.pin) {
        set.status = 409;
        return { error: "PIN sudah diatur — masuk dengan PIN kamu" };
      }

      const pinHash = await hashPin(body.newPin);
      const now = new Date().toISOString();
      const updated = await db
        .update(staff)
        .set({
          pin: pinHash,
          syncUpdatedAt: Date.now(),
          updatedAt: now,
        })
        .where(and(eq(staff.id, device.staffId), eq(staff.isActive, true)))
        .returning({ id: staff.id });

      if (!updated[0]) {
        set.status = 404;
        return { error: "Staff not found" };
      }

      return { ok: true };
    }
  )
  .post(
    "/context",
    {
      body: DeviceContextRequest,
    },
    async ({ body, request, set }) => {
      const bearer = getBearerToken(request);
      if (!(bearer && isDeviceToken(bearer))) {
        set.status = 401;
        return { error: "Unauthorized" };
      }
      const device = await getActiveDeviceByToken(bearer);
      if (!device) {
        set.status = 401;
        return { error: "Unauthorized" };
      }

      const resolved = await resolveContextOutlet(device, body.outletId);
      if ("error" in resolved) {
        set.status = resolved.status;
        return { error: resolved.error };
      }
      const outlet = resolved.outlet;

      let [register] = await db
        .select()
        .from(registers)
        .where(
          and(eq(registers.outletId, outlet.id), eq(registers.isActive, true))
        )
        .orderBy(asc(registers.createdAt))
        .limit(1);

      if (!register) {
        const now = new Date().toISOString();
        [register] = await db
          .insert(registers)
          .values({
            outletId: outlet.id,
            name: "Register 1",
            shortId: generateShortId(),
            isActive: true,
            syncUpdatedAt: Date.now(),
            createdAt: now,
            updatedAt: now,
          })
          .returning();
      }

      return {
        outlet: {
          id: outlet.id,
          merchantId: outlet.merchantId,
          name: outlet.name,
          timezone: outlet.timezone,
        },
        register: {
          id: register.id,
          outletId: register.outletId,
          name: register.name,
          shortId: register.shortId,
        },
      };
    }
  )
  // Session-authed routes start here: /join and /update-own-pin above do
  // their own device-token auth, since their callers (freshly joined
  // phones) hold no cloud session.
  .use(authenticated)
  .post(
    "/register",
    {
      body: DeviceRegisterRequest,
    },
    async ({ body, session, set }) => {
      let outletId: string;
      let registerId: string;
      try {
        outletId = requireNonEmptyString(body.outletId, "outletId");
        registerId = requireNonEmptyString(body.registerId, "registerId");
      } catch (error) {
        if (isBadRequest(error)) {
          set.status = error.status;
          return { error: error.message };
        }
        throw error;
      }

      const [outlet] = await db
        .select({
          id: outlets.id,
          merchantId: outlets.merchantId,
          name: outlets.name,
          timezone: outlets.timezone,
        })
        .from(outlets)
        .where(eq(outlets.id, outletId))
        .limit(1);

      if (!outlet) {
        set.status = 404;
        return { error: "Outlet not found" };
      }

      throwIfFalse(
        !!(await getMerchantMembership(session.userId, outlet.merchantId)),
        new ForbiddenRequestError()
      );

      const [register] = await db
        .select({
          id: registers.id,
          outletId: registers.outletId,
          name: registers.name,
          shortId: registers.shortId,
        })
        .from(registers)
        .where(
          and(eq(registers.id, registerId), eq(registers.outletId, outletId))
        )
        .limit(1);

      if (!register) {
        set.status = 404;
        return { error: "Register not found" };
      }

      const { token } = await mintDevice({
        merchantId: outlet.merchantId,
        outletId: outlet.id,
        registerId: register.id,
        staffId: null,
      });

      return {
        deviceToken: token,
        outlet: {
          id: outlet.id,
          merchantId: outlet.merchantId,
          name: outlet.name,
          timezone: outlet.timezone ?? "Asia/Jakarta",
        },
        register,
      };
    }
  )
  .post(
    "/revoke",
    {
      body: DeviceRevokeRequest,
    },
    async ({ body, session, set }) => {
      const [device] = await db
        .select({
          merchantId: devices.merchantId,
          revokedAt: devices.revokedAt,
        })
        .from(devices)
        .where(eq(devices.id, body.deviceId))
        .limit(1);

      if (!device) {
        set.status = 404;
        return { error: "Device not found" };
      }

      throwIfFalse(
        !!(await getMerchantMembership(session.userId, device.merchantId)),
        new ForbiddenRequestError()
      );

      if (!device.revokedAt) {
        await db
          .update(devices)
          .set({ revokedAt: new Date().toISOString() })
          .where(eq(devices.id, body.deviceId));
      }

      return { success: true };
    }
  )
  .post(
    "/list",
    {
      body: DeviceListRequest,
    },
    async ({ body, session }) => {
      throwIfFalse(
        !!(await getMerchantMembership(session.userId, body.merchantId)),
        new ForbiddenRequestError()
      );

      const rows = await db
        .select({
          id: devices.id,
          outletId: devices.outletId,
          registerId: devices.registerId,
          staffId: devices.staffId,
          createdAt: devices.createdAt,
          lastSeenAt: devices.lastSeenAt,
          revokedAt: devices.revokedAt,
        })
        .from(devices)
        .where(eq(devices.merchantId, body.merchantId));

      return { devices: rows };
    }
  );
