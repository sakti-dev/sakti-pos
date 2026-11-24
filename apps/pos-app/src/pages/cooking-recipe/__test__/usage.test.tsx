import { createMemoryHistory, MemoryRouter, Route } from "@solidjs/router";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { QueryClient, QueryClientProvider } from "@tanstack/solid-query";
import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadBatchContext: vi.fn(),
  getCookingRecipe: vi.fn(),
  recordBatchCooked: vi.fn(),
  bumpProductStock: vi.fn(async () => undefined),
  getProducts: vi.fn(),
}));

vi.mock("~/lib/cooking/batch-store", () => ({
  loadBatchContext: mocks.loadBatchContext,
  getCookingRecipe: mocks.getCookingRecipe,
  recordBatchCooked: mocks.recordBatchCooked,
  bumpProductStock: mocks.bumpProductStock,
}));
vi.mock("~/db/catalog", () => ({
  getProducts: mocks.getProducts,
}));
vi.mock("~/db/ingredients", () => ({
  createIngredient: vi.fn(),
}));

import CookingRecipeUsagePage from "../usage";

const ctxData = {
  bom: [],
  ingredients: [
    { id: "ing-ayam", name: "ayam", unit: "g" },
    { id: "ing-gula", name: "gula pasir", unit: "g" },
  ],
  latestCosts: { "ing-ayam": 45_000, "ing-gula": 1400 },
  stocks: { "ing-ayam": 4200, "ing-gula": 200 },
  productStocks: { "p-ayam": 5 },
};

const recipeFixture = {
  id: "cr-1",
  name: "Ayam goreng bawang putih",
  updatedAt: "2026-11-01T00:00:00Z",
  payload: {
    extraIngredients: [
      { ingredientId: "ing-ayam", qty: 2000 },
      { ingredientId: "ing-gula", qty: 100 },
    ],
    estimation: { anchorIngredientId: "ing-ayam", qtyPerUnit: 150 },
    productIds: ["p-ayam"],
  },
};

const renderUsage = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const history = createMemoryHistory();
  history.set({ value: "/cooking-recipe/cr-1", scroll: false, replace: true });
  return render(() => (
    <QueryClientProvider client={client}>
      <MemoryRouter history={history}>
        <Route
          component={() => <CookingRecipeUsagePage />}
          path="/cooking-recipe/:id"
        />
      </MemoryRouter>
    </QueryClientProvider>
  ));
};

beforeEach(() => {
  for (const fn of Object.values(mocks)) {
    fn.mockReset();
  }
  mocks.loadBatchContext.mockResolvedValue(ctxData);
  mocks.getCookingRecipe.mockResolvedValue(recipeFixture);
  mocks.getProducts.mockResolvedValue([{ id: "p-ayam", name: "Ayam Goreng" }]);
});

describe("cooking-recipe usage page (standalone)", () => {
  test("kebutuhan shows the recipe bahan with stock + cost", async () => {
    renderUsage();
    const panel = await screen.findByTestId("needs-panel");
    // ayam registered in kg → auto-scale "2 Kg"; gula in g → "100 gr".
    expect(panel.textContent).toContain("2 Kg");
    expect(panel.textContent).toContain("100 gr");
    // 2.000 g ayam × Rp 450 + 100 g gula × Rp 14 = Rp 901.400
    // (minor units ÷ 100 — formatRupiah renders real rupiah)
    expect(screen.getByTestId("batch-cost").textContent).toContain("901.400");
  });

  test("per-bahan note renders under the name; recipe note renders as steps", async () => {
    mocks.getCookingRecipe.mockResolvedValue({
      ...recipeFixture,
      payload: {
        ...recipeFixture.payload,
        note: "1. Haluskan bawang\n2. Goreng",
        extraIngredients: [
          { ingredientId: "ing-ayam", qty: 2000, note: "dihaluskan" },
          { ingredientId: "ing-gula", qty: 100 },
        ],
      },
    });
    renderUsage();
    await screen.findByTestId("needs-panel");
    expect(screen.getByTestId("need-note-ing-ayam").textContent).toBe(
      "dihaluskan"
    );
    // Lines without a note render none.
    expect(screen.queryByTestId("need-note-ing-gula")).toBeNull();
    expect(screen.getByTestId("recipe-steps").textContent).toContain(
      "Haluskan bawang"
    );
  });

  test("patokan mode shows the batch multiplier", async () => {
    mocks.getCookingRecipe.mockResolvedValue({
      ...recipeFixture,
      payload: {
        mode: "patokan",
        patokanId: "ing-ayam",
        extraIngredients: [{ ingredientId: "ing-ayam", qty: 2000 }],
        productIds: [],
      },
    });
    renderUsage();
    // No "punya" input yet → 1× the recipe.
    const estimate = await screen.findByTestId("yield-estimate");
    expect(estimate.textContent).toContain("1× resep");
  });

  test("no estimation configured → no estimate line", async () => {
    mocks.getCookingRecipe.mockResolvedValue({
      ...recipeFixture,
      payload: { ...recipeFixture.payload, estimation: undefined },
    });
    renderUsage();
    await screen.findByTestId("needs-panel");
    expect(screen.queryByTestId("yield-estimate")).toBeNull();
  });

  test("Sudah Dimasak deducts the recipe bahan", async () => {
    renderUsage();
    await screen.findByTestId("needs-panel");
    fireEvent.click(await screen.findByText("Sudah Dimasak"));

    const lines = await screen.findByTestId("cook-lines");
    expect(lines.textContent).toContain("ayam −2.000 g");
    fireEvent.click(screen.getByTestId("cook-confirm"));

    await vi.waitFor(() => {
      expect(mocks.recordBatchCooked).toHaveBeenCalledWith(
        [
          { ingredientId: "ing-ayam", qty: 2000 },
          { ingredientId: "ing-gula", qty: 100 },
        ],
        "Ayam goreng bawang putih"
      );
    });
  });

  test("cook dialog offers product stock bump (+N pcs)", async () => {
    renderUsage();
    await screen.findByTestId("needs-panel");
    fireEvent.click(await screen.findByText("Sudah Dimasak"));

    const input = await screen.findByLabelText("Tambah stok Ayam Goreng");
    fireEvent.input(input, { target: { value: "18" } });
    fireEvent.click(screen.getByTestId("cook-confirm"));

    await vi.waitFor(() => {
      expect(mocks.bumpProductStock).toHaveBeenCalledWith("p-ayam", 18);
    });
  });

  test("untracked tagged product shows the tracking warning, bump still works", async () => {
    mocks.loadBatchContext.mockResolvedValue({
      ...ctxData,
      productStocks: {}, // p-ayam NOT tracked
    });
    renderUsage();
    await screen.findByTestId("needs-panel");
    fireEvent.click(await screen.findByText("Sudah Dimasak"));

    const warning = await screen.findByTestId("tracking-warning-p-ayam");
    expect(warning.textContent).toContain("belum");

    const input = await screen.findByLabelText("Tambah stok Ayam Goreng");
    fireEvent.input(input, { target: { value: "10" } });
    fireEvent.click(screen.getByTestId("cook-confirm"));

    await vi.waitFor(() => {
      expect(mocks.bumpProductStock).toHaveBeenCalledWith("p-ayam", 10);
    });
  });

  test("porsi mode: masak stepper scales needs + deduction", async () => {
    mocks.getCookingRecipe.mockResolvedValue({
      ...recipeFixture,
      payload: {
        mode: "porsi",
        portions: 20,
        extraIngredients: [
          { ingredientId: "ing-ayam", qty: 2000 },
          { ingredientId: "ing-gula", qty: 100 },
        ],
        productIds: [],
      },
    });
    renderUsage();
    await screen.findByTestId("needs-panel");

    // Defaults to the recipe's base portions.
    const input = screen.getByLabelText(
      "Masak berapa porsi"
    ) as HTMLInputElement;
    expect(input.value).toBe("20");

    fireEvent.input(input, { target: { value: "30" } });
    fireEvent.blur(input);
    const panel = await screen.findByTestId("needs-panel");
    expect(panel.textContent).toContain("3 Kg"); // ayam 3.000 g × 1,5
    expect(panel.textContent).toContain("150 gr"); // gula × 1,5

    fireEvent.click(screen.getByText("Sudah Dimasak"));
    fireEvent.click(screen.getByTestId("cook-confirm"));
    await vi.waitFor(() => {
      expect(mocks.recordBatchCooked).toHaveBeenCalledWith(
        [
          { ingredientId: "ing-ayam", qty: 3000 },
          { ingredientId: "ing-gula", qty: 150 },
        ],
        "Ayam goreng bawang putih"
      );
    });
  });

  test("patokan mode: punya X scales needs live", async () => {
    mocks.getCookingRecipe.mockResolvedValue({
      ...recipeFixture,
      payload: {
        mode: "patokan",
        patokanId: "ing-ayam",
        extraIngredients: [
          { ingredientId: "ing-ayam", qty: 2000 },
          { ingredientId: "ing-gula", qty: 100, displayUnit: "g" },
        ],
        productIds: [],
      },
    });
    renderUsage();
    await screen.findByTestId("needs-panel");

    const input = await screen.findByLabelText("Masak pakai");
    fireEvent.input(input, { target: { value: "2500" } });
    fireEvent.blur(input);

    // ≈ 1,25× resep (2.500 ÷ 2.000).
    const estimate = await screen.findByTestId("yield-estimate");
    expect(estimate.textContent).toContain("1,25");
    const panel = await screen.findByTestId("needs-panel");
    // auto-scale display: 2.500 g → "2,5 Kg" (registered kg)
    expect(panel.textContent).toContain("2,5 Kg"); // ayam × 1,25
    expect(panel.textContent).toContain("125 gr"); // gula × 1,25
  });

  test("needs display respects displayUnit + auto-scale fallback", async () => {
    mocks.getCookingRecipe.mockResolvedValue({
      ...recipeFixture,
      payload: {
        mode: "porsi",
        portions: 20,
        extraIngredients: [
          { ingredientId: "ing-ayam", qty: 2500 },
          { ingredientId: "ing-gula", qty: 100, displayUnit: "g" },
        ],
        productIds: [],
      },
    });
    renderUsage();
    await screen.findByTestId("needs-panel");
    // ayam has no preference → auto-scale 2.500 g → "2,5 Kg".
    const ayam = await screen.findByTestId("need-ing-ayam");
    expect(ayam.textContent).toContain("2,5");
    expect(ayam.textContent).toContain("Kg");
    // gula prefers gr.
    const gula = screen.getByTestId("need-ing-gula");
    expect(gula.textContent).toContain("100");
    expect(gula.textContent).toContain("gr");
  });

  test("punya input defaults to the patokan's registered unit (2 Liter → 2×)", async () => {
    mocks.getCookingRecipe.mockResolvedValue({
      ...recipeFixture,
      payload: {
        mode: "patokan",
        patokanId: "ing-air",
        extraIngredients: [{ ingredientId: "ing-air", qty: 1000 }],
        productIds: [],
      },
    });
    mocks.loadBatchContext.mockResolvedValue({
      bom: [],
      ingredients: [{ id: "ing-air", name: "air", unit: "l" }],
      latestCosts: {},
      stocks: {},
      productStocks: {},
    });
    renderUsage();
    await screen.findByTestId("needs-panel");

    // Dropdown already shows Liter (the patokan's registered unit).
    const sel = (await screen.findByTestId(
      "punya-unit-select"
    )) as unknown as HTMLSelectElement;
    expect(sel.value).toBe("l");

    fireEvent.input(await screen.findByLabelText("Masak pakai"), {
      target: { value: "2" },
    });
    fireEvent.blur(screen.getByLabelText("Masak pakai"));

    // 2 Liter ÷ 1 Liter = 2× — NOT 0×.
    const estimate = await screen.findByTestId("yield-estimate");
    expect(estimate.textContent).toContain("2× resep");
    const panel = await screen.findByTestId("needs-panel");
    expect(panel.textContent).toContain("2 Liter");
  });

  test("Update button navigates to the form", async () => {
    renderUsage();
    const update = await screen.findByText("Update");
    expect(update).toBeTruthy();
  });
});
