import { createMemoryHistory, MemoryRouter, Route } from "@solidjs/router";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { QueryClient, QueryClientProvider } from "@tanstack/solid-query";
import { beforeEach, describe, expect, test, vi } from "vitest";

// Batch-store is the data boundary; compute-batch stays REAL so the
// aggregation math runs end-to-end against the fixtures.
const mocks = vi.hoisted(() => ({
  createIngredient: vi.fn(),
  loadBatchContext: vi.fn(),
  getCookingRecipe: vi.fn(),
  saveCookingRecipe: vi.fn(),
  getProducts: vi.fn(),
}));

vi.mock("~/lib/cooking/batch-store", () => ({
  loadBatchContext: mocks.loadBatchContext,
  getCookingRecipe: mocks.getCookingRecipe,
  saveCookingRecipe: mocks.saveCookingRecipe,
}));
vi.mock("~/db/catalog", () => ({
  getProducts: mocks.getProducts,
}));
vi.mock("~/db/ingredients", () => ({
  createIngredient: mocks.createIngredient,
}));

import CookingRecipeFormPage from "../form";

const ayam = { id: "ing-ayam", name: "ayam", unit: "g" };
const gula = { id: "ing-gula", name: "gula pasir", unit: "g" };

const ctxData = {
  bom: [],
  ingredients: [ayam, gula],
  latestCosts: { "ing-ayam": 45_000, "ing-gula": 1400 },
  stocks: { "ing-ayam": 4200, "ing-gula": 200 },
  productStocks: {},
};

const TAG_PREFIX = /^tag-p-/;

const renderForm = (initialPath = "/cooking-recipe/form?mode=create") => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const history = createMemoryHistory();
  history.set({ value: initialPath, scroll: false, replace: true });
  return render(() => (
    <QueryClientProvider client={client}>
      <MemoryRouter history={history}>
        <Route
          component={() => <CookingRecipeFormPage />}
          path="/cooking-recipe/form"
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
  mocks.getProducts.mockResolvedValue([
    { id: "p-ayam", name: "Ayam Goreng" },
    { id: "p-manual", name: "Es Teh" },
  ]);
});

describe("cooking-recipe form (standalone recipe)", () => {
  test("penakaran: porsi mode default, base-portions input visible", async () => {
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");
    await screen.findByTestId("recipe-name");
    // The bahan list is the primary content and always available.
    expect(screen.getByTestId("add-ingredient")).toBeTruthy();
    // Penakaran defaults to porsi with a base-portions input.
    expect(screen.getByTestId("mode-porsi").getAttribute("aria-pressed")).toBe(
      "true"
    );
    expect(screen.getByTestId("base-portions")).toBeTruthy();
  });

  test("patokan mode without a marked bahan blocks Simpan", async () => {
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");
    await screen.findByTestId("recipe-name");
    await addAyamBahan();

    // Switch to patokan without starring anything → save is blocked and
    // the hint explains what's missing.
    fireEvent.click(screen.getByTestId("mode-patokan"));
    const save = screen.getByText("Simpan");
    expect(save.closest("button")?.hasAttribute("disabled")).toBe(true);
    // Validation message renders in danger color below the mode selector.
    const hint = screen.getByTestId("estimation-hint");
    expect(hint.className).toContain("text-danger");

    // Marking the patokan unlocks saving.
    fireEvent.click(await screen.findByTestId("anchor-toggle-ing-ayam"));
    expect(save.closest("button")?.hasAttribute("disabled")).toBe(false);
  });

  test("penakaran: porsi mode saves payload mode porsi + portions", async () => {
    mocks.saveCookingRecipe.mockResolvedValue("cr-5");
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");
    await screen.findByTestId("recipe-name");
    await addAyamBahan();

    fireEvent.input(await screen.findByTestId("base-portions"), {
      target: { value: "20" },
    });

    fireEvent.click(screen.getByText("Simpan"));
    fireEvent.click(screen.getByTestId("save-confirm"));
    await vi.waitFor(() => {
      expect(mocks.saveCookingRecipe).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({
            mode: "porsi",
            portions: 20,
          }),
        })
      );
    });
  });

  test("row display unit persists into the payload (displayUnit)", async () => {
    mocks.saveCookingRecipe.mockResolvedValue("cr-6");
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");
    await screen.findByTestId("recipe-name");
    await addAyamBahan();

    // User prefers reading this line in kg.
    fireEvent.change(await screen.findByTestId("unit-select-ing-ayam"), {
      target: { value: "kg" },
    });

    fireEvent.click(screen.getByText("Simpan"));
    fireEvent.click(screen.getByTestId("save-confirm"));
    await vi.waitFor(() => {
      expect(mocks.saveCookingRecipe).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({
            extraIngredients: [
              {
                ingredientId: "ing-ayam",
                qty: 2000,
                displayUnit: "kg",
              },
            ],
          }),
        })
      );
    });
  });

  test("picker query parses into the name; productId pre-adds a TAG", async () => {
    renderForm(
      "/cooking-recipe/form?mode=create&name=Ayam%20Goreng&productId=p-ayam"
    );
    await vi.waitFor(() => {
      const field = screen.getByTestId("recipe-name") as HTMLInputElement;
      expect(field.value).toBe("Ayam Goreng");
    });
    // The product appears as a removable tag chip, not a portioned row.
    expect(screen.getByTestId("tag-p-ayam").textContent).toContain(
      "Ayam Goreng"
    );
    expect(screen.queryByTestId("batch-product")).toBeNull();
  });

  test("save standalone (no estimation, no tags) stores just the bahan list", async () => {
    mocks.saveCookingRecipe.mockResolvedValue("cr-1");
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");
    await vi.waitFor(() => {
      const field = screen.getByTestId("recipe-name") as HTMLInputElement;
      expect(field.value).toBe("Brining ayam");
    });

    fireEvent.click(screen.getByText("Simpan"));
    fireEvent.click(screen.getByTestId("save-confirm"));

    await vi.waitFor(() => {
      expect(mocks.saveCookingRecipe).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Brining ayam",
          payload: {
            mode: "porsi",
            portions: 1,
            extraIngredients: [],
            productIds: [],
          },
        })
      );
    });
  });

  /** Adds ayam 2000 g to the bahan list via the add-ingredient sheet. */
  const addAyamBahan = async () => {
    fireEvent.click(await screen.findByTestId("add-ingredient"));
    fireEvent.click(await screen.findByTestId("ingredient-ing-ayam"));
    const input = await screen.findByLabelText("Jumlah");
    fireEvent.input(input, { target: { value: "2000" } });
    fireEvent.blur(input);
    fireEvent.click(screen.getByText("+ Tambah"));
    await vi.waitFor(() => {
      expect(screen.getByTestId("bahan-row-ing-ayam")).toBeTruthy();
    });
  };

  test("bahan rows render as a grid: name | anchor star | qty input | unit | remove", async () => {
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");
    await screen.findByTestId("recipe-name");
    await addAyamBahan();

    const row = await screen.findByTestId("bahan-row-ing-ayam");
    expect(row.textContent).toContain("ayam");
    // Anchor star is hidden in porsi mode.
    expect(screen.queryByTestId("anchor-toggle-ing-ayam")).toBeNull();
    // Qty is an editable inline input with the unit displayed next to it.
    const qty = screen.getByLabelText("Jumlah ayam") as HTMLInputElement;
    expect(qty.value).toBe("2.000"); // id-ID display format
    expect(row.textContent).toContain("g");
    expect(screen.getByTestId("remove-adhoc-ing-ayam")).toBeTruthy();
    // Default penakaran = porsi → base-portions input, no patokan editor.
    expect(screen.getByTestId("base-portions")).toBeTruthy();
    expect(screen.queryByTestId("estimation-hint")).toBeNull();
  });

  test("marking a bahan as patokan sets patokanId + mode", async () => {
    mocks.saveCookingRecipe.mockResolvedValue("cr-2");
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");
    await screen.findByTestId("recipe-name");
    await addAyamBahan();

    // Switch to patokan first — the star appears on the rows.
    fireEvent.click(screen.getByTestId("mode-patokan"));
    fireEvent.click(await screen.findByTestId("anchor-toggle-ing-ayam"));
    expect(
      screen.getByTestId("anchor-toggle-ing-ayam").getAttribute("aria-pressed")
    ).toBe("true");
    expect(screen.queryByTestId("estimation-hint")).toBeNull();
    expect(screen.getByTestId("patokan-selected").textContent).toContain(
      "ayam"
    );

    fireEvent.click(screen.getByText("Simpan"));
    fireEvent.click(screen.getByTestId("save-confirm"));

    await vi.waitFor(() => {
      expect(mocks.saveCookingRecipe).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({
            mode: "patokan",
            patokanId: "ing-ayam",
          }),
        })
      );
    });
  });

  test("bahan row unit dropdown converts the displayed qty", async () => {
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");
    await screen.findByTestId("recipe-name");
    await addAyamBahan();

    // Default view: the ingredient's own unit (g) → 2.000.
    expect(
      (screen.getByLabelText("Jumlah ayam") as HTMLInputElement).value
    ).toBe("2.000");
    // Switch to kg → 2.
    fireEvent.change(await screen.findByTestId("unit-select-ing-ayam"), {
      target: { value: "kg" },
    });
    expect(
      (screen.getByLabelText("Jumlah ayam") as HTMLInputElement).value
    ).toBe("2");
    // Edit in kg: 2 → 2.5 stays 2.5 kg on screen and 2.500 g in the payload.
    const qty = screen.getByLabelText("Jumlah ayam");
    fireEvent.input(qty, { target: { value: "2.5" } }); // "." = decimal in this field
    fireEvent.blur(qty);
    expect(
      (screen.getByLabelText("Jumlah ayam") as HTMLInputElement).value
    ).toBe("2,5");

    fireEvent.click(screen.getByText("Simpan"));
    fireEvent.click(screen.getByTestId("save-confirm"));
    await vi.waitFor(() => {
      expect(mocks.saveCookingRecipe).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({
            extraIngredients: [
              { ingredientId: "ing-ayam", qty: 2500, displayUnit: "kg" },
            ],
          }),
        })
      );
    });
  });

  test("marking another bahan switches the anchor (only one marked)", async () => {
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");
    await screen.findByTestId("recipe-name");
    await addAyamBahan();
    // Add gula 300 g.
    fireEvent.click(screen.getByTestId("add-ingredient"));
    fireEvent.click(await screen.findByTestId("ingredient-ing-gula"));
    fireEvent.input(await screen.findByLabelText("Jumlah"), {
      target: { value: "300" },
    });
    fireEvent.blur(screen.getByLabelText("Jumlah"));
    fireEvent.click(screen.getByText("+ Tambah"));
    await vi.waitFor(() => {
      expect(screen.getByTestId("bahan-row-ing-gula")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("mode-patokan"));
    fireEvent.click(screen.getByTestId("anchor-toggle-ing-ayam"));
    fireEvent.click(screen.getByTestId("anchor-toggle-ing-gula"));

    expect(
      screen.getByTestId("anchor-toggle-ing-gula").getAttribute("aria-pressed")
    ).toBe("true");
    expect(
      screen.getByTestId("anchor-toggle-ing-ayam").getAttribute("aria-pressed")
    ).toBe("false");
  });

  test("editing qty inline updates the payload", async () => {
    mocks.saveCookingRecipe.mockResolvedValue("cr-1");
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");
    await screen.findByTestId("recipe-name");
    await addAyamBahan();

    const qty = screen.getByLabelText("Jumlah ayam");
    fireEvent.input(qty, { target: { value: "2500" } });
    fireEvent.blur(qty);

    fireEvent.click(screen.getByText("Simpan"));
    fireEvent.click(screen.getByTestId("save-confirm"));

    await vi.waitFor(() => {
      expect(mocks.saveCookingRecipe).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({
            extraIngredients: [
              { ingredientId: "ing-ayam", qty: 2500, displayUnit: "g" },
            ],
          }),
        })
      );
    });
  });

  test("per-bahan note + global note persist to the payload", async () => {
    mocks.saveCookingRecipe.mockResolvedValue("cr-1");
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");
    await screen.findByTestId("recipe-name");
    await addAyamBahan();

    fireEvent.input(screen.getByTestId("note-ing-ayam"), {
      target: { value: "dihaluskan" },
    });
    fireEvent.input(screen.getByTestId("recipe-note"), {
      target: { value: "1. Haluskan bawang\n2. Tumis" },
    });

    fireEvent.click(screen.getByText("Simpan"));
    fireEvent.click(screen.getByTestId("save-confirm"));

    await vi.waitFor(() => {
      expect(mocks.saveCookingRecipe).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({
            note: "1. Haluskan bawang\n2. Tumis",
            extraIngredients: [
              {
                ingredientId: "ing-ayam",
                qty: 2000,
                displayUnit: "g",
                note: "dihaluskan",
              },
            ],
          }),
        })
      );
    });
  });

  test("editing qty keeps the row DOM node (keyboard-drop regression)", async () => {
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");
    await screen.findByTestId("recipe-name");
    await addAyamBahan();

    const rowBefore = screen.getByTestId("bahan-row-ing-ayam");
    const qty = screen.getByLabelText("Jumlah ayam");
    fireEvent.input(qty, { target: { value: "2100" } });
    fireEvent.blur(qty);

    // Same DOM node → the focused input was never re-created, so the mobile
    // keyboard stays open while typing.
    expect(screen.getByTestId("bahan-row-ing-ayam")).toBe(rowBefore);
  });

  test("removing the anchor bahan clears the estimation", async () => {
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");
    await screen.findByTestId("recipe-name");
    await addAyamBahan();

    fireEvent.click(screen.getByTestId("mode-patokan"));
    fireEvent.click(screen.getByTestId("anchor-toggle-ing-ayam"));
    expect(
      screen.getByTestId("anchor-toggle-ing-ayam").getAttribute("aria-pressed")
    ).toBe("true");

    // Remove the patokan bahan → patokan cleared, hint returns, row gone.
    fireEvent.click(screen.getByTestId("remove-adhoc-ing-ayam"));
    await vi.waitFor(() => {
      expect(screen.getByTestId("estimation-hint")).toBeTruthy();
    });
    expect(screen.queryByTestId("bahan-row-ing-ayam")).toBeNull();
  });

  test("add-bahan dialog: unit dropdown converts qty to base", async () => {
    mocks.saveCookingRecipe.mockResolvedValue("cr-4");
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");
    await screen.findByTestId("recipe-name");

    fireEvent.click(await screen.findByTestId("add-ingredient"));
    fireEvent.click(await screen.findByTestId("ingredient-ing-ayam"));
    // Dropdown defaults to the ingredient's own unit (g).
    const sel = await screen.findByTestId("qty-unit-select");
    expect((sel as unknown as HTMLSelectElement).value).toBe("g");
    // Switch to kg, enter 0.5 → stored as 500 g.
    fireEvent.change(sel, { target: { value: "kg" } });
    const input = await screen.findByLabelText("Jumlah");
    fireEvent.input(input, { target: { value: "0.5" } });
    fireEvent.blur(input);
    fireEvent.click(screen.getByText("+ Tambah"));

    fireEvent.click(screen.getByText("Simpan"));
    fireEvent.click(screen.getByTestId("save-confirm"));
    await vi.waitFor(() => {
      expect(mocks.saveCookingRecipe).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({
            extraIngredients: [
              { ingredientId: "ing-ayam", qty: 500, displayUnit: "kg" },
            ],
          }),
        })
      );
    });
  });

  test("add-bahan sheet hides ingredients already in the recipe", async () => {
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");
    await screen.findByTestId("recipe-name");
    await addAyamBahan();

    // Re-open the sheet: ayam is already in the recipe → not offered.
    fireEvent.click(screen.getByTestId("add-ingredient"));
    const search = document.querySelector(
      'input[placeholder="Cari bahan…"]'
    ) as HTMLInputElement;
    fireEvent.input(search, { target: { value: "ayam" } });
    expect(screen.queryByTestId("ingredient-ing-ayam")).toBeNull();
    // Unrelated ingredient stays selectable.
    fireEvent.input(search, { target: { value: "gula" } });
    expect(await screen.findByTestId("ingredient-ing-gula")).toBeTruthy();
  });

  test("ingredient list is deduped after quick-create lands in ctx", async () => {
    // Quick-create returns an id that ALREADY exists in the ctx ingredients
    // (simulating the post-refetch overlap) — the sheet must show it once.
    mocks.createIngredient.mockResolvedValue("ing-ayam");
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");

    fireEvent.click(await screen.findByTestId("add-ingredient"));
    const search = document.querySelector(
      'input[placeholder="Cari bahan…"]'
    ) as HTMLInputElement;
    fireEvent.input(search, { target: { value: "ayam" } });
    fireEvent.click(await screen.findByTestId("create-ingredient"));
    fireEvent.click(await screen.findByTestId("unit-chip-g"));
    fireEvent.click(screen.getByTestId("create-confirm"));
    // Quantity step.
    fireEvent.input(await screen.findByLabelText("Jumlah"), {
      target: { value: "2000" },
    });
    fireEvent.blur(screen.getByLabelText("Jumlah"));
    fireEvent.click(screen.getByText("+ Tambah"));
    await vi.waitFor(() => {
      expect(screen.getByTestId("bahan-row-ing-ayam")).toBeTruthy();
    });

    // Re-open the sheet: ayam appears exactly once.
    fireEvent.click(screen.getByTestId("add-ingredient"));
    fireEvent.input(
      document.querySelector('input[placeholder="Cari bahan…"]')!,
      { target: { value: "ayam" } }
    );
    // Already in the recipe → hidden from the picker entirely (this also
    // covers the quick-create/ctx overlap dedupe).
    expect(screen.queryByTestId("ingredient-ing-ayam")).toBeNull();
  });

  test("add-bahan qty dropdown becomes the line's displayUnit", async () => {
    // Gula pasir is registered in kg, but the user reads it in grams.
    mocks.createIngredient.mockResolvedValue("ing-gula-kg");
    mocks.getProducts.mockResolvedValue([]);
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");

    fireEvent.click(await screen.findByTestId("add-ingredient"));
    const search = document.querySelector(
      'input[placeholder="Cari bahan…"]'
    ) as HTMLInputElement;
    fireEvent.input(search, { target: { value: "gula pasir" } });
    fireEvent.click(await screen.findByTestId("create-ingredient"));
    fireEvent.click(await screen.findByTestId("unit-chip-kg"));
    fireEvent.click(screen.getByTestId("create-confirm"));
    // Qty step: switch to gr, 35 g.
    const sel = (await screen.findByTestId(
      "qty-unit-select"
    )) as unknown as HTMLSelectElement;
    expect(sel.value).toBe("kg");
    fireEvent.change(sel, { target: { value: "g" } });
    fireEvent.input(await screen.findByLabelText("Jumlah"), {
      target: { value: "35" },
    });
    fireEvent.blur(screen.getByLabelText("Jumlah"));
    fireEvent.click(screen.getByText("+ Tambah"));

    // The row reads in grams — NOT the registered kg.
    const row = await screen.findByTestId("bahan-row-ing-gula-kg");
    expect(
      (screen.getByLabelText("Jumlah gula pasir") as HTMLInputElement).value
    ).toBe("35");
    expect(row.textContent).toContain("gr");

    // And the preference persists into the payload.
    fireEvent.click(screen.getByText("Simpan"));
    fireEvent.click(screen.getByTestId("save-confirm"));
    await vi.waitFor(() => {
      expect(mocks.saveCookingRecipe).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({
            extraIngredients: [
              {
                ingredientId: "ing-gula-kg",
                qty: 35,
                displayUnit: "g",
              },
            ],
          }),
        })
      );
    });
  });

  test("product tags add via picker and land in payload.productIds", async () => {
    mocks.saveCookingRecipe.mockResolvedValue("cr-3");
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");
    await screen.findByTestId("recipe-name");

    fireEvent.click(screen.getByTestId("add-product"));
    fireEvent.click(await screen.findByTestId("product-p-ayam"));
    fireEvent.click(screen.getByTestId("add-product"));
    fireEvent.click(await screen.findByTestId("product-p-manual"));
    expect(screen.getAllByTestId(TAG_PREFIX).length).toBe(2);

    fireEvent.click(screen.getByText("Simpan"));
    fireEvent.click(screen.getByTestId("save-confirm"));

    await vi.waitFor(() => {
      expect(mocks.saveCookingRecipe).toHaveBeenCalledWith(
        expect.objectContaining({
          payload: expect.objectContaining({
            productIds: expect.arrayContaining(["p-ayam", "p-manual"]),
          }),
        })
      );
    });
  });

  test("update loads bahan + estimation + tags", async () => {
    mocks.getCookingRecipe.mockResolvedValue({
      id: "cr-1",
      name: "Ayam goreng bawang putih",
      updatedAt: "2026-11-01T00:00:00Z",
      payload: {
        extraIngredients: [
          { ingredientId: "ing-ayam", qty: 2000 },
          { ingredientId: "ing-gula", qty: 100 },
        ],
        patokanId: "ing-ayam",
        productIds: ["p-ayam"],
        mode: "patokan",
      },
    });
    renderForm("/cooking-recipe/form?mode=update&id=cr-1");

    await vi.waitFor(() => {
      const field = screen.getByTestId("recipe-name") as HTMLInputElement;
      expect(field.value).toBe("Ayam goreng bawang putih");
    });
    expect(screen.getByTestId("bahan-row-ing-ayam").textContent).toContain(
      "ayam"
    );
    expect(
      (screen.getByLabelText("Jumlah ayam") as HTMLInputElement).value
    ).toBe("2.000");
    expect(screen.getByTestId("tag-p-ayam")).toBeTruthy();
    expect(screen.getByTestId("patokan-selected").textContent).toContain(
      "ayam"
    );
  });

  test("update migrates a legacy recipe into the standalone shape", async () => {
    mocks.getCookingRecipe.mockResolvedValue({
      id: "cr-9",
      name: "Legacy resep",
      updatedAt: "2026-11-01T00:00:00Z",
      // Post-parse shape — legacy → standalone migration happens in
      // parseCookingPayload (covered by batch-store.test).
      payload: {
        extraIngredients: [{ ingredientId: "ing-gula", qty: 300 }],
        productIds: ["p-ayam"],
        patokanId: "ing-ayam",
        mode: "patokan",
      },
    });
    renderForm("/cooking-recipe/form?mode=update&id=cr-9");

    await vi.waitFor(() => {
      expect(screen.getByTestId("tag-p-ayam")).toBeTruthy();
    });
    expect(screen.getByTestId("bahan-row-ing-gula")).toBeTruthy();
    // Legacy estimation anchor migrated to the patokan.
    expect(screen.getByTestId("patokan-selected").textContent).toContain(
      "ayam"
    );
  });

  test("quick-create ingredient attaches a bahan line", async () => {
    mocks.createIngredient.mockResolvedValue("ing-baru");
    renderForm("/cooking-recipe/form?mode=create&name=Brining%20ayam");

    fireEvent.click(await screen.findByTestId("add-ingredient"));
    const search = document.querySelector(
      'input[placeholder="Cari bahan…"]'
    ) as HTMLInputElement;
    fireEvent.input(search, { target: { value: "gula merah" } });
    fireEvent.click(await screen.findByTestId("create-ingredient"));
    // Unit is a preset chip (codes), not free text.
    fireEvent.click(await screen.findByTestId("unit-chip-g"));
    fireEvent.click(screen.getByTestId("create-confirm"));

    const input = await screen.findByLabelText("Jumlah");
    fireEvent.input(input, { target: { value: "100" } });
    fireEvent.blur(input);
    fireEvent.click(screen.getByText("+ Tambah"));

    await vi.waitFor(() => {
      expect(mocks.createIngredient).toHaveBeenCalledWith(
        expect.objectContaining({ name: "gula merah", unit: "g" })
      );
    });
  });
});
