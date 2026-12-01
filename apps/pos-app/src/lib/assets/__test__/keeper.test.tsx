import { render, waitFor } from "@solidjs/testing-library";
import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  currentUser: vi.fn<() => { id: string } | null>(() => null),
  getProducts: vi.fn<() => Promise<{ imageAssetId?: string | null }[]>>(
    async () => []
  ),
  resolveAssetUrl: vi.fn<(id: string) => Promise<string | undefined>>(
    async (id) => `blob:mock-${id}`
  ),
}));

vi.mock("~/lib/auth/session", () => ({
  currentUser: mocks.currentUser,
}));
vi.mock("~/db/catalog", () => ({
  getProducts: mocks.getProducts,
}));
vi.mock("../resolve", () => ({
  resolveAssetUrl: mocks.resolveAssetUrl,
}));

import { AssetKeeperLayer } from "../keeper";

describe("AssetKeeperLayer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("renders nothing while logged out", () => {
    mocks.currentUser.mockReturnValue(null);
    const { container } = render(() => <AssetKeeperLayer />);
    expect(container.querySelector("div")).toBeNull();
    expect(mocks.getProducts).not.toHaveBeenCalled();
  });

  test("mounts hidden images for product assets once logged in", async () => {
    mocks.currentUser.mockReturnValue({ id: "staff-1" });
    mocks.getProducts.mockResolvedValue([
      { imageAssetId: "asset-a" },
      { imageAssetId: "asset-b" },
      { imageAssetId: null },
    ]);
    const { container } = render(() => <AssetKeeperLayer />);

    await waitFor(() => {
      expect(container.querySelectorAll("img")).toHaveLength(2);
    });
    const srcs = [...container.querySelectorAll("img")].map((img) =>
      img.getAttribute("src")
    );
    expect(srcs).toEqual(["blob:mock-asset-a", "blob:mock-asset-b"]);
    // Hidden but laid out (never display:none — hidden content is not decoded).
    const holder = container.querySelector("div");
    expect(holder?.getAttribute("aria-hidden")).toBe("true");
    expect(holder?.style.left).toBe("-9999px");
  });
});
