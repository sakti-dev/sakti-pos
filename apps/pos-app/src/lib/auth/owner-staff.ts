import { createStaff, getCurrentCloudStaff } from "~/lib/auth/cloud";

export interface EnsureOwnerStaffInput {
  merchantId: string;
  outletId?: string;
  ownerName: string;
  pin: string;
}

export interface EnsureOwnerStaffResult {
  /** True when this call ran `staff/create`; false when the row already existed. */
  created: boolean;
  staffId: string | null;
}

/**
 * Idempotent onboarding step: ensures the owner staff row exists exactly
 * once. A retry after a failed sync must NOT re-run `staff/create` — the
 * duplicate owner rows that piled up server-side during onboarding retries
 * came from re-running this step on every submit. Pre-check via
 * `staff/current` first; only create when the cloud user has no staff row
 * in the merchant yet.
 */
export async function ensureOwnerStaff(
  input: EnsureOwnerStaffInput
): Promise<EnsureOwnerStaffResult> {
  const existing = await getCurrentCloudStaff(input.merchantId);
  if (existing.staff) {
    return { created: false, staffId: existing.staff.id };
  }

  await createStaff({
    merchantId: input.merchantId,
    outletId: input.outletId,
    name: input.ownerName,
    pin: input.pin,
    role: "owner",
  });

  const created = await getCurrentCloudStaff(input.merchantId);
  if (!created.staff) {
    throw new Error("Gagal menghubungkan akun cloud dengan staff");
  }
  return { created: true, staffId: created.staff.id };
}
