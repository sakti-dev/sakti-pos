import { useNavigate, useParams } from "@solidjs/router";
import { createMemo, createSignal, For, Show } from "solid-js";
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
import { Markdown } from "~/components/ui/markdown";
import { NumberField, NumberFieldInput } from "~/components/ui/number-field";
import { getProducts } from "~/db/catalog";
import { useDrizzleQuery } from "~/lib/api/use-drizzle-query";
import {
  bumpProductStock,
  getCookingRecipe,
  loadBatchContext,
  recordBatchCooked,
} from "~/lib/cooking/batch-store";
import { type AdhocLine, computeBatchNeeds } from "~/lib/cooking/compute-batch";
import {
  kindOf,
  normalizeUnit,
  toBase,
  type UnitCode,
  unitLabel,
  unitsForKind,
} from "~/lib/units";
import { createLogger } from "~/lib/utils";
import { formatRupiahMinor } from "~/lib/utils/format";
import { NeedsPanel } from "./sections";

const usageLogger = createLogger({ domain: "COOKING", module: "usage" });

/**
 * Penggunaan resep — output tables live HERE (kebutuhan, biaya, masak).
 * The recipe is standalone: kebutuhan = its own bahan list, with an
 * optional yield estimate (batch anchor qty ÷ takaran). Sudah Dimasak
 * deducts the tracked bahan and can bump linked product stock (+N pcs).
 * Update → the form.
 */
export default function CookingRecipeUsagePage() {
  const params = useParams();
  const navigate = useNavigate();

  const [confirmCook, setConfirmCook] = createSignal(false);
  /** Mode porsi: how many portions are being cooked (undefined = base). */
  const [masakPorsi, setMasakPorsi] = createSignal<number>();
  /** Mode patokan: how much of the patokan is on hand (BASE units). */
  const [punyaQty, setPunyaQty] = createSignal(0);
  const [punyaUnit, setPunyaUnit] = createSignal<UnitCode>();
  /** Per tagged product: finished-output pcs to add to stock. */
  const [bumpQty, setBumpQty] = createSignal<Record<string, number>>({});
  const [busy, setBusy] = createSignal(false);

  const recipeId = () => params.id ?? "";
  const recipeQuery = useDrizzleQuery(
    ["drizzle", "cooking", "recipe", () => recipeId()],
    () => getCookingRecipe(recipeId())
  );
  const recipe = () => recipeQuery.data();

  const tagIds = () => recipe()?.payload.productIds ?? [];

  const ctxQuery = useDrizzleQuery(
    ["drizzle", "cooking", "usage-ctx", () => tagIds().join(",")],
    () => loadBatchContext(tagIds())
  );
  const productsQuery = useDrizzleQuery(
    ["drizzle", "cooking", "usage-products"],
    () => getProducts()
  );
  const ctx = () => ctxQuery.data();

  const mode = () =>
    recipe()?.payload.mode ??
    (recipe()?.payload.patokanId ? "patokan" : "porsi");
  const basePortions = () => recipe()?.payload.portions ?? 1;
  const patokanId = () => recipe()?.payload.patokanId;
  /** Patokan batch qty — the base the "punya X" input scales against.
      MUST be declared before `factor` (createMemo evaluates eagerly). */
  const batchAnchorQty = () =>
    recipe()?.payload.extraIngredients.find(
      (l) => l.ingredientId === patokanId()
    )?.qty ?? 0;

  /** Scale factor applied to every bahan line at cook time. */
  const factor = createMemo(() => {
    if (mode() === "patokan") {
      const batchQty = batchAnchorQty();
      return punyaQty() > 0 && batchQty > 0 ? punyaQty() / batchQty : 1;
    }
    return (masakPorsi() ?? basePortions()) / basePortions();
  });

  const anchorIngredient = () =>
    allIngredients().find((i) => i.id === patokanId());
  const punyaUnitDefault = () =>
    normalizeUnit(anchorIngredient()?.unit ?? "") ?? "g";

  const productName = (productId: string): string =>
    (productsQuery.data() ?? []).find((p) => p.id === productId)?.name ??
    productId;

  const allIngredients = () => ctx()?.ingredients ?? [];

  const ingredientName = (id: string): string =>
    allIngredients().find((i) => i.id === id)?.name ?? id;
  const ingredientUnit = (id: string): string =>
    allIngredients().find((i) => i.id === id)?.unit ?? "";

  const needs = createMemo(() => {
    const c = ctx();
    const r = recipe();
    if (!(c && r)) {
      return;
    }
    const f = factor();
    return computeBatchNeeds({
      adhocLines: r.payload.extraIngredients.map((l) => ({
        ...l,
        qty: l.qty * f,
      })),
      ingredients: allIngredients(),
      latestCosts: c.latestCosts,
      stocks: c.stocks,
    });
  });

  /** Bahan lines whose ingredient is stock-tracked — the only ones
      "Sudah Dimasak" may deduct. Untracked (air, es) are skipped. */
  const deductibleLines = (): AdhocLine[] => {
    const stocks = ctx()?.stocks ?? {};
    const f = factor();
    return (recipe()?.payload.extraIngredients ?? [])
      .filter((l) => l.ingredientId in stocks)
      .map((l) => ({ ingredientId: l.ingredientId, qty: l.qty * f }));
  };

  const isTracked = (productId: string): boolean =>
    ctx()?.productStocks[productId] !== undefined;

  const onCooked = async () => {
    setBusy(true);
    try {
      await recordBatchCooked(deductibleLines(), recipe()?.name || undefined);
      const bumps = Object.entries(bumpQty()).filter(([, qty]) => qty > 0);
      for (const [productId, qty] of bumps) {
        await bumpProductStock(productId, qty);
      }
      if (bumps.length > 0) {
        usageLogger.info("product_stock_bumped_from_usage", {
          id: recipeId(),
          products: bumps.length,
        });
      }
      setConfirmCook(false);
      setBumpQty({});
      usageLogger.info("batch_cooked_from_usage", { id: recipeId() });
    } finally {
      setBusy(false);
    }
  };

  return (
    <SubPageShell
      backHref="/cooking-recipe"
      backTo="/cooking-recipe"
      title={recipe()?.name ?? "Resep"}
    >
      <div class="flex h-full flex-col overflow-hidden">
        <div class="flex-1 overflow-y-auto">
          <div class="flex flex-col gap-4 p-4">
            <Show
              fallback={
                <div class="flex flex-col gap-2">
                  <div class="flex items-center gap-2">
                    <span class="text-muted-foreground text-xs">
                      Masak pakai
                    </span>
                    <NumberField>
                      <NumberFieldInput
                        ariaLabel="Masak pakai"
                        class="h-9 w-28"
                        decimal
                        onChange={(v) =>
                          setPunyaQty(
                            Math.max(
                              0,
                              toBase(v, punyaUnit() ?? punyaUnitDefault())
                            )
                          )
                        }
                        value={punyaQty() === 0 ? undefined : punyaQty()}
                      />
                    </NumberField>
                    <select
                      aria-label="Satuan masak pakai"
                      class="h-9 rounded-md border border-border bg-transparent px-1 text-muted-foreground text-xs"
                      data-testid="punya-unit-select"
                      onChange={(e) =>
                        setPunyaUnit(e.currentTarget.value as UnitCode)
                      }
                    >
                      <For
                        each={unitsForKind(
                          kindOf(
                            normalizeUnit(anchorIngredient()?.unit ?? "") ?? "g"
                          )
                        )}
                      >
                        {(code) => (
                          <option
                            selected={
                              code === (punyaUnit() ?? punyaUnitDefault())
                            }
                            value={code}
                          >
                            {unitLabel(code)}
                          </option>
                        )}
                      </For>
                    </select>
                  </div>
                  <p class="text-sm" data-testid="yield-estimate">
                    ≈{" "}
                    <span class="font-semibold">
                      {factor().toLocaleString("id-ID", {
                        maximumFractionDigits: 2,
                      })}
                      ×
                    </span>{" "}
                    resep
                  </p>
                </div>
              }
              when={mode() === "porsi"}
            >
              <div class="flex items-center gap-2">
                <span class="text-muted-foreground text-xs">Masak</span>
                <NumberField>
                  <NumberFieldInput
                    ariaLabel="Masak berapa porsi"
                    class="h-9 w-28"
                    onChange={(v) => setMasakPorsi(Math.max(1, Math.round(v)))}
                    value={masakPorsi() ?? basePortions()}
                  />
                </NumberField>
                <span class="text-muted-foreground text-xs">
                  porsi (resep dasar: {basePortions()})
                </span>
              </div>
            </Show>

            <Show when={needs()}>
              {(n) => (
                <NeedsPanel
                  displayUnits={Object.fromEntries(
                    (recipe()?.payload.extraIngredients ?? [])
                      .filter((l) => l.displayUnit)
                      .map((l) => [l.ingredientId, l.displayUnit as string])
                  )}
                  ingredients={allIngredients()}
                  needs={n()}
                  notes={Object.fromEntries(
                    (recipe()?.payload.extraIngredients ?? [])
                      .filter((l) => l.note?.trim())
                      .map((l) => [l.ingredientId, l.note as string])
                  )}
                />
              )}
            </Show>

            <Show when={recipe()?.payload.note?.trim()}>
              {(note) => (
                <section data-testid="recipe-steps">
                  <h2 class="mb-2 font-semibold text-muted-foreground text-sm">
                    Langkah masak
                  </h2>
                  <div class="rounded-lg border border-border px-4 py-3">
                    <Markdown class="text-sm" text={note()} />
                  </div>
                </section>
              )}
            </Show>
          </div>
        </div>

        <div class="flex items-center gap-3 border-border border-t bg-background px-4 pt-3 pb-5">
          <div class="flex-1">
            <p class="text-muted-foreground text-xs">Estimasi biaya batch</p>
            <p class="font-bold text-lg" data-testid="batch-cost">
              {needs()
                ? formatRupiahMinor(needs()?.totalCostMinorUnits ?? 0)
                : "—"}
            </p>
          </div>
          <Button
            disabled={busy()}
            look="outline"
            onClick={() =>
              navigate(`/cooking-recipe/form?mode=update&id=${recipeId()}`)
            }
          >
            Update
          </Button>
          <Button
            disabled={busy() || deductibleLines().length === 0}
            onClick={() => setConfirmCook(true)}
          >
            Sudah Dimasak
          </Button>
        </div>
      </div>

      <Dialog
        onOpenChange={(open) => {
          if (!open) {
            setConfirmCook(false);
          }
        }}
        open={confirmCook()}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Sudah dimasak semua?</DialogTitle>
            <DialogDescription>
              Stok bahan terpantau akan dipotong.
            </DialogDescription>
          </DialogHeader>
          <ul class="list-disc px-6 text-sm" data-testid="cook-lines">
            <For each={deductibleLines()}>
              {(line) => (
                <li>
                  {ingredientName(line.ingredientId)} −
                  {Number(line.qty.toFixed(1)).toLocaleString("id-ID")}{" "}
                  {unitLabel(ingredientUnit(line.ingredientId))}
                </li>
              )}
            </For>
          </ul>

          <Show when={tagIds().length > 0}>
            <div class="flex flex-col gap-2 px-4">
              <p class="font-semibold text-muted-foreground text-xs">
                Update stok produk (opsional)
              </p>
              <For each={tagIds()}>
                {(productId) => (
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-sm">{productName(productId)}</span>
                    <div class="flex items-center gap-2">
                      <Show when={!isTracked(productId)}>
                        <span
                          class="text-amber-600 text-xs"
                          data-testid={`tracking-warning-${productId}`}
                        >
                          belum dipantau — akan diaktifkan
                        </span>
                      </Show>
                      <span class="text-muted-foreground text-xs">+</span>
                      <NumberField>
                        <NumberFieldInput
                          ariaLabel={`Tambah stok ${productName(productId)}`}
                          class="h-9 w-20"
                          decimal
                          onChange={(v) =>
                            setBumpQty({
                              ...bumpQty(),
                              [productId]: Math.max(0, v),
                            })
                          }
                          value={
                            (bumpQty()[productId] ?? 0) === 0
                              ? undefined
                              : bumpQty()[productId]
                          }
                        />
                      </NumberField>
                      <span class="text-muted-foreground text-xs">pcs</span>
                    </div>
                  </div>
                )}
              </For>
            </div>
          </Show>

          <p class="px-4 pb-2 text-muted-foreground text-xs">
            Bahan resep dipotong di sini. Produk terkait hanya berubah kalau
            stoknya diisi di atas.
          </p>
          <DialogFooter>
            <Button
              look="outline"
              onClick={() => {
                setConfirmCook(false);
              }}
            >
              Batal
            </Button>
            <Button
              data-testid="cook-confirm"
              disabled={busy()}
              onClick={() => {
                onCooked();
              }}
            >
              Ya, potong
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SubPageShell>
  );
}
