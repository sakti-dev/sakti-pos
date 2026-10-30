import type { PinUser } from "./types";

interface ActiveStaffRow {
  hasPin: boolean;
  id: string;
  name: string;
  role: string;
}

/**
 * The PIN-pad roster: exactly the synced, active staff rows.
 *
 * Deliberately NOT seeded from the join context — a displayed account must
 * be one the local DB can actually authenticate (verifyPin reads these
 * rows). A fresh join's missing row is recovered by provisioning (baseline
 * pull), not by faking an entry the DB cannot back.
 */
export function buildRoster(activeStaff: readonly ActiveStaffRow[]): PinUser[] {
  return activeStaff.map(toPinUser);
}

export function toPinUser(staff: ActiveStaffRow): PinUser {
  return {
    hasPin: staff.hasPin,
    id: staff.id,
    initials: initialsFor(staff.name),
    name: staff.name,
    role: staff.role.charAt(0).toUpperCase() + staff.role.slice(1),
    venue: "", // outlet name not in staff row; could be fetched
  };
}

function initialsFor(name: string): string {
  const parts = name.split(" ");
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts.at(-1)![0]}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}
