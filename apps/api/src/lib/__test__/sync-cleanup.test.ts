import { describe, expect, test, vi } from "vitest";

const mockDelete = vi.fn();

vi.mock("../../db", () => ({
  db: {
    delete: (...args: unknown[]) => mockDelete(...args),
  },
}));

vi.mock("cloudflare:workers", () => ({
  env: {
    API_URL: "http://localhost:3001",
    GOOGLE_CLIENT_ID: "",
    GOOGLE_CLIENT_SECRET: "",
    NODE_ENV: "development",
    BUSINESS_TURSO_AUTH_TOKEN: "",
    BUSINESS_TURSO_DATABASE_URL: "http://127.0.0.1:8080",
  },
}));

describe("cleanupSyncHistory", () => {
  test("deletes soft-deleted rows older than the retention window", {
    timeout: 30_000,
  }, async () => {
    const where = vi.fn().mockResolvedValue({ rowsAffected: 3 });
    mockDelete.mockReturnValue({ where });

    const { cleanupSyncHistory } = await import("../sync-cleanup");
    const result = await cleanupSyncHistory({
      now: new Date("2026-05-09T12:00:00.000Z"),
      retentionDays: 30,
    });

    expect(result.deletedSoftRows.products).toBe(3);
    expect(mockDelete).toHaveBeenCalled();
  });

  test("does not hard-delete orders during sync cleanup", {
    timeout: 30_000,
  }, async () => {
    const where = vi.fn().mockResolvedValue({ rowsAffected: 0 });
    mockDelete.mockReturnValue({ where });

    const { cleanupSyncHistory } = await import("../sync-cleanup");
    const result = await cleanupSyncHistory({
      now: new Date("2026-05-09T12:00:00.000Z"),
      retentionDays: 30,
    });

    expect(Object.keys(result.deletedSoftRows)).not.toContain("orders");
    expect(Object.keys(result.deletedSoftRows)).not.toContain("order_items");
  });
});
