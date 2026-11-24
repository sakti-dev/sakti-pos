import { type Client, createClient } from "@libsql/client";
import {
  cashShifts,
  inventoryStocks,
  orderItems,
  orders,
  outlets,
  wallets,
  walletTransactions,
} from "@sync-contract/generated/2026-11-24/api-synced-schema";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";

export const aiSchema = {
  cashShifts,
  inventoryStocks,
  orderItems,
  orders,
  outlets,
  walletTransactions,
  wallets,
};

export type AiDb = LibSQLDatabase<typeof aiSchema>;

/**
 * Read-only drizzle client for the business Turso DB (design D6). In
 * production `BUSINESS_TURSO_AUTH_TOKEN` MUST be a read-only token; the
 * AI service never writes business data.
 */
export function createBusinessDb(url: string, authToken?: string): AiDb {
  const client: Client = createClient({ url, authToken });
  return drizzle(client, { schema: aiSchema });
}

/** Role/handshake context resolved by the API authorize handshake (D2). */
export interface ToolContext {
  /** FTS engine flavor of the business DB: "fts5" = local sqld (default),
   * "turso" = Turso Cloud native USING fts. Wrong value degrades to LIKE. */
  ftsMode?: "fts5" | "turso";
  merchantId: string;
  /** Outlet scope — present when the staff's device is outlet-bound. */
  outletId?: string;
  role: string;
}

export interface Period {
  from: string;
  to: string;
}
