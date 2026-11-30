/**
 * UUID v4 that works in insecure contexts — `crypto.randomUUID` is gated
 * to https/localhost, and dev devices load the app over http LAN where it
 * is simply `undefined`. Every client-side id generation goes through
 * here so a LAN device can never crash on id creation.
 */
export function newId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random()
    .toString(36)
    .slice(2)}`;
}
