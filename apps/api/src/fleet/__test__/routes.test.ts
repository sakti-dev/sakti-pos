import { beforeEach, describe, expect, test, vi } from "vitest";

const mockEnv: Record<string, string> = {
  BUSINESS_TURSO_DATABASE_URL: "http://127.0.0.1:8080",
  BUSINESS_TURSO_AUTH_TOKEN: "",
  GOOGLE_CLIENT_ID: "",
  GOOGLE_CLIENT_SECRET: "",
  API_URL: "http://localhost:3001",
  NODE_ENV: "development",
};

vi.mock("cloudflare:workers", () => ({
  env: mockEnv,
}));

const { fleetRoutes } = await import("../routes");

describe("fleet gate route", () => {
  beforeEach(() => {
    delete mockEnv.MIN_APP_VERSION;
    delete mockEnv.MIN_APP_VERSION_DEADLINE;
  });

  test("empty when no gate is configured", async () => {
    const response = await fleetRoutes
      .compile()
      .handle(new Request("http://localhost/api/v1/fleet/gate"));
    expect(response.status).toBe(200);
    const json = (await response.json()) as Record<string, unknown>;
    expect(json.minAppVersion).toBeUndefined();
    expect(json.deadline).toBeUndefined();
  });

  test("carries min version + deadline when configured", async () => {
    mockEnv.MIN_APP_VERSION = "1.5.0";
    mockEnv.MIN_APP_VERSION_DEADLINE = "2026-12-15";
    const response = await fleetRoutes
      .compile()
      .handle(new Request("http://localhost/api/v1/fleet/gate"));
    const json = (await response.json()) as Record<string, unknown>;
    expect(json.minAppVersion).toBe("1.5.0");
    expect(json.deadline).toBe("2026-12-15");
  });

  test("deadline alone does not imply a min version", async () => {
    mockEnv.MIN_APP_VERSION_DEADLINE = "2026-12-15";
    const response = await fleetRoutes
      .compile()
      .handle(new Request("http://localhost/api/v1/fleet/gate"));
    const json = (await response.json()) as Record<string, unknown>;
    expect(json.minAppVersion).toBeUndefined();
    expect(json.deadline).toBeUndefined();
  });
});
