/**
 * Live-smoke seed: mint a device token bound to an existing owner staff
 * row so the smoke can pass the authorize handshake. Prints the token.
 * Uses raw SQL — the AI app has no dependency on the API's schema pkg.
 */
import { createClient } from "@libsql/client";

const client = createClient({ url: "http://127.0.0.1:8080" });

const owner = await client.execute({
  sql: `SELECT id, merchant_id, outlet_id FROM staff
        WHERE is_active = 1 AND role = 'owner' LIMIT 1`,
});
if (owner.rows.length === 0) {
  console.error("NO_OWNER_STAFF");
  process.exit(1);
}
const row = owner.rows[0] as { id: string; merchant_id: string; outlet_id: string | null };

const token = `sakti_dev_smoke_${crypto.randomUUID().replaceAll("-", "")}`;
const digest = await crypto.subtle.digest(
  "SHA-256",
  new TextEncoder().encode(token)
);
const tokenHash = Array.from(new Uint8Array(digest))
  .map((b: number) => b.toString(16).padStart(2, "0"))
  .join("");

const now = new Date().toISOString();
await client.execute({
  sql: `INSERT OR IGNORE INTO devices (id, merchant_id, outlet_id, staff_id, token_hash, created_at)
        VALUES (?, ?, ?, ?, ?, ?)`,
  args: [`dev-smoke-${String(row.id).slice(0, 8)}`, row.merchant_id, row.outlet_id, row.id, tokenHash, now],
});

console.log("SMOKE_TOKEN=" + token);
console.log("MERCHANT=" + row.merchant_id);
console.log("OUTLET=" + (row.outlet_id ?? "null"));
process.exit(0);
