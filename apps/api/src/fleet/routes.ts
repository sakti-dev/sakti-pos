import { env } from "cloudflare:workers";
import { Elysia, t } from "elysia";
import type { Static } from "typebox";

/**
 * Fleet rollout gate (sakti-pos-fleet-deployment). A deliberately tiny
 * unauthenticated read: the app polls this on resume / every 15 min so a
 * mid-session MIN_APP_VERSION change reaches long-running devices (F3)
 * and degraded-startup devices (F2). Carries no user data.
 */
export const FleetGateResponse = t.Object({
  deadline: t.Optional(t.String()),
  minAppVersion: t.Optional(t.String()),
});

export type FleetGateResponse = Static<typeof FleetGateResponse>;

export const fleetRoutes = new Elysia({ name: "fleet-gate" }).get(
  "/api/v1/fleet/gate",
  { response: FleetGateResponse },
  () => {
    // Both values deploy as wrangler secrets — the generated Env
    // interface never carries them, hence the narrow cast.
    const fleetEnv = env as {
      MIN_APP_VERSION?: string;
      MIN_APP_VERSION_DEADLINE?: string;
    };
    const minAppVersion = fleetEnv.MIN_APP_VERSION;
    const deadline = fleetEnv.MIN_APP_VERSION_DEADLINE;
    return {
      // A deadline without a min version gates nothing — omit both so
      // a mis-set secret can never half-arm the gate.
      ...(minAppVersion ? { minAppVersion } : {}),
      ...(minAppVersion && deadline ? { deadline } : {}),
    };
  }
);
