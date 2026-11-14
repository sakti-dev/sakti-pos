import {
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

/**
 * Voucher claims — one row per claimed voucher receipt QR.
 * Atomic claim = INSERT with this composite PK + ON CONFLICT DO NOTHING;
 * `rowsAffected === 0` means already claimed (see docs/plans design §5).
 *
 * Ported verbatim from apps/hotspot-api/src/db/schema.ts (umkm-hotspot MVP).
 */
export const claims = sqliteTable(
  "claims",
  {
    /** claim time, unix seconds */
    claimedAt: integer("claimed_at").notNull(),
    /** voucher exp, unix seconds */
    exp: integer("exp").notNull(),
    tid: text("tid").notNull(),
    tx: text("tx").notNull(),
  },
  (t) => [primaryKey({ columns: [t.tid, t.tx] })]
);
