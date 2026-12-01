import { t } from "elysia";
import type { Static } from "typebox";

export const StartupRequest = t.Object({
  outletId: t.String(),
});

export const StartupResponse = t.Object({
  ok: t.Boolean(),
  applied: t.Array(t.String()),
  /** Optional forced-update gate (fleet deployment): when set, apps older
   *  than this semver must show the update screen before syncing. */
  minAppVersion: t.Optional(t.String()),
  /** ISO date the old version's support ends — drives urgency display. */
  deadline: t.Optional(t.String()),
});

export type StartupRequest = Static<typeof StartupRequest>;
export type StartupResponse = Static<typeof StartupResponse>;
