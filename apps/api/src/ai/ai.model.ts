import { t } from "elysia";
import type { Static } from "typebox";

export const AiAuthorizeRequest = t.Object({});

/**
 * Tenancy + role resolution handed to the AI service. This is the ONLY
 * authority for scoping assistant work: the AI worker must never accept
 * merchant/outlet identity from the chat request body when this result
 * says otherwise. (Documented shape — the route itself returns it without
 * a response schema, matching the codebase's Elysia convention.)
 */
export const AiAuthorizeResponse = t.Object({
  merchantId: t.String(),
  /** Resolved working outlet — device binding, else the staff row's outlet. */
  outletId: t.Nullable(t.String()),
  role: t.String(),
  staffId: t.Nullable(t.String()),
});

export type AiAuthorizeResponse = Static<typeof AiAuthorizeResponse>;
