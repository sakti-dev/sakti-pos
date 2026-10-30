import type { StaffRole } from "~/lib/auth/pin";

/**
 * Route access: currently every authenticated role may reach every screen.
 * Per-role restrictions are deferred — when they return, encode them here
 * (the router gate in lib/auth/provider.tsx is the only consumer) and keep
 * the deny-fallback target inside EVERY role's allowlist or the gate
 * ping-pongs (a kasir once got trapped on Mulai Jualan exactly this way).
 */
export const ROLE_LABELS: Record<StaffRole, string> = {
  cashier: "Kasir",
  manager: "Supervisor",
  owner: "Owner",
};

export function canAccessRoute(_role: StaffRole, _pathname: string): boolean {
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
