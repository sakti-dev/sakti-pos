import { beforeEach, describe, expect, test, vi } from "vitest";
import { defaultAiTransport } from "../sse";

/**
 * Token priority contract for the AI worker transport: the authorize
 * endpoint is DEVICE-first (path 1: sakti_dev_… token → bound staff role),
 * with cloud sessions as fallback (path 2). A stale cloud session must
 * NEVER shadow a valid device token — that was a real on-device 401.
 */
const mocks = vi.hoisted(() => ({
  deviceToken: vi.fn(),
  authToken: vi.fn(),
}));

vi.mock("~/lib/auth/device", () => ({
  DeviceStorage: { getToken: mocks.deviceToken },
}));
vi.mock("~/lib/auth/storage", () => ({
  AuthStorage: { getToken: mocks.authToken },
}));
// sse.ts fetches through tauri-plugin-http (Rust-proxied, webview fetch
// dies on Android) — mock the plugin module, not globalThis. Lazy closure:
// the factory runs at import time, before `fetchImpl` is initialized.
vi.mock("@tauri-apps/plugin-http", () => ({
  fetch: (...args: [string, RequestInit | undefined]) => fetchImpl(...args),
}));

const fetchImpl = vi.fn(
  async (_url: string, _init?: RequestInit) =>
    new Response(null, { status: 200 })
);

beforeEach(() => {
  // Explicit per-test defaults — mockReset/restoreAllMocks interacts
  // oddly with hoisted module mocks (values bled across tests).
  mocks.deviceToken.mockResolvedValue(undefined);
  mocks.authToken.mockResolvedValue(undefined);
  fetchImpl.mockClear();
});

const sentAuthHeader = (): string | null => {
  const init = fetchImpl.mock.calls[0]?.[1] as RequestInit | undefined;
  const headers = (init?.headers ?? {}) as Record<string, string>;
  return headers.Authorization ?? null;
};

describe("defaultAiTransport token priority", () => {
  test("sends the DEVICE token when present, even with a cloud session", async () => {
    mocks.authToken.mockResolvedValue("stale-cloud-session-jwt");
    mocks.deviceToken.mockResolvedValue("sakti_dev_device-token");
    await defaultAiTransport.postSse("/v1/chat", {});
    expect(sentAuthHeader()).toBe("Bearer sakti_dev_device-token");
  });

  test("falls back to the cloud session when no device token exists", async () => {
    mocks.deviceToken.mockResolvedValue(null);
    mocks.authToken.mockResolvedValue("cloud-session-jwt");
    await defaultAiTransport.postSse("/v1/chat", {});
    expect(sentAuthHeader()).toBe("Bearer cloud-session-jwt");
  });

  test("sends no Authorization header without any token", async () => {
    mocks.deviceToken.mockResolvedValue(null);
    mocks.authToken.mockResolvedValue(null);
    await defaultAiTransport.postSse("/v1/chat", {});
    expect(sentAuthHeader()).toBeNull();
  });
});
