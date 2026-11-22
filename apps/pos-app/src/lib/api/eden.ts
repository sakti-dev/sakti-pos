import { treaty } from "@elysia/eden";
import type { App } from "@repo/api";
import { fetch as tauriFetch } from "@tauri-apps/plugin-http";
import { DeviceStorage } from "~/lib/auth/device";
import { AuthStorage } from "~/lib/auth/storage";

export const API_URL =
  import.meta.env.VITE_API_URL ?? "http://192.168.1.2:3001";

/**
 * Short-lived owner token for privileged pages (team management), held in
 * memory only and sent per-request. Deliberately never persisted to Keystore:
 * if the app dies mid-administration, the tablet is left holding nothing.
 */
let elevatedToken: string | null = null;

export function setElevatedToken(token: string | null): void {
  elevatedToken = token;
}

export function isElevated(): boolean {
  return elevatedToken !== null;
}

const authFetcher = (async (url: URL | RequestInfo, options?: RequestInit) => {
  // Credential order: in-memory elevation (team management), then the cloud
  // session, then the device token — so routes that accept device auth
  // (startup, sync) keep working on tablets that hold no cloud session.
  const token =
    elevatedToken ??
    (await AuthStorage.getToken()) ??
    (await DeviceStorage.getToken());
  const headers = new Headers(options?.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  // tauri-plugin-http fetch, NOT the webview's globalThis.fetch: the Android
  // webview fetch to external origins dies before reaching the server
  // (surfaced as `ApiError: {}`), while the plugin proxies through Rust —
  // no webview CORS/network restrictions, and capabilities already allow
  // https://** (same path the asset upload uses).
  return tauriFetch(url, { ...options, headers });
}) as typeof fetch;

export const eden = treaty<App>(API_URL, {
  fetcher: authFetcher,
});
