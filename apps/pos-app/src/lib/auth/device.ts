import { invoke } from "@tauri-apps/api/core";
import { markDeviceToken } from "~/lib/auth/pairing";
import { AuthStorage } from "~/lib/auth/storage";
import { createLogger } from "~/lib/utils";

const deviceLogger = createLogger({
  domain: "AUTH",
  module: "device",
  scope: "storage",
});

let cachedDeviceToken: string | null = null;

export const DeviceStorage = {
  async saveToken(token: string): Promise<void> {
    cachedDeviceToken = token;
    // A device token makes this a registered device for the router gate,
    // exactly like a cloud session does — the tablet holds no cloud token
    // by design, but it is most definitely paired.
    markDeviceToken(true);
    try {
      await invoke("save_device_token", { token });
      deviceLogger.info("device_token_persisted", {});
    } catch (error: unknown) {
      deviceLogger.error("device_token_persist:failed", error);
    }
  },

  async getToken(): Promise<string | null> {
    if (cachedDeviceToken !== null) {
      return cachedDeviceToken;
    }
    try {
      const token = await invoke<string | null>("get_device_token");
      cachedDeviceToken = token ?? null;
      return cachedDeviceToken;
    } catch (error: unknown) {
      deviceLogger.error("device_token_load:failed", error);
      return null;
    }
  },

  async clearToken(): Promise<void> {
    cachedDeviceToken = null;
    markDeviceToken(false);
    try {
      await invoke("clear_device_token");
      deviceLogger.info("device_token_cleared", {});
    } catch (error: unknown) {
      deviceLogger.error("device_token_clear:failed", error);
    }
  },
};

export interface SyncCredential {
  kind: "device" | "session";
  token: string;
}

export interface JoinedStaff {
  merchantId: string;
  merchantName: string;
  /** True while the joined row still has no PIN — the join page reopens its PIN step. */
  needsPin?: boolean;
  staffId: string;
  staffName: string;
  staffRole: string;
}

const JOINED_STAFF_KEY = "sakti-pos:joined-staff";

export function setJoinedStaff(staff: JoinedStaff): void {
  localStorage.setItem(JOINED_STAFF_KEY, JSON.stringify(staff));
}

export function getJoinedStaff(): JoinedStaff | null {
  const raw = localStorage.getItem(JOINED_STAFF_KEY);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as JoinedStaff;
  } catch {
    localStorage.removeItem(JOINED_STAFF_KEY);
    return null;
  }
}

export function clearJoinedStaff(): void {
  localStorage.removeItem(JOINED_STAFF_KEY);
}

/**
 * The credential that authenticates sync: the device token when this device
 * is registered, otherwise the retained cloud session (grandfathered devices
 * registered before device tokens existed).
 */
export async function getSyncCredential(): Promise<SyncCredential | null> {
  const deviceToken = await DeviceStorage.getToken();
  if (deviceToken) {
    return { token: deviceToken, kind: "device" };
  }
  const sessionToken = await AuthStorage.getToken();
  if (sessionToken) {
    return { token: sessionToken, kind: "session" };
  }
  return null;
}
