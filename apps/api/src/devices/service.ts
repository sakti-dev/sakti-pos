import { devices } from "@sync-contract/api-schema";
import { eq } from "drizzle-orm";
import { db } from "../db";

const DEVICE_TOKEN_PREFIX = "sakti_dev_";
const DEVICE_TOKEN_BYTES = 32;
const BASE64_URL_SAFE = /\+/g;
const BASE64_URL_SLASH = /\//g;
const BASE64_PADDING = /=+$/;

export type DeviceRow = typeof devices.$inferSelect;

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replace(BASE64_URL_SAFE, "-")
    .replace(BASE64_URL_SLASH, "_")
    .replace(BASE64_PADDING, "");
}

export function isDeviceToken(token: string | null | undefined): boolean {
  return typeof token === "string" && token.startsWith(DEVICE_TOKEN_PREFIX);
}

export async function hashDeviceToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(token)
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function generateDeviceToken(): string {
  return (
    DEVICE_TOKEN_PREFIX +
    base64UrlEncode(crypto.getRandomValues(new Uint8Array(DEVICE_TOKEN_BYTES)))
  );
}

export async function mintDevice(input: {
  merchantId: string;
  outletId: string | null;
  registerId: string | null;
  staffId: string | null;
}): Promise<{ device: DeviceRow; token: string }> {
  const token = generateDeviceToken();
  const now = new Date().toISOString();
  const [device] = await db
    .insert(devices)
    .values({
      merchantId: input.merchantId,
      outletId: input.outletId,
      registerId: input.registerId,
      staffId: input.staffId,
      tokenHash: await hashDeviceToken(token),
      createdAt: now,
    })
    .returning();
  return { device, token };
}

export async function getDeviceByToken(
  token: string
): Promise<DeviceRow | null> {
  const [device] = await db
    .select()
    .from(devices)
    .where(eq(devices.tokenHash, await hashDeviceToken(token)))
    .limit(1);
  return device ?? null;
}

export async function getActiveDeviceByToken(
  token: string
): Promise<DeviceRow | null> {
  const device = await getDeviceByToken(token);
  if (!device || device.revokedAt) {
    return null;
  }
  return device;
}

export async function touchDevice(id: string): Promise<void> {
  await db
    .update(devices)
    .set({ lastSeenAt: new Date().toISOString() })
    .where(eq(devices.id, id));
}

/**
 * Device tokens always sync at merchant scope: every synced table is keyed
 * by merchant_id, so an outlet-scoped pull would match nothing. The
 * register binding stays on the device row for attribution only.
 */
export function resolveDeviceScope(device: DeviceRow): {
  scopeId: string;
  scopeType: "merchant" | "outlet";
} {
  return { scopeId: device.merchantId, scopeType: "merchant" };
}
