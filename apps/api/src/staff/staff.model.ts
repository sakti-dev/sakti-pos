import { t } from "elysia";
import type { Static } from "typebox";

export const Staff = t.Object({
  id: t.String(),
  merchantId: t.String(),
  outletId: t.Nullable(t.String()),
  name: t.String(),
  role: t.String(),
  isActive: t.Boolean(),
  /** False while the staff member has no PIN yet (belum aktif on devices). */
  hasPin: t.Boolean(),
  hasOutstandingInvite: t.Boolean(),
  createdAt: t.String(),
  updatedAt: t.String(),
});

export const StaffCurrentRequest = t.Object({
  merchantId: t.String(),
});

export const StaffCurrentResponse = t.Object({
  claimed: t.Boolean(),
  hasStaff: t.Boolean(),
  reason: t.String(),
  staff: t.Optional(Staff),
});

export const StaffCreateRequest = t.Object({
  merchantId: t.String(),
  name: t.String({ minLength: 1, maxLength: 100 }),
  // Team members are created PIN-less (they set their own at join or tablet
  // activation). Only onboarding sends a pin — the owner's own, final.
  pin: t.Optional(t.String({ minLength: 6, maxLength: 6 })),
  role: t.Optional(t.String()),
  outletId: t.Optional(t.String()),
});

export const StaffCreateResponse = t.Object({
  staff: Staff,
});

export const StaffUpdateRequest = t.Object({
  id: t.String(),
  name: t.Optional(t.String({ minLength: 1, maxLength: 100 })),
  role: t.Optional(t.String()),
});

export const StaffUpdateResponse = t.Object({
  staff: Staff,
});

export const StaffInviteRequest = t.Object({
  staffId: t.String(),
});

export const StaffInviteResponse = t.Object({
  code: t.String(),
  expiresAt: t.String(),
  staff: Staff,
});

export const StaffListRequest = t.Object({
  merchantId: t.String(),
});

export const StaffListResponse = t.Object({
  staff: t.Array(Staff),
});

export const StaffUpdatePinRequest = t.Object({
  id: t.String(),
  pin: t.String({ minLength: 6, maxLength: 6 }),
});

export const StaffUpdatePinResponse = t.Object({
  staff: Staff,
});

export const StaffDeleteRequest = t.Object({
  id: t.String(),
});

export const StaffElevateRequest = t.Object({
  merchantId: t.String(),
  pin: t.String({ minLength: 6, maxLength: 6 }),
});

export const StaffElevateResponse = t.Object({
  sessionToken: t.String(),
});

export const DeleteResponse = t.Object({
  success: t.Boolean(),
});

export type Staff = Static<typeof Staff>;
export type StaffCurrentRequest = Static<typeof StaffCurrentRequest>;
export type StaffCurrentResponse = Static<typeof StaffCurrentResponse>;
export type StaffCreateRequest = Static<typeof StaffCreateRequest>;
export type StaffCreateResponse = Static<typeof StaffCreateResponse>;
export type StaffUpdateRequest = Static<typeof StaffUpdateRequest>;
export type StaffUpdateResponse = Static<typeof StaffUpdateResponse>;
export type StaffInviteRequest = Static<typeof StaffInviteRequest>;
export type StaffInviteResponse = Static<typeof StaffInviteResponse>;
export type StaffListRequest = Static<typeof StaffListRequest>;
export type StaffListResponse = Static<typeof StaffListResponse>;
export type StaffUpdatePinRequest = Static<typeof StaffUpdatePinRequest>;
export type StaffUpdatePinResponse = Static<typeof StaffUpdatePinResponse>;
export type StaffDeleteRequest = Static<typeof StaffDeleteRequest>;
export type StaffElevateRequest = Static<typeof StaffElevateRequest>;
export type StaffElevateResponse = Static<typeof StaffElevateResponse>;
export type DeleteResponse = Static<typeof DeleteResponse>;
