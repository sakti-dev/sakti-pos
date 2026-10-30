import { createSyncBatchRequestsTable } from "baresync/schema";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { v7 as uuidv7 } from "uuid";
import { merchants, outlets, registers, staff } from "./api-synced-schema";

export const userMerchants = sqliteTable("user_merchants", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => uuidv7()),
  userId: text("user_id")
    .notNull()
    .references(() => users.id),
  merchantId: text("merchant_id")
    .notNull()
    .references(() => merchants.id),
  role: text("role", { enum: ["owner", "manager"] }).notNull(),
  joinedAt: text("joined_at").notNull(),
});

export const users = sqliteTable("users", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => uuidv7()),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  passwordHash: text("password_hash"),
  googleId: text("google_id"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const userSessions = sqliteTable("user_sessions", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => uuidv7()),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at").notNull(),
});

export const syncBatchRequests = createSyncBatchRequestsTable();

export const tempOAuthCodes = sqliteTable("temp_oauth_codes", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull(),
  payload: text("payload").notNull(),
  createdAt: integer("created_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
});

export const devices = sqliteTable(
  "devices",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    merchantId: text("merchant_id")
      .notNull()
      .references(() => merchants.id),
    /** Set for register-bound tablets; null for staff-bound personal devices. */
    outletId: text("outlet_id").references(() => outlets.id),
    /** Set for tablets; null for staff-bound personal devices. */
    registerId: text("register_id").references(() => registers.id),
    /** Set for personal devices joined via staff invite code; null for tablets. */
    staffId: text("staff_id").references(() => staff.id),
    tokenHash: text("token_hash").notNull().unique(),
    createdAt: text("created_at").notNull(),
    lastSeenAt: text("last_seen_at"),
    revokedAt: text("revoked_at"),
  },
  (table) => [
    index("devices_merchant_idx").on(table.merchantId),
    index("devices_staff_idx").on(table.staffId),
  ]
);

/* biome-ignore lint/performance/noBarrelFile: keep API synced schema exports centralized for generator imports */
export {
  assets,
  categories,
  merchants,
  orderItems,
  orders,
  outletProducts,
  outlets,
  paymentSettings,
  products,
  registers,
  staff,
} from "./api-synced-schema";
