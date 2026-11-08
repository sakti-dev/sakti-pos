import { env } from "cloudflare:workers";
import { staff, userMerchants } from "@sync-contract/api-schema";
import { and, eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { db } from "../db";
import { getActiveDeviceByToken, isDeviceToken } from "../devices/service";
import { getBearerToken, getSessionFromRequest } from "../lib/session";
import { AiAuthorizeRequest } from "./ai.model";

/**
 * Internal authorize endpoint for the AI worker (see openspec change
 * add-ai-assistant, design D2). The AI service holds no credentials; it
 * forwards the caller's bearer token here plus the shared internal secret,
 * and receives the tenancy + role that scope every assistant tool call.
 *
 * Gate: the X-Internal-Key header must equal the INTERNAL_KEY secret —
 * without it this route is a no-op 401 so it can never act as a public
 * token-resolution oracle.
 */
function internalKeyMatches(request: Request): boolean {
  // Worker runtime reads the Env binding (workerd has no `process` global);
  // bun test reads process.env. The typeof guard keeps both runtimes happy.
  const fromProcess =
    typeof process === "undefined" ? undefined : process.env.INTERNAL_KEY;
  const expected = fromProcess || env.INTERNAL_KEY;
  if (!expected) {
    return false;
  }
  return request.headers.get("x-internal-key") === expected;
}

async function resolveStaffRole(
  merchantId: string,
  staffId: string
): Promise<{ role: string; outletId: string | null } | null> {
  const [row] = await db
    .select({ role: staff.role, outletId: staff.outletId })
    .from(staff)
    .where(
      and(
        eq(staff.id, staffId),
        eq(staff.merchantId, merchantId),
        eq(staff.isActive, true)
      )
    )
    .limit(1);
  return row ?? null;
}

export const aiRoutes = new Elysia({ prefix: "/api/v1/ai" }).post(
  "/authorize",
  {
    body: AiAuthorizeRequest,
  },
  async ({ request, set }) => {
    if (!internalKeyMatches(request)) {
      set.status = 401;
      return { error: "Unauthorized" };
    }

    const bearer = getBearerToken(request);
    if (!bearer) {
      set.status = 401;
      return { error: "Unauthorized" };
    }

    // Path 1: device token (sakti_dev_…) — store tablet or joined
    // personal device. Role comes from the bound staff row; tablets
    // without a staff binding resolve via the owner's user_merchants
    // row only if the device carries a cloud user, which they do not —
    // so staff-less devices are rejected (no person to hold a role).
    if (isDeviceToken(bearer)) {
      const device = await getActiveDeviceByToken(bearer);
      if (!device) {
        set.status = 401;
        return { error: "Unauthorized" };
      }
      if (device.staffId) {
        const staffRow = await resolveStaffRole(
          device.merchantId,
          device.staffId
        );
        if (!staffRow) {
          set.status = 401;
          return { error: "Unauthorized" };
        }
        return {
          merchantId: device.merchantId,
          outletId: staffRow.outletId ?? device.outletId ?? null,
          role: staffRow.role,
          staffId: device.staffId,
          principalId: device.staffId,
        };
      }
      // Register-only device (pairing flow never binds staff): the
      // tablet IS the owner's own machine, so the role resolves from the
      // merchant's ONE owner membership — the same 1-owner-per-merchant
      // model the cloud-session path relies on. 0 or >1 memberships are
      // refused rather than guessed.
      const memberships = await db
        .select({
          merchantId: userMerchants.merchantId,
          role: userMerchants.role,
          userId: userMerchants.userId,
        })
        .from(userMerchants)
        .where(eq(userMerchants.merchantId, device.merchantId));
      const owners = memberships.filter((m) => m.role === "owner");
      if (owners.length !== 1) {
        set.status = 401;
        return { error: "Unauthorized" };
      }
      return {
        merchantId: device.merchantId,
        outletId: device.outletId ?? null,
        role: owners[0].role,
        staffId: null,
        principalId: owners[0].userId,
      };
    }

    // Path 2: narvik cloud session (owner email login). A cloud user can
    // hold several merchant memberships; the assistant scopes to the
    // merchant that carries the caller's role, so require exactly one
    // membership (the current product model: one owner per merchant).
    const session = await getSessionFromRequest(request);
    if (!session) {
      set.status = 401;
      return { error: "Unauthorized" };
    }
    const memberships = await db
      .select({
        merchantId: userMerchants.merchantId,
        role: userMerchants.role,
      })
      .from(userMerchants)
      .where(eq(userMerchants.userId, session.userId));

    if (memberships.length !== 1) {
      // 0 = no membership (rejected); >1 = ambiguous merchant context —
      // refuse rather than guess, per the repo's selection rule.
      set.status = 401;
      return { error: "Unauthorized" };
    }
    const membership = memberships[0];
    return {
      merchantId: membership.merchantId,
      outletId: null,
      role: membership.role,
      staffId: null,
      principalId: session.userId,
    };
  }
);
