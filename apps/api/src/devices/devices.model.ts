import { t } from "elysia";
import type { Static } from "typebox";

export const DeviceRegisterRequest = t.Object({
  outletId: t.String(),
  registerId: t.String(),
});

export const DeviceRegisterResponse = t.Object({
  deviceToken: t.String(),
  outlet: t.Object({
    id: t.String(),
    merchantId: t.String(),
    name: t.String(),
    timezone: t.String(),
  }),
  register: t.Object({
    id: t.String(),
    outletId: t.String(),
    name: t.String(),
    shortId: t.String(),
  }),
});

export const DeviceJoinRequest = t.Object({
  code: t.String(),
});

export const DeviceJoinResponse = t.Object({
  deviceToken: t.String(),
  merchantId: t.String(),
  merchantName: t.String(),
  staffId: t.String(),
  staffName: t.String(),
  staffRole: t.String(),
  outletId: t.Nullable(t.String()),
  /** False while the staff member has no PIN yet — the join page asks them to set one. */
  hasPin: t.Boolean(),
});

export const DeviceUpdateOwnPinRequest = t.Object({
  newPin: t.String({ minLength: 6, maxLength: 6 }),
});

export const DeviceContextRequest = t.Object({
  // Switcher target: validated against the device's merchant. Omitted →
  // resolve from the staff row's outlet, else the merchant's first outlet.
  outletId: t.Optional(t.String()),
});

export const DeviceContextResponse = t.Object({
  outlet: t.Object({
    id: t.String(),
    merchantId: t.String(),
    name: t.String(),
    timezone: t.String(),
  }),
  register: t.Object({
    id: t.String(),
    outletId: t.String(),
    name: t.String(),
    shortId: t.String(),
  }),
});

export const DeviceRevokeRequest = t.Object({
  deviceId: t.String(),
});

export const DeviceListRequest = t.Object({
  merchantId: t.String(),
});

export const DeviceListItem = t.Object({
  id: t.String(),
  outletId: t.Nullable(t.String()),
  registerId: t.Nullable(t.String()),
  staffId: t.Nullable(t.String()),
  createdAt: t.String(),
  lastSeenAt: t.Nullable(t.String()),
  revokedAt: t.Nullable(t.String()),
});

export const DeviceListResponse = t.Object({
  devices: t.Array(DeviceListItem),
});

export type DeviceRegisterRequest = Static<typeof DeviceRegisterRequest>;
export type DeviceRegisterResponse = Static<typeof DeviceRegisterResponse>;
export type DeviceJoinRequest = Static<typeof DeviceJoinRequest>;
export type DeviceJoinResponse = Static<typeof DeviceJoinResponse>;
export type DeviceRevokeRequest = Static<typeof DeviceRevokeRequest>;
export type DeviceUpdateOwnPinRequest = Static<
  typeof DeviceUpdateOwnPinRequest
>;
export type DeviceContextRequest = Static<typeof DeviceContextRequest>;
export type DeviceContextResponse = Static<typeof DeviceContextResponse>;
export type DeviceListRequest = Static<typeof DeviceListRequest>;
export type DeviceListItem = Static<typeof DeviceListItem>;
export type DeviceListResponse = Static<typeof DeviceListResponse>;
