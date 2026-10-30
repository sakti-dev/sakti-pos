import { t } from "elysia";
import type { Static } from "typebox";

export const Register = t.Object({
  id: t.String(),
  outletId: t.String(),
  name: t.String(),
  shortId: t.String(),
  isActive: t.Boolean(),
  createdAt: t.String(),
  updatedAt: t.String(),
});

export const RegisterCreateRequest = t.Object({
  outletId: t.String(),
  name: t.String({ minLength: 1, maxLength: 100 }),
});

export const RegisterCreateResponse = t.Object({
  register: Register,
});

export const RegisterListRequest = t.Object({
  outletId: t.String(),
});

export const RegisterListResponse = t.Object({
  registers: t.Array(Register),
});

export const RegisterDeleteRequest = t.Object({
  id: t.String(),
});

export const DeleteResponse = t.Object({
  success: t.Boolean(),
});

export type Register = Static<typeof Register>;
export type RegisterCreateRequest = Static<typeof RegisterCreateRequest>;
export type RegisterCreateResponse = Static<typeof RegisterCreateResponse>;
export type RegisterListRequest = Static<typeof RegisterListRequest>;
export type RegisterListResponse = Static<typeof RegisterListResponse>;
export type RegisterDeleteRequest = Static<typeof RegisterDeleteRequest>;
export type DeleteResponse = Static<typeof DeleteResponse>;
