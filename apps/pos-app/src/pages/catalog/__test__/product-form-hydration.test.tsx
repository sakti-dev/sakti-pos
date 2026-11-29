import { fireEvent, render } from "@solidjs/testing-library";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Hydration regression: the Varian card must hydrate from the product's
 * own variants in edit mode, and typing in a draft row must NOT recreate
 * the row DOM (that blurs the input and closes the Android keyboard).
 */

const product = {
  id: "p-1",
  merchantId: "m-1",
  categoryId: "c-1",
  name: "Chocolatos",
  // Variant products keep 0 on the parent row — the real regression state.
  priceMinorUnits: 0,
  isActive: true,
  stockManaged: false,
  sortOrder: 0,
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  syncUpdatedAt: 1,
  imageAssetId: null,
};

vi.mock("~/db/catalog", () => ({
  getProduct: vi.fn().mockResolvedValue(product),
  getCategories: vi.fn().mockResolvedValue([
    { id: "c-1", merchantId: "m-1", name: "Minuman", sortOrder: 0, isActive: true, createdAt: "", updatedAt: "", syncUpdatedAt: 1, deletedAt: null },
  ]),
  createProduct: vi.fn(),
  updateProduct: vi.fn(),
}));

vi.mock("~/db/product-variants", () => ({
  getProductVariants: vi.fn().mockResolvedValue([
    { id: "v-1", productId: "p-1", merchantId: "m-1", name: "Coklat", priceMinorUnits: 500000, sku: "s1", sortOrder: 0, createdAt: "", updatedAt: "", syncUpdatedAt: 1, deletedAt: null },
    { id: "v-2", productId: "p-1", merchantId: "m-1", name: "Matcha", priceMinorUnits: 500000, sku: "s2", sortOrder: 1, createdAt: "", updatedAt: "", syncUpdatedAt: 1, deletedAt: null },
  ]),
  setProductVariants: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("~/db/inventory", () => ({
  getProductStock: vi.fn().mockResolvedValue({ tracked: false, onHandQty: 0, lowStockThreshold: 0 }),
  getTrackedVariantQty: vi.fn().mockResolvedValue(new Map()),
  seedProductStock: vi.fn().mockResolvedValue(undefined),
  setLowStockThreshold: vi.fn().mockResolvedValue(undefined),
  startTrackingWithOptions: vi.fn().mockResolvedValue(undefined),
  stopTracking: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("~/db/modifier-groups", () => ({
  getModifierGroups: vi.fn().mockResolvedValue([]),
  setProductModifierGroups: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("~/db/ingredients", () => ({
  getIngredients: vi.fn().mockResolvedValue([]),
}));

vi.mock("~/db/recipes", () => ({
  getProductIngredients: vi.fn().mockResolvedValue([]),
  setProductIngredients: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("~/lib/assets/product-image", () => ({
  pickProductImage: vi.fn(),
}));

vi.mock("~/lib/assets/resolve", () => ({
  resolveImageUrl: vi.fn().mockResolvedValue(null),
}));

vi.mock("~/lib/nav/history-stack", () => ({
  goBackTo: vi.fn(),
}));

import { createResource } from "solid-js";

vi.mock("~/lib/api/use-drizzle-query", () => ({
  useDrizzleQuery: (keyOrSource: unknown, buildQuery: () => Promise<unknown>) => {
    const [data, { refetch }] = createResource(
      typeof keyOrSource === "function"
        ? (keyOrSource as () => unknown)
        : undefined,
      buildQuery
    );
    return {
      data,
      loading: () => data.loading,
      fetching: () => data.loading,
      error: () => (data.error ? String(data.error) : null),
      refetch: () => void refetch(),
    };
  },
}));

const flush = async () => {
  for (let i = 0; i < 12; i++) {
    await new Promise((r) => setTimeout(r, 5));
  }
};

/** Poll until `probe` is true — fixed sleeps race with the resource
    chain under full-suite load (the goBackTo suite needed the same). */
const waitFor = async (probe: () => boolean, timeoutMs = 3000) => {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (probe()) {
      return;
    }
    await new Promise((r) => setTimeout(r, 25));
  }
};

vi.mock("@solidjs/router", () => ({
  useParams: () => ({ id: "p-1" }),
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: "/catalog/product/p-1" }),
  useSearchParams: () => [{}, vi.fn()],
  A: (props: { children: import("solid-js").JSX.Element; href: string }) => (
    <a href={props.href}>{props.children}</a>
  ),
}));

const renderEditForm = async () => {
  const { default: ProductFormPage } = await import("../product-form");
  const result = render(() => <ProductFormPage />);
  await flush();
  return result;
};

describe("ProductFormPage variant hydration", () => {
  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    // Fresh module instances per test: the db mocks' implementations live
    // in their factory, and clearAllMocks would strip the resolved values.
    vi.resetModules();
  });

  it(
    "hydrates: toggle on + one draft row per variant",
    async () => {
    const { container } = await renderEditForm();

    const { getProductVariants } = await import("~/db/product-variants");
    expect(getProductVariants).toHaveBeenCalledWith("p-1");

    await waitFor(() =>
      Boolean(
        container.querySelector<HTMLInputElement>(
          'input[placeholder="Nama varian"]'
        )
      )
    );

    // The Varian toggle reflects the hydrated state.
    const toggles = container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    const varianToggle = toggles[0];
    expect(varianToggle).toBeTruthy();
    expect(varianToggle.checked).toBe(true);

    // One text input per variant with the hydrated names.
    const nameInputs = Array.from(container.querySelectorAll<HTMLInputElement>('input[placeholder="Nama varian"]'));
    expect(nameInputs.map((i) => i.value)).toEqual(["Coklat", "Matcha"]);
    },
    15_000
  );

  it(
    "saves a variant product whose parent price is 0 (price field hidden)",
    async () => {
    // Variant products store 0 on the parent row and the price field is
    // hidden — validation must not demand it.
    const { container } = await renderEditForm();

    // The name field hydrates from the product — already valid; just save.
    await waitFor(() =>
      Array.from(container.querySelectorAll("button")).some((b) =>
        b.textContent?.includes("Simpan Perubahan")
      )
    );
    const saveBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.includes("Simpan Perubahan")
    );
    expect(saveBtn).toBeTruthy();
    saveBtn!.click();
    await flush();

    const catalog = await import("~/db/catalog");
    await waitFor(() => vi.mocked(catalog.updateProduct).mock.calls.length > 0);
    expect(catalog.updateProduct).toHaveBeenCalledWith(
      "p-1",
      expect.objectContaining({ price: 0 })
    );
    },
    15_000
  );

  it(
    "typing in a draft row keeps the input node (no remount, keyboard stays)",
    async () => {
    const { container } = await renderEditForm();

    const nameInput = container.querySelector<HTMLInputElement>('input[placeholder="Nama varian"]');
    expect(nameInput).toBeTruthy();
    nameInput!.focus();
    fireEvent.input(nameInput!, { target: { value: "Coklat Gula Aren" } });
    await flush();

    const after = container.querySelector<HTMLInputElement>('input[placeholder="Nama varian"]');
    expect(after).toBe(nameInput);
    expect(after!.value).toBe("Coklat Gula Aren");
    },
    15_000
  );
});
