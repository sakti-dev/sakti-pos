import { describe, expect, it } from "vitest";
import { canAccessRoute, ROLE_PERMISSIONS } from "../roles";

// Route restrictions are currently lifted for ALL roles (deferred design
// work — see roles.ts). These tests pin the OPEN state so the deferral is
// explicit. When per-role gates return: the router's deny-fallback target
// must stay inside EVERY role's allowlist or the gate ping-pongs (a kasir
// once got trapped on Mulai Jualan exactly this way).
describe("canAccessRoute — all roles, all routes (unlocked)", () => {
  it("everything is reachable for every role right now", () => {
    for (const role of ["cashier", "manager", "owner"] as const) {
      expect(canAccessRoute(role, "/")).toBe(true);
      expect(canAccessRoute(role, "/setting")).toBe(true);
      expect(canAccessRoute(role, "/setting/teams")).toBe(true);
      expect(canAccessRoute(role, "/inventory")).toBe(true);
      expect(canAccessRoute(role, "/catalog")).toBe(true);
      expect(canAccessRoute(role, "/transactions/dompet")).toBe(true);
    }
  });
});

describe("canAccessRoute — /assistant (owner + supervisor only)", () => {
  // The assistant reads business-wide data; kasir is out until a scoped
  // design exists. The gate's deny-fallback (/transactions/cash-register)
  // is open to every role, so a kasir bounce can never ping-pong.
  it("owner and supervisor pass", () => {
    expect(canAccessRoute("owner", "/assistant")).toBe(true);
    expect(canAccessRoute("manager", "/assistant")).toBe(true);
  });

  it("kasir is denied — exact path and any subpath", () => {
    expect(canAccessRoute("cashier", "/assistant")).toBe(false);
    expect(canAccessRoute("cashier", "/assistant/other")).toBe(false);
  });
});

describe("ROLE_PERMISSIONS", () => {
  it("kasir cancel needs approval; supervisor/owner are direct", () => {
    expect(ROLE_PERMISSIONS.cancelOrder("cashier")).toBe("needs-approval");
    expect(ROLE_PERMISSIONS.cancelOrder("manager")).toBe("direct");
    expect(ROLE_PERMISSIONS.cancelOrder("owner")).toBe("direct");
  });

  it("anyone on duty can close kas", () => {
    expect(ROLE_PERMISSIONS.canCloseKas()).toBe(true);
  });
});
