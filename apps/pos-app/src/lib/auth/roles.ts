import type { StaffRole } from "~/lib/auth/pin";

/**
 * Route access: every authenticated role may reach every screen EXCEPT the
 * routes gated below (currently /assistant, owner+supervisor only). When
 * more gates return, keep the deny-fallback target inside EVERY role's
 * allowlist or the gate ping-pongs (a kasir once got trapped on Mulai
 * Jualan exactly this way).
 */
export const ROLE_LABELS: Record<StaffRole, string> = {
  cashier: "Kasir",
  manager: "Supervisor",
  owner: "Owner",
};

export function canAccessRoute(role: StaffRole, pathname: string): boolean {
  // Per-role restrictions return one route at a time as they ship. The
  // assistant reads business-wide data, so kasir stays out until a scoped
  // design exists. The deny-fallback (/transactions/cash-register) remains
  // open to every role — a denied route must never trap the gate.
  if (pathname === "/assistant" || pathname.startsWith("/assistant/")) {
    return role === "owner" || role === "manager";
  }
  return true;
}

export const ROLE_PERMISSIONS = {
  cancelOrder: (role: StaffRole): "direct" | "needs-approval" => {
    // Kasir may trigger a cancel; a supervisor/owner approves by PIN.
    return role === "cashier" ? "needs-approval" : "direct";
  },
  canManageStaff: (): boolean => true,
  // One shared drawer per outlet: whoever is on duty counts and closes it —
  // the recorded selisih is the accountability, not the role.
  canCloseKas: (): boolean => true,
  canEditMenu: (): boolean => true,
  canViewReports: (): boolean => true,
  canManageSettings: (): boolean => true,
} as const;
