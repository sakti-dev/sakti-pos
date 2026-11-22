import { eq } from "drizzle-orm";
import { db, TABLE } from "~/db";
import { eden } from "~/lib/api/eden";
import { verifyPinHash } from "~/lib/auth/pin-hash";
import { AuthStorage } from "~/lib/auth/storage";

export type StaffRole = "cashier" | "manager" | "owner";

export interface AuthUser {
  id: string;
  name: string;
  role: StaffRole;
}

export async function verifyPin(
  staffId: string,
  pin: string
): Promise<AuthUser> {
  const rows = await db
    .select({
      id: TABLE.staff.id,
      isActive: TABLE.staff.isActive,
      name: TABLE.staff.name,
      pin: TABLE.staff.pin,
      role: TABLE.staff.role,
    })
    .from(TABLE.staff)
    .where(eq(TABLE.staff.id, staffId));

  const row = rows[0];
  if (!row) {
    throw new Error("Staff not found");
  }
  if (!row.isActive) {
    throw new Error("Staff is deactivated");
  }

  if (!row.pin) {
    throw new Error("PIN not set");
  }

  const valid = await verifyPinHash(row.pin, pin);
  if (!valid) {
    throw new Error("Invalid PIN");
  }

  return {
    id: row.id,
    name: row.name,
    role: row.role as AuthUser["role"],
  };
}

export async function changePin(
  staffId: string,
  newPin: string
): Promise<void> {
  const sessionToken = await AuthStorage.getToken();
  if (!sessionToken) {
    throw new Error("Not authenticated");
  }

  const result = await eden.api.v1.staff["update-pin"].post({
    id: staffId,
    pin: newPin,
  });

  if (result.error) {
    throw new Error("Failed to change PIN");
  }
}
