import { staff, userMerchants } from "@sync-contract/api-schema";
import { and, eq, isNull } from "drizzle-orm";
import { Elysia } from "elysia";
import { db } from "../db";
import { getActiveDeviceByToken, isDeviceToken } from "../devices/service";
import { narvik } from "../lib/auth";
import { authenticated } from "../lib/authenticated";
import { hashPin, verifyPinHash } from "../lib/pin-hash";
import { ForbiddenRequestError, throwIfFalse } from "../lib/request-auth";
import { getBearerToken } from "../lib/session";
import {
  BadRequestError,
  requireNonEmptyString,
  requirePin,
} from "../lib/validation";
import {
  StaffCreateRequest,
  StaffCurrentRequest,
  StaffDeleteRequest,
  StaffElevateRequest,
  StaffInviteRequest,
  StaffListRequest,
  StaffUpdatePinRequest,
  StaffUpdateRequest,
} from "./staff.model";

const INVITE_CODE_TTL_MS = 24 * 60 * 60 * 1000;

function generateInviteCode(): string {
  // Same unambiguous alphabet the old pairing codes used (no I, O, 0, 1).
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let index = 0; index < 8; index += 1) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function hasOutstandingInvite(expiresAt: string | null): boolean {
  return !!expiresAt && new Date(expiresAt).getTime() > Date.now();
}
async function verifyMerchantAccess(
  userId: string,
  merchantId: string
): Promise<boolean> {
  const [row] = await db
    .select({ id: userMerchants.id })
    .from(userMerchants)
    .where(
      and(
        eq(userMerchants.userId, userId),
        eq(userMerchants.merchantId, merchantId)
      )
    )
    .limit(1);
  return !!row;
}

async function getMerchantMembership(userId: string, merchantId: string) {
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

function encodeStaff(row: {
  createdAt?: string;
  id: string;
  merchantId: string;
  outletId: string | null;
  name: string;
  pin?: string | null;
  role: string;
  isActive: boolean;
  staffInviteExpiresAt?: string | null;
  updatedAt?: string;
}) {
  return {
    id: row.id,
    merchantId: row.merchantId,
    outletId: row.outletId,
    name: row.name,
    role: row.role,
    isActive: row.isActive,
    hasPin: !!row.pin,
    hasOutstandingInvite: hasOutstandingInvite(
      row.staffInviteExpiresAt ?? null
    ),
    createdAt: row.createdAt ?? "",
    updatedAt: row.updatedAt ?? "",
  };
}

// The API accepts all three roles because onboarding legitimately creates the
// owner's staff row; the team page UI is where owner creation is withheld.
function requireRole(
  value: string | undefined
): "cashier" | "manager" | "owner" {
  if (value === undefined || value === "") {
    return "cashier";
  }
  if (value === "cashier" || value === "manager" || value === "owner") {
    return value;
  }
  throw new BadRequestError("role is invalid");
}

export const staffRoutes = new Elysia({ prefix: "/api/v1/staff" })
  .use(authenticated)
  .post(
    "/current",
    {
      body: StaffCurrentRequest,
    },
    async ({ body, session }) => {
      const membership = await getMerchantMembership(
        session.userId,
        body.merchantId
      );

      if (!membership) {
        return {
          claimed: false,
          hasStaff: false,
          reason: "not-allowed",
          staff: undefined,
        };
      }

      const [mappedStaff] = await db
        .select({
          createdAt: staff.createdAt,
          id: staff.id,
          merchantId: staff.merchantId,
          outletId: staff.outletId,
          name: staff.name,
          pin: staff.pin,
          role: staff.role,
          isActive: staff.isActive,
          staffInviteExpiresAt: staff.staffInviteExpiresAt,
          updatedAt: staff.updatedAt,
        })
        .from(staff)
        .where(
          and(
            eq(staff.merchantId, body.merchantId),
            eq(staff.cloudUserId, session.userId),
            eq(staff.isActive, true)
          )
        )
        .limit(1);

      if (mappedStaff) {
        return {
          claimed: false,
          hasStaff: true,
          reason: "",
          staff: encodeStaff(mappedStaff),
        };
      }

      if (membership.role !== "owner") {
        return {
          claimed: false,
          hasStaff: false,
          reason: "not-allowed",
          staff: undefined,
        };
      }

      return await db.transaction(async (tx) => {
        const ownerRows = await tx
          .select({
            createdAt: staff.createdAt,
            id: staff.id,
            merchantId: staff.merchantId,
            outletId: staff.outletId,
            name: staff.name,
            pin: staff.pin,
            role: staff.role,
            isActive: staff.isActive,
            staffInviteExpiresAt: staff.staffInviteExpiresAt,
            updatedAt: staff.updatedAt,
          })
          .from(staff)
          .where(
            and(
              eq(staff.merchantId, body.merchantId),
              eq(staff.role, "owner"),
              eq(staff.isActive, true),
              isNull(staff.cloudUserId)
            )
          )
          .limit(2);

        if (ownerRows.length === 0) {
          return {
            claimed: false,
            hasStaff: false,
            reason: "no-staff",
            staff: undefined,
          };
        }

        if (ownerRows.length > 1) {
          return {
            claimed: false,
            hasStaff: false,
            reason: "ambiguous-owner",
            staff: undefined,
          };
        }

        const now = new Date().toISOString();
        const [claimedOwner] = await tx
          .update(staff)
          .set({
            cloudUserId: session.userId,
            updatedAt: now,
          })
          .where(and(eq(staff.id, ownerRows[0].id), isNull(staff.cloudUserId)))
          .returning({
            createdAt: staff.createdAt,
            id: staff.id,
            merchantId: staff.merchantId,
            outletId: staff.outletId,
            name: staff.name,
            pin: staff.pin,
            role: staff.role,
            isActive: staff.isActive,
            staffInviteExpiresAt: staff.staffInviteExpiresAt,
            updatedAt: staff.updatedAt,
          });

        if (!claimedOwner) {
          return {
            claimed: false,
            hasStaff: false,
            reason: "no-staff",
            staff: undefined,
          };
        }

        return {
          claimed: true,
          hasStaff: true,
          reason: "",
          staff: encodeStaff(claimedOwner),
        };
      });
    }
  )
  .post(
    "/create",
    {
      body: StaffCreateRequest,
    },
    async ({ body, session, set }) => {
      let merchantId: string;
      let name: string;
      let pin: string | null = null;
      try {
        merchantId = requireNonEmptyString(body.merchantId, "merchantId");
        name = requireNonEmptyString(body.name, "name", {
          minLength: 1,
          maxLength: 100,
        });
        // Team members join PIN-less; only onboarding sends the owner's own
        // final PIN.
        if (body.pin !== undefined) {
          pin = requirePin(body.pin);
        }
      } catch (error) {
        if (error instanceof BadRequestError) {
          set.status = error.status;
          return { error: error.message };
        }
        throw error;
      }

      throwIfFalse(
        await verifyMerchantAccess(session.userId, merchantId),
        new ForbiddenRequestError()
      );

      const pinHash = pin === null ? null : await hashPin(pin);
      const now = new Date().toISOString();

      const created = await db.transaction(async (tx) => {
        const [result] = await tx
          .insert(staff)
          .values({
            merchantId,
            // Empty string would violate the outlets foreign key — treat it
            // as "no outlet" the same as an omitted field.
            outletId: body.outletId ? body.outletId : null,
            name,
            pin: pinHash,
            role: requireRole(body.role),
            syncUpdatedAt: Date.now(),
            createdAt: now,
            updatedAt: now,
          })
          .returning();

        return result;
      });

      return {
        staff: encodeStaff({
          ...created,
          outletId: created.outletId,
        }),
      };
    }
  )
  .post(
    "/list",
    {
      body: StaffListRequest,
    },
    async ({ body, session }) => {
      throwIfFalse(
        await verifyMerchantAccess(session.userId, body.merchantId),
        new ForbiddenRequestError()
      );

      const results = await db
        .select({
          createdAt: staff.createdAt,
          id: staff.id,
          merchantId: staff.merchantId,
          outletId: staff.outletId,
          name: staff.name,
          pin: staff.pin,
          role: staff.role,
          isActive: staff.isActive,
          staffInviteExpiresAt: staff.staffInviteExpiresAt,
          updatedAt: staff.updatedAt,
        })
        .from(staff)
        .where(eq(staff.merchantId, body.merchantId));

      return {
        staff: results.map((row) => encodeStaff(row)),
      };
    }
  )
  .post(
    "/update-pin",
    {
      body: StaffUpdatePinRequest,
    },
    async ({ body, session, set }) => {
      let pin: string;
      try {
        pin = requirePin(body.pin);
      } catch (error) {
        if (error instanceof BadRequestError) {
          set.status = error.status;
          return { error: error.message };
        }
        throw error;
      }

      const [existing] = await db
        .select({ merchantId: staff.merchantId })
        .from(staff)
        .where(eq(staff.id, body.id))
        .limit(1);

      if (!existing) {
        set.status = 404;
        return { error: "Staff not found" };
      }

      throwIfFalse(
        await verifyMerchantAccess(session.userId, existing.merchantId),
        new ForbiddenRequestError()
      );

      const pinHash = await hashPin(pin);
      const now = new Date().toISOString();
      // An owner-set reset is FINAL: the owner deliberately hands this PIN
      // over, so there is no forced-change flag to clear.
      const updated = await db.transaction(async (tx) => {
        const [result] = await tx
          .update(staff)
          .set({ pin: pinHash, updatedAt: now })
          .where(eq(staff.id, body.id))
          .returning();

        return result;
      });

      return {
        staff: encodeStaff({
          ...updated,
          outletId: updated.outletId,
        }),
      };
    }
  )
  .post(
    "/delete",
    {
      body: StaffDeleteRequest,
    },
    async ({ body, session, set }) => {
      const [existing] = await db
        .select({ merchantId: staff.merchantId, role: staff.role })
        .from(staff)
        .where(eq(staff.id, body.id))
        .limit(1);

      if (!existing) {
        set.status = 404;
        return { error: "Staff not found" };
      }

      // The owner row anchors the merchant — deactivating it would lock
      // every owner out of staff management and the claim flow.
      if (existing.role === "owner") {
        set.status = 400;
        return { error: "Tidak bisa menonaktifkan pemilik toko" };
      }

      throwIfFalse(
        await verifyMerchantAccess(session.userId, existing.merchantId),
        new ForbiddenRequestError()
      );

      const now = new Date().toISOString();
      await db.transaction(async (tx) => {
        await tx
          .update(staff)
          .set({
            isActive: false,
            deletedAt: now,
            staffInviteCode: null,
            staffInviteExpiresAt: null,
            syncUpdatedAt: Date.now(),
            updatedAt: now,
          })
          .where(eq(staff.id, body.id));
      });

      return {
        success: true,
      };
    }
  )
  .post(
    "/update",
    {
      body: StaffUpdateRequest,
    },
    async ({ body, session, set }) => {
      const [existing] = await db
        .select({
          merchantId: staff.merchantId,
          isActive: staff.isActive,
          role: staff.role,
        })
        .from(staff)
        .where(eq(staff.id, body.id))
        .limit(1);

      if (!existing) {
        set.status = 404;
        return { error: "Staff not found" };
      }

      // Owner rows keep their role: demoting the merchant's anchor owner
      // would break the claim flow and lock owners out of staff management.
      if (
        existing.role === "owner" &&
        body.role !== undefined &&
        body.role !== "owner"
      ) {
        set.status = 400;
        return { error: "Peran pemilik toko tidak bisa diubah" };
      }

      throwIfFalse(
        await verifyMerchantAccess(session.userId, existing.merchantId),
        new ForbiddenRequestError()
      );

      let name: string | undefined;
      let role: "cashier" | "manager" | "owner" | undefined;
      try {
        if (body.name !== undefined) {
          name = requireNonEmptyString(body.name, "name", {
            minLength: 1,
            maxLength: 100,
          });
        }
        if (body.role !== undefined) {
          role = requireRole(body.role);
        }
      } catch (error) {
        if (error instanceof BadRequestError) {
          set.status = error.status;
          return { error: error.message };
        }
        throw error;
      }

      const now = new Date().toISOString();
      const [updated] = await db
        .update(staff)
        .set({
          ...(name === undefined ? {} : { name }),
          ...(role === undefined ? {} : { role }),
          syncUpdatedAt: Date.now(),
          updatedAt: now,
        })
        .where(eq(staff.id, body.id))
        .returning();

      return {
        staff: encodeStaff({
          ...updated,
          outletId: updated.outletId,
        }),
      };
    }
  )
  .post(
    "/invite",
    {
      body: StaffInviteRequest,
    },
    async ({ body, session, set }) => {
      const [existing] = await db
        .select({
          merchantId: staff.merchantId,
          isActive: staff.isActive,
          staffInviteExpiresAt: staff.staffInviteExpiresAt,
        })
        .from(staff)
        .where(eq(staff.id, body.staffId))
        .limit(1);

      if (!existing) {
        set.status = 404;
        return { error: "Staff not found" };
      }

      throwIfFalse(
        await verifyMerchantAccess(session.userId, existing.merchantId),
        new ForbiddenRequestError()
      );

      throwIfFalse(existing.isActive, new ForbiddenRequestError());

      // Overwriting any outstanding code invalidates it — regeneration is
      // the revoke mechanism for unclaimed invites.
      const code = generateInviteCode();
      const expiresAt = new Date(Date.now() + INVITE_CODE_TTL_MS).toISOString();
      const now = new Date().toISOString();

      const [updated] = await db
        .update(staff)
        .set({
          staffInviteCode: code,
          staffInviteExpiresAt: expiresAt,
          syncUpdatedAt: Date.now(),
          updatedAt: now,
        })
        .where(eq(staff.id, body.staffId))
        .returning();

      return {
        code,
        expiresAt,
        staff: encodeStaff({
          ...updated,
          outletId: updated.outletId,
        }),
      };
    }
  );

/* ── PIN elevation: owner PIN (verified server-side) → short-lived session ── */

const ELEVATE_WINDOW_MS = 60_000;
const ELEVATE_MAX_ATTEMPTS = 5;
const elevateAttempts = new Map<
  string,
  { count: number; windowStart: number; lockedUntil: number }
>();

/**
 * PIN elevation: the owner PIN (typed on a registered device) is verified
 * server-side against active owner staff rows; a match mints a short-lived
 * Narvik session for the owner's cloud user, letting team-management calls
 * run without a full email login.
 */
export const staffElevateRateLimiter = {
  check(key: string): number {
    const record = elevateAttempts.get(key);
    if (!record) {
      return 0;
    }
    return record.lockedUntil > Date.now()
      ? Math.ceil((record.lockedUntil - Date.now()) / 1000)
      : 0;
  },
  recordFailure(key: string): void {
    const record = elevateAttempts.get(key) ?? {
      count: 0,
      windowStart: Date.now(),
      lockedUntil: 0,
    };
    if (Date.now() - record.windowStart > ELEVATE_WINDOW_MS) {
      record.count = 0;
      record.windowStart = Date.now();
    }
    record.count += 1;
    if (record.count >= ELEVATE_MAX_ATTEMPTS) {
      record.lockedUntil = Date.now() + ELEVATE_WINDOW_MS;
      record.count = 0;
    }
    elevateAttempts.set(key, record);
  },
  clear(key: string): void {
    elevateAttempts.delete(key);
  },
};

async function resolveOwnerByPin(
  merchantId: string,
  pin: string
): Promise<string | null> {
  const rows = await db
    .select({
      id: staff.id,
      cloudUserId: staff.cloudUserId,
      pin: staff.pin,
    })
    .from(staff)
    .where(
      and(
        eq(staff.merchantId, merchantId),
        eq(staff.role, "owner"),
        eq(staff.isActive, true)
      )
    );

  for (const row of rows) {
    if (!(row.pin && row.cloudUserId)) {
      continue;
    }
    if (await verifyPinHash(row.pin, pin)) {
      return row.cloudUserId;
    }
  }
  return null;
}

export const staffElevateRoute = new Elysia({ prefix: "/api/v1/staff" }).post(
  "/elevate",
  {
    body: StaffElevateRequest,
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

    const rateKey = `${device.id}:${body.merchantId}`;
    const lockedFor = staffElevateRateLimiter.check(rateKey);
    if (lockedFor > 0) {
      set.status = 429;
      return {
        error: `Terlalu banyak percobaan. Coba lagi dalam ${lockedFor}s.`,
      };
    }

    let merchantId: string;
    try {
      merchantId = requireNonEmptyString(body.merchantId, "merchantId");
    } catch (error) {
      if (error instanceof BadRequestError) {
        set.status = error.status;
        return { error: error.message };
      }
      throw error;
    }

    // The device token pins the merchant: elevation is only valid for the
    // store this device is registered to.
    if (device.merchantId !== merchantId) {
      console.log(
        JSON.stringify({
          lvl: "warn",
          msg: "staff elevate merchant_mismatch",
          origin: "API",
          device_id: device.id,
          device_merchant_id: device.merchantId,
          requested_merchant_id: merchantId,
        })
      );
      set.status = 403;
      return { error: "Forbidden" };
    }

    const cloudUserId = await resolveOwnerByPin(merchantId, body.pin);
    if (!cloudUserId) {
      staffElevateRateLimiter.recordFailure(rateKey);
      console.log(
        JSON.stringify({
          lvl: "warn",
          msg: "staff elevate pin_mismatch",
          origin: "API",
          device_id: device.id,
          merchant_id: merchantId,
        })
      );
      set.status = 401;
      return { error: "PIN pemilik salah" };
    }

    staffElevateRateLimiter.clear(rateKey);
    const { token } = await narvik.createSession(cloudUserId);
    console.log(
      JSON.stringify({
        lvl: "info",
        msg: "staff elevate ok",
        origin: "API",
        device_id: device.id,
        user_id: cloudUserId,
      })
    );
    return { sessionToken: token };
  }
);
