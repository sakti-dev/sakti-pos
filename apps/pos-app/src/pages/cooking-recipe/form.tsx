import { useNavigate, useSearchParams } from "@solidjs/router";
import { createEffect, createSignal, For, onMount, Show } from "solid-js";
import { SubPageShell } from "~/components/layout/sub-page-shell/sub-page-shell";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { TextField, TextFieldInput } from "~/components/ui/text-field";
import { getProducts } from "~/db/catalog";
import { createIngredient } from "~/db/ingredients";
import { useDrizzleQuery } from "~/lib/api/use-drizzle-query";
import {
  type CookingRecipePayload,
  getCookingRecipe,
  loadBatchContext,
  saveCookingRecipe,
} from "~/lib/cooking/batch-store";
import type { AdhocLine } from "~/lib/cooking/compute-batch";
import type { UnitCode } from "~/lib/units";
import { createLogger } from "~/lib/utils";
import {
  AddIngredientSheet,
  BahanRow,
  ModeToggle,
  ProductPickerSheet,
  ProductTagChips,
} from "./sections";

const cookingLogger = createLogger({ domain: "COOKING", module: "form" });

/**
 * Form create/update resep masak — the recipe is STANDALONE: a bahan
 * list for one cooking session, an optional yield estimation (patokan +
 * takaran) and optional product tags. No mode, no BOM coupling, no
 * portioned menu. Output (kebutuhan, biaya, masak) lives on the usage page.
 */
export default function CookingRecipeFormPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const formMode = () => (searchParams.mode === "update" ? "update" : "create");
  const editingId = () =>
    formMode() === "update"
      ? (searchParams.id as string | undefined)
      : undefined;

  const [recipeName, setRecipeName] = createSignal("");
  /** Batch bahan list (total for one cooking session, BASE units). */
  const [adhocLines, setAdhocLines] = createSignal<AdhocLine[]>([]);
  /** Per-row display unit (parent-owned — For re-creates rows). */
  const [viewUnits, setViewUnits] = createSignal<Record<string, UnitCode>>({});
  /** The starred bahan (patokan) — undefined = none marked. */
  const [patokanId, setPatokanId] = createSignal<string>();
  /** How the usage page scales the batch (form decision, usage control). */
  const [mode, setMode] = createSignal<"porsi" | "patokan">("porsi");
  /** Base servings of the stored bahan list (mode porsi). */
  const [portions, setPortions] = createSignal(1);
  /** Linked catalog products (tags; optional). */
  const [tagIds, setTagIds] = createSignal<string[]>([]);

  const [sheetOpen, setSheetOpen] = createSignal(false);
  const [pickerOpen, setPickerOpen] = createSignal(false);
  const [saveOpen, setSaveOpen] = createSignal(false);
  const [busy, setBusy] = createSignal(false);

  const ctxQuery = useDrizzleQuery(["drizzle", "cooking", "ctx"], () =>
    loadBatchContext([])
  );
  const productsQuery = useDrizzleQuery(
    ["drizzle", "cooking", "product-picker"],
    () => getProducts()
  );

  const ctx = () => ctxQuery.data();

  // The list page's picker names the batch: ?name=<dish>&productId=<catalog id?>
  // parses into the Nama resep field + a linked product tag (create only).
  let queryApplied = false;
  createEffect(() => {
    if (queryApplied || formMode() === "update") {
      return;
    }
    if (!productsQuery.data()) {
      return;
    }
    queryApplied = true;
    const name = (searchParams.name as string | undefined)?.trim() ?? "";
    const productId = searchParams.productId as string | undefined;
    if (name) {
      setRecipeName(name);
      if (productId && !tagIds().includes(productId)) {
        setTagIds([...tagIds(), productId]);
      }
    }
  });

  onMount(() => {
    if (formMode() === "update" && editingId()) {
      loadRecipe(editingId()!).catch(() => {});
    }
  });

  /** Quick-created ingredients, optimistic until the next ctx refetch. */
  const [createdIngredients, setCreatedIngredients] = createSignal<
    { id: string; name: string; unit: string }[]
  >([]);
  /** ctx ingredients + quick-created overlay, DEDUPED by id — after the
      ctx refetch lands, a quick-created ingredient exists in both lists. */
  const allIngredients = () => {
    const seen = new Set<string>();
    const out: { id: string; name: string; unit: string }[] = [];
    for (const ingredient of [
      ...(ctx()?.ingredients ?? []),
      ...createdIngredients(),
    ]) {
      if (seen.has(ingredient.id)) {
        continue;
      }
      seen.add(ingredient.id);
      out.push(ingredient);
    }
    return out;
  };

  const ingredientName = (id: string): string =>
    allIngredients().find((i) => i.id === id)?.name ?? id;
  const ingredientUnit = (id: string): string =>
    allIngredients().find((i) => i.id === id)?.unit ?? "";

  const tagName = (productId: string): string =>
    (productsQuery.data() ?? []).find((p) => p.id === productId)?.name ??
    productId;

  const addTag = (productId: string) => {
    if (!tagIds().includes(productId)) {
      setTagIds([...tagIds(), productId]);
    }
  };

  const buildPayload = (): CookingRecipePayload => ({
    mode: mode(),
    portions: portions(),
    extraIngredients: adhocLines().map((l) => ({
      ingredientId: l.ingredientId,
      qty: l.qty,
      ...(l.displayUnit ? { displayUnit: l.displayUnit } : {}),
    })),
    ...(mode() === "patokan" && patokanId() ? { patokanId: patokanId() } : {}),
    productIds: tagIds(),
  });

  const loadRecipe = async (id: string) => {
    const recipe = await getCookingRecipe(id);
    if (!recipe) {
      return;
    }
    // Catalog may not be loaded yet when deep-linking — fetch fresh.
    if (!productsQuery.data()) {
      await getProducts();
    }
    setRecipeName(recipe.name);
    setAdhocLines([...recipe.payload.extraIngredients]);
    setPatokanId(recipe.payload.patokanId);
    setMode(recipe.payload.mode ?? "porsi");
    setPortions(recipe.payload.portions ?? 1);
    setTagIds([...(recipe.payload.productIds ?? [])]);
  };

  const onSave = async () => {
    setBusy(true);
    try {
      const id = await saveCookingRecipe({
        id: editingId(),
        name: recipeName(),
        payload: buildPayload(),
      });
      setSaveOpen(false);
      cookingLogger.info("recipe_saved_from_form", { id });
      // Land on the usage page: masak / potong stok.
      navigate(`/cooking-recipe/${id}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SubPageShell
      backHref="/cooking-recipe"
      title={formMode() === "update" ? "Update Resep" : "Buat Resep"}
    >
      <div class="flex min-h-dvh flex-col gap-4 p-4">
        <section>
          <h2 class="mb-2 font-semibold text-muted-foreground text-sm">
            Nama resep
          </h2>
          <TextField onChange={(v) => setRecipeName(v)} value={recipeName()}>
            <TextFieldInput
              data-testid="recipe-name"
              placeholder="Misal: Ayam goreng bawang putih"
            />
          </TextField>

          <div class="mt-4">
            <h2 class="mb-2 font-semibold text-muted-foreground text-sm">
              Bahan (untuk 1x masak)
            </h2>
            <ul class="flex flex-col gap-1" data-testid="adhoc-lines">
              <For each={adhocLines()}>
                {(line) => (
                  <BahanRow
                    ingredientId={line.ingredientId}
                    ingredientName={ingredientName}
                    ingredientUnit={ingredientUnit}
                    isAnchor={patokanId() === line.ingredientId}
                    onRemove={() => {
                      const removedId = line.ingredientId;
                      setAdhocLines(
                        adhocLines().filter((l) => l.ingredientId !== removedId)
                      );
                      // The patokan must be one of the recipe's own bahan —
                      // removing it invalidates the patokan.
                      if (patokanId() === removedId) {
                        setPatokanId();
                      }
                    }}
                    onSetBaseQty={(qty: number) => {
                      setAdhocLines(
                        adhocLines().map((l) =>
                          l.ingredientId === line.ingredientId
                            ? { ...l, qty }
                            : l
                        )
                      );
                    }}
                    onToggleAnchor={() => {
                      if (patokanId() === line.ingredientId) {
                        setPatokanId();
                      } else {
                        setPatokanId(line.ingredientId);
                        // A patokan only matters in patokan penakaran.
                        setMode("patokan");
                      }
                    }}
                    onViewUnit={(code) => {
                      setViewUnits({
                        ...viewUnits(),
                        [line.ingredientId]: code,
                      });
                      // Persist the reading preference on the line itself.
                      setAdhocLines(
                        adhocLines().map((l) =>
                          l.ingredientId === line.ingredientId
                            ? { ...l, displayUnit: code }
                            : l
                        )
                      );
                    }}
                    qty={line.qty}
                    showAnchorToggle={mode() === "patokan"}
                    viewUnit={
                      viewUnits()[line.ingredientId] ?? line.displayUnit
                    }
                  />
                )}
              </For>
              <li>
                <button
                  class="text-muted-foreground text-xs underline"
                  data-testid="add-ingredient"
                  onClick={() => setSheetOpen(true)}
                  type="button"
                >
                  + tambah bahan
                </button>
              </li>
            </ul>
          </div>

          <div class="mt-4">
            <h2 class="mb-2 font-semibold text-muted-foreground text-sm">
              Penakaran (buat halaman masak)
            </h2>
            <ModeToggle mode={mode()} onChange={setMode} />
            <div class="mt-3">
              <Show
                fallback={
                  <div class="flex items-center gap-2">
                    <span class="text-muted-foreground text-xs">
                      Resep ini untuk
                    </span>
                    <input
                      aria-label="Porsi per batch"
                      class="h-9 w-24 rounded-md border border-border bg-transparent px-2 tabular-nums"
                      data-testid="base-portions"
                      min="1"
                      onInput={(e) =>
                        setPortions(
                          Math.max(1, Number(e.currentTarget.value) || 1)
                        )
                      }
                      type="number"
                      value={portions()}
                    />
                    <span class="text-muted-foreground text-xs">porsi</span>
                  </div>
                }
                when={mode() === "patokan"}
              >
                <div class="flex flex-col gap-2">
                  <Show
                    fallback={
                      <p
                        class="font-medium text-danger text-xs"
                        data-testid="estimation-hint"
                      >
                        Pilih bahan patokan dulu — tandai dengan ikon bintang ★
                        di baris bahan, tanpa ini resep tidak bisa disimpan.
                      </p>
                    }
                    when={patokanId()}
                  >
                    <p
                      class="text-muted-foreground text-xs"
                      data-testid="patokan-selected"
                    >
                      Patokan:{" "}
                      <span class="font-semibold text-foreground">
                        {ingredientName(patokanId() ?? "")}
                      </span>{" "}
                      — resep pakai{" "}
                      {Number(
                        (
                          adhocLines().find(
                            (l) => l.ingredientId === patokanId()
                          )?.qty ?? 0
                        ).toLocaleString("id-ID")
                      )}{" "}
                      {ingredientUnit(patokanId() ?? "")} per batch. Pas masak,
                      cukup isi punya berapa.
                    </p>
                  </Show>
                </div>
              </Show>
            </div>
          </div>

          <div class="mt-4">
            <h2 class="mb-2 font-semibold text-muted-foreground text-sm">
              Produk terkait (opsional)
            </h2>
            <ProductTagChips
              onRemove={(productId) =>
                setTagIds(tagIds().filter((id) => id !== productId))
              }
              tags={tagIds().map((id) => ({ id, name: tagName(id) }))}
            />
            <button
              class="mt-2 w-full rounded-md border border-border border-dashed px-3 py-2 text-left text-primary text-xs"
              data-testid="add-product"
              onClick={() => setPickerOpen(true)}
              type="button"
            >
              ＋ Pilih produk
            </button>
          </div>
        </section>

        <div class="sticky bottom-0 -mx-4 -mb-4 flex items-center gap-3 border-border border-t bg-background px-4 pt-3 pb-5">
          <p class="flex-1 text-muted-foreground text-xs">
            Kebutuhan bahan &amp; biaya tampil di halaman penggunaan resep.
          </p>
          <Button
            disabled={
              busy() ||
              // Patokan mode requires a starred bahan — otherwise the
              // usage page has nothing to scale against.
              (mode() === "patokan" && !patokanId()) ||
              (adhocLines().length === 0 &&
                tagIds().length === 0 &&
                recipeName().trim().length === 0)
            }
            look="outline"
            onClick={() => setSaveOpen(true)}
          >
            Simpan
          </Button>
        </div>
      </div>

      <ProductPickerSheet
        onPick={(productId) => addTag(productId)}
        open={pickerOpen()}
        products={(productsQuery.data() ?? []).map((p) => ({
          id: p.id,
          name: p.name,
        }))}
        setOpen={setPickerOpen}
      />

      <AddIngredientSheet
        excludeIds={adhocLines().map((l) => l.ingredientId)}
        ingredients={allIngredients()}
        onAddIngredient={(line) => {
          setAdhocLines([
            ...adhocLines().filter((l) => l.ingredientId !== line.ingredientId),
            line,
          ]);
        }}
        onCreateIngredient={async (input) => {
          const id = await createIngredient({
            ...input,
            sku: null,
            category: null,
            trackStock: false,
          });
          setCreatedIngredients([
            ...createdIngredients(),
            { id, name: input.name, unit: input.unit },
          ]);
          ctxQuery.refetch();
          return id;
        }}
        open={sheetOpen()}
        setOpen={setSheetOpen}
        stocks={ctx()?.stocks ?? {}}
      />

      <Dialog
        onOpenChange={(open) => {
          if (!open) {
            setSaveOpen(false);
          }
        }}
        open={saveOpen()}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Simpan resep masak?</DialogTitle>
            <DialogDescription>
              "{recipeName() || "Tanpa nama"}" akan tersimpan di daftar resep
              masak.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              look="outline"
              onClick={() => {
                setSaveOpen(false);
              }}
            >
              Batal
            </Button>
            <Button
              data-testid="save-confirm"
              disabled={busy()}
              onClick={() => {
                onSave();
              }}
            >
              Ya, simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SubPageShell>
  );
}
