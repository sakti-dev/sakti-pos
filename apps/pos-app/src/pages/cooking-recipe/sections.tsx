import { createSignal, For, Show } from "solid-js";
import { StarIcon } from "~/assets";
import { SearchBar } from "~/components/search-bar";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { NumberField, NumberFieldInput } from "~/components/ui/number-field";
import {
  TextField,
  TextFieldInput,
  TextFieldLabel,
} from "~/components/ui/text-field";
import type { AdhocLine, BatchNeeds } from "~/lib/cooking/compute-batch";
import { invertAnchor } from "~/lib/cooking/compute-batch";
import {
  formatBaseQty,
  fromBase,
  kindOf,
  normalizeUnit,
  toBase,
  type UnitCode,
  unitLabel,
  unitsForKind,
} from "~/lib/units";
import { formatRupiahMinor } from "~/lib/utils/format";

export interface IngredientInfo {
  readonly id: string;
  readonly name: string;
  readonly unit: string;
}

const formatQty = (qty: number): string =>
  Number(qty.toFixed(1)).toLocaleString("id-ID");

/* ── Yield estimation editor (optional patokan + takaran) ────────── */

export type RecipeMode = "porsi" | "patokan";

export const ModeToggle = (props: {
  readonly mode: RecipeMode;
  readonly onChange: (mode: RecipeMode) => void;
}) => (
  <div
    class="grid grid-cols-2 gap-1 rounded-lg border border-border p-1"
    data-testid="recipe-mode"
  >
    <button
      aria-pressed={props.mode === "porsi" ? "true" : "false"}
      class={`rounded-md px-3 py-2 text-sm transition-colors ${
        props.mode === "porsi"
          ? "bg-primary/10 font-semibold"
          : "text-muted-foreground hover:bg-muted"
      }`}
      data-testid="mode-porsi"
      onClick={() => props.onChange("porsi")}
      type="button"
    >
      Porsi
    </button>
    <button
      aria-pressed={props.mode === "patokan" ? "true" : "false"}
      class={`rounded-md px-3 py-2 text-sm transition-colors ${
        props.mode === "patokan"
          ? "bg-primary/10 font-semibold"
          : "text-muted-foreground hover:bg-muted"
      }`}
      data-testid="mode-patokan"
      onClick={() => props.onChange("patokan")}
      type="button"
    >
      Patokan
    </button>
  </div>
);

export const EstimationEditor = (props: {
  readonly anchorIngredientId?: string;
  readonly qtyPerUnit?: number;
  readonly ingredientUnit: (ingredientId: string) => string;
  readonly onSetQtyPerUnit: (qtyPerUnit: number) => void;
}) => (
  <div class="flex flex-col gap-2">
    <Show
      fallback={
        <p
          class="font-medium text-danger text-xs"
          data-testid="estimation-hint"
        >
          Pilih bahan patokan dulu — tandai dengan ikon bintang ★ di baris
          bahan, tanpa ini resep tidak bisa disimpan.
        </p>
      }
      when={props.anchorIngredientId}
    >
      <div class="flex items-center gap-2" data-testid="patokan-selected">
        <span class="text-muted-foreground text-xs">
          Patokan: <span class="font-semibold text-foreground">★ aktif</span>
          {" · "}Takaran per porsi
        </span>
        <NumberField>
          <NumberFieldInput
            ariaLabel="Takaran per porsi"
            class="h-9 w-28"
            decimal
            onChange={(v) => props.onSetQtyPerUnit(v)}
            value={props.qtyPerUnit || undefined}
          />
        </NumberField>
        <span class="text-muted-foreground text-xs">
          {props.ingredientUnit(props.anchorIngredientId ?? "")} → estimasi jadi
          berapa
        </span>
      </div>
    </Show>
  </div>
);

/* ── Bahan row (grid: name | anchor star | qty | unit | remove) ──── */

export const BahanRow = (props: {
  readonly ingredientId: string;
  /** Stored qty in the ingredient's BASE unit (g/ml/pcs). */
  readonly qty: number;
  readonly isAnchor: boolean;
  /** Star only makes sense in patokan penakaran mode. */
  readonly showAnchorToggle: boolean;
  readonly ingredientName: (ingredientId: string) => string;
  /** The ingredient's canonical unit code (legacy strings tolerated). */
  readonly ingredientUnit: (ingredientId: string) => string;
  readonly onToggleAnchor: () => void;
  readonly onSetBaseQty: (baseQty: number) => void;
  readonly onRemove: () => void;
  /** Display-unit override (parent-owned — For re-creates rows). */
  readonly viewUnit?: UnitCode;
  readonly onViewUnit: (unit: UnitCode) => void;
  /** Optional prep note ("dihaluskan") — names are generic, notes aren't. */
  readonly note?: string;
  readonly onSetNote: (note: string) => void;
}) => {
  const name = () => props.ingredientName(props.ingredientId);
  const unitCode = () =>
    normalizeUnit(props.ingredientUnit(props.ingredientId));
  const options = () =>
    unitCode() ? unitsForKind(kindOf(unitCode() as UnitCode)) : [];

  const active = () => props.viewUnit ?? unitCode() ?? "pcs";
  const displayed = () => fromBase(props.qty, active() as UnitCode);

  return (
    <li
      class="flex flex-col gap-1"
      data-testid={`bahan-row-${props.ingredientId}`}
    >
      <div class="grid grid-cols-[minmax(0,1fr)_auto_88px_44px_24px] items-center gap-2">
        <span class="min-w-0 truncate text-sm">{name()}</span>
        <Show when={props.showAnchorToggle}>
          <button
            aria-label={`Jadikan patokan ${name()}`}
            aria-pressed={props.isAnchor ? "true" : "false"}
            class={`grid size-8 shrink-0 place-items-center rounded-md transition-colors ${
              props.isAnchor
                ? "bg-primary/10 text-primary"
                : "text-muted-foreground hover:bg-muted"
            }`}
            data-testid={`anchor-toggle-${props.ingredientId}`}
            onClick={() => props.onToggleAnchor()}
            type="button"
          >
            <StarIcon
              class={`size-4 ${props.isAnchor ? "fill-current" : ""}`}
            />
          </button>
        </Show>
        <NumberField>
          <NumberFieldInput
            ariaLabel={`Jumlah ${name()}`}
            class="h-9 w-full text-right"
            decimal
            onChange={(v) =>
              props.onSetBaseQty(Math.max(0, toBase(v, active() as UnitCode)))
            }
            value={props.qty === 0 ? undefined : displayed()}
          />
        </NumberField>
        <Show
          fallback={
            <span class="w-8 shrink-0 truncate text-muted-foreground text-xs">
              {props.ingredientUnit(props.ingredientId)}
            </span>
          }
          when={unitCode()}
        >
          <select
            aria-label={`Satuan ${name()}`}
            class="h-9 shrink-0 rounded-md border border-border bg-transparent px-1 text-muted-foreground text-xs"
            data-testid={`unit-select-${props.ingredientId}`}
            onChange={(e) =>
              props.onViewUnit(e.currentTarget.value as UnitCode)
            }
          >
            <For each={options()}>
              {(code) => (
                <option selected={code === active()} value={code}>
                  {unitLabel(code)}
                </option>
              )}
            </For>
          </select>
        </Show>
        <button
          aria-label={`Hapus ${name()}`}
          class="justify-self-center text-muted-foreground"
          data-testid={`remove-adhoc-${props.ingredientId}`}
          onClick={() => props.onRemove()}
          type="button"
        >
          ✕
        </button>
      </div>
      <input
        aria-label={`Catatan ${name()}`}
        class="h-7 rounded-md border border-border bg-transparent px-2 text-muted-foreground text-xs"
        data-testid={`note-${props.ingredientId}`}
        onInput={(e) => props.onSetNote(e.currentTarget.value)}
        placeholder="catatan (mis. dihaluskan)"
        value={props.note ?? ""}
      />
    </li>
  );
};

/* ── Linked product tag chips ────────────────────────────────────── */

export const ProductTagChips = (props: {
  readonly tags: readonly { readonly id: string; readonly name: string }[];
  readonly onRemove: (productId: string) => void;
}) => (
  <div class="flex flex-wrap gap-2" data-testid="product-tags">
    <For each={props.tags}>
      {(tag) => (
        <span
          class="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-xs"
          data-testid={`tag-${tag.id}`}
        >
          <span class="max-w-40 truncate">{tag.name}</span>
          <button
            aria-label={`Lepas ${tag.name}`}
            class="text-muted-foreground"
            data-testid={`untag-${tag.id}`}
            onClick={() => props.onRemove(tag.id)}
            type="button"
          >
            ✕
          </button>
        </span>
      )}
    </For>
  </div>
);

/* ── Needs panel ─────────────────────────────────────────────────── */

export const NeedsPanel = (props: {
  readonly needs: BatchNeeds;
  readonly ingredients: readonly IngredientInfo[];
  /** Per-line preferred display unit (from the recipe payload). */
  readonly displayUnits?: Readonly<Record<string, string>>;
  /** Per-line prep note ("dihaluskan"), from the recipe payload. */
  readonly notes?: Readonly<Record<string, string>>;
}) => {
  const registeredUnit = (ingredientId: string) =>
    props.ingredients.find((i) => i.id === ingredientId)?.unit ?? "";
  /** qty + label for a row: preferred unit → fromBase; else auto-scale. */
  const display = (ingredientId: string, needQty: number) => {
    const pref = props.displayUnits?.[ingredientId];
    const code = pref ? normalizeUnit(pref) : undefined;
    if (code) {
      return { qty: fromBase(needQty, code), label: unitLabel(code) };
    }
    const registered = normalizeUnit(registeredUnit(ingredientId));
    if (registered) {
      const auto = formatBaseQty(needQty, kindOf(registered));
      return { qty: auto.qty, label: unitLabel(auto.unit) };
    }
    return { qty: needQty, label: registeredUnit(ingredientId) };
  };

  return (
    <section>
      <h2 class="mb-2 font-semibold text-muted-foreground text-sm">
        Kebutuhan bahan
      </h2>
      {/* Horizontal scroll on small screens: every cell is nowrap so a long
          bahan name NEVER truncates — the table just gets wider to swipe. */}
      <div
        class="overflow-x-auto rounded-lg border border-border"
        data-testid="needs-panel"
      >
        <table class="w-full min-w-max border-collapse text-sm">
          <tbody class="divide-y divide-border">
            <For each={props.needs.rows}>
              {(row) => {
                const d = () => display(row.ingredientId, row.needQty);
                return (
                  <tr data-testid={`need-${row.ingredientId}`}>
                    <td class="whitespace-nowrap px-3 py-2 font-medium">
                      {row.name}
                      <Show when={props.notes?.[row.ingredientId]}>
                        {(note) => (
                          <span
                            class="block text-muted-foreground text-xs"
                            data-testid={`need-note-${row.ingredientId}`}
                          >
                            {note()}
                          </span>
                        )}
                      </Show>
                    </td>
                    <td class="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                      {formatQty(d().qty)} {d().label}
                    </td>
                    <td class="whitespace-nowrap px-3 py-2 text-right text-muted-foreground text-xs tabular-nums">
                      {row.costMinorUnits === null
                        ? "—"
                        : formatRupiahMinor(row.costMinorUnits)}
                    </td>
                    <td class="whitespace-nowrap px-3 py-2 text-right text-xs">
                      <Show
                        fallback={
                          <Show
                            fallback={
                              <span class="text-muted-foreground">
                                stok {formatQty(row.stockQty ?? 0)}
                              </span>
                            }
                            when={row.shortage}
                          >
                            <span class="font-semibold" data-testid="shortage">
                              KURANG (stok {formatQty(row.stockQty ?? 0)})
                            </span>
                          </Show>
                        }
                        when={row.stockQty === null}
                      >
                        <span
                          class="text-muted-foreground"
                          data-testid="untracked"
                        >
                          tidak dipantau
                        </span>
                      </Show>
                    </td>
                  </tr>
                );
              }}
            </For>
          </tbody>
        </table>
      </div>
    </section>
  );
};

/* ── Yield estimate banner (usage page) ──────────────────────────── */

export const YieldEstimate = (props: {
  readonly anchorName: string;
  readonly batchQty: number;
  readonly qtyPerUnit: number;
}) => {
  const derived = () =>
    invertAnchor({
      qtyOnHand: props.batchQty,
      qtyPerUnit: props.qtyPerUnit,
    });

  return (
    <p
      class="rounded-lg border border-border px-3 py-2 text-sm"
      data-testid="yield-estimate"
    >
      Estimasi hasil: ≈{" "}
      <span class="font-semibold">{derived().portions} porsi</span>
      <span class="text-muted-foreground text-xs">
        {" "}
        ({props.anchorName} {formatQty(props.batchQty)} ÷{" "}
        {formatQty(props.qtyPerUnit)})
        {derived().remainderQty > 0
          ? ` · sisa ${formatQty(derived().remainderQty)}`
          : ""}
      </span>
    </p>
  );
};

/* ── Product picker sheet ────────────────────────────────────────── */

export const ProductPickerSheet = (props: {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly products: readonly { readonly id: string; readonly name: string }[];
  readonly onPick: (productId: string, name: string) => void;
  /** Free-form dish that is NOT a sellable menu item (list page only). */
  readonly onCreateExperiment?: (name: string) => void;
}) => {
  const [search, setSearch] = createSignal("");

  const filtered = () =>
    props.products.filter((p) =>
      p.name.toLowerCase().includes(search().toLowerCase())
    );

  return (
    <Dialog
      onOpenChange={(open) => {
        props.setOpen(open);
        if (!open) {
          setSearch("");
        }
      }}
      open={props.open}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Pilih produk</DialogTitle>
        </DialogHeader>
        <div class="max-h-96 overflow-y-auto p-4" data-testid="product-options">
          <SearchBar
            onInput={setSearch}
            placeholder="Cari produk…"
            value={search()}
          />
          <ul class="mt-2">
            <For each={filtered()}>
              {(product) => (
                <li>
                  <button
                    class="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-muted"
                    data-testid={`product-${product.id}`}
                    onClick={() => {
                      props.onPick(product.id, product.name);
                      props.setOpen(false);
                      setSearch("");
                    }}
                    type="button"
                  >
                    {product.name}
                  </button>
                </li>
              )}
            </For>
          </ul>
          {/* ── Create experiment dish from the typed query (list page) ── */}
          <Show
            when={
              props.onCreateExperiment !== undefined &&
              search().trim().length > 0 &&
              !props.products.some(
                (p) => p.name.toLowerCase() === search().trim().toLowerCase()
              )
            }
          >
            <button
              class="mt-2 flex w-full items-center gap-2.5 rounded-md px-3 py-3 text-left text-sm transition-colors hover:bg-muted"
              data-testid="experiment-dish"
              onClick={() => {
                props.onCreateExperiment?.(search().trim());
                setSearch("");
                props.setOpen(false);
              }}
              type="button"
            >
              <span class="text-primary">＋</span>
              <span>
                Buat masakan eksperimen{" "}
                <span class="font-semibold text-foreground">
                  "{search().trim()}"
                </span>
              </span>
            </button>
          </Show>
        </div>
      </DialogContent>
    </Dialog>
  );
};

/* ── Add-ingredient sheet (pick + qty) ───────────────────────────── */

export const AddIngredientSheet = (props: {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly ingredients: readonly IngredientInfo[];
  /** Ingredient ids already in the recipe — hidden from the picker. */
  readonly excludeIds?: readonly string[];
  readonly stocks: Readonly<Record<string, number>>;
  readonly onAddIngredient: (line: AdhocLine) => void;
  /** Creates a real inventory ingredient; resolves with its id. */
  readonly onCreateIngredient: (input: {
    readonly name: string;
    readonly unit: string;
  }) => Promise<string>;
}) => {
  const [search, setSearch] = createSignal("");
  const [pickedId, setPickedId] = createSignal<string>();
  const [qty, setQty] = createSignal(0);
  /** View unit for the qty step; the stored line is always BASE units. */
  const [qtyUnit, setQtyUnit] = createSignal<UnitCode>();
  const [creating, setCreating] = createSignal(false);
  const [newUnit, setNewUnit] = createSignal("");
  const [busy, setBusy] = createSignal(false);

  const filtered = () =>
    props.ingredients.filter(
      (i) =>
        !(props.excludeIds ?? []).includes(i.id) &&
        i.name.toLowerCase().includes(search().toLowerCase())
    );

  const picked = () => props.ingredients.find((i) => i.id === pickedId());

  const reset = () => {
    setSearch("");
    setPickedId();
    setQty(0);
    setQtyUnit();
    setCreating(false);
    setNewUnit("");
  };

  const miniForm = (
    <div class="flex flex-col gap-2">
      <TextField onChange={setSearch} value={search()}>
        <TextFieldLabel>Nama bahan</TextFieldLabel>
        <TextFieldInput aria-label="Nama bahan baru" />
      </TextField>
      <div class="flex flex-col gap-1">
        <span class="font-medium text-body-sm text-foreground leading-none">
          Unit
        </span>
        <div class="flex flex-wrap gap-2">
          <For each={["g", "kg", "ml", "l", "pcs"] as const}>
            {(code) => (
              <button
                class={`rounded-full px-3 py-1.5 font-medium text-caption transition-colors ${
                  newUnit() === code
                    ? "bg-primary text-primary-foreground"
                    : "border border-border text-muted-foreground hover:border-primary/50"
                }`}
                data-testid={`unit-chip-${code}`}
                onClick={() => setNewUnit(code)}
                type="button"
              >
                {unitLabel(code)}
              </button>
            )}
          </For>
        </div>
      </div>
      <DialogFooter>
        <Button
          look="outline"
          onClick={() => {
            setCreating(false);
          }}
        >
          Batal
        </Button>
        <Button
          data-testid="create-confirm"
          disabled={
            busy() ||
            search().trim().length === 0 ||
            newUnit().trim().length === 0
          }
          onClick={() => {
            setBusy(true);
            props
              .onCreateIngredient({
                name: search().trim(),
                unit: newUnit().trim(),
              })
              .then((id) => {
                setPickedId(id);
                setQty(0);
                setQtyUnit(normalizeUnit(newUnit()) ?? undefined);
              })
              .finally(() => {
                setBusy(false);
              });
          }}
        >
          Buat &amp; pakai
        </Button>
      </DialogFooter>
    </div>
  );

  const searchList = (
    <>
      <SearchBar
        onInput={setSearch}
        placeholder="Cari bahan…"
        value={search()}
      />
      <Show when={search().trim().length > 0}>
        <button
          class="mt-2 w-full rounded-md border border-border border-dashed px-3 py-2 text-left text-primary text-sm"
          data-testid="create-ingredient"
          onClick={() => setCreating(true)}
          type="button"
        >
          ＋ Buat bahan baru "{search()}"
        </button>
      </Show>
      <ul class="mt-2" data-testid="ingredient-options">
        <For each={filtered()}>
          {(ingredient) => (
            <li>
              <button
                class="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm hover:bg-muted"
                data-testid={`ingredient-${ingredient.id}`}
                onClick={() => {
                  setPickedId(ingredient.id);
                  setQtyUnit(normalizeUnit(ingredient.unit) ?? undefined);
                }}
                type="button"
              >
                <span>{ingredient.name}</span>
                <span class="text-muted-foreground text-xs">
                  stok {formatQty(props.stocks[ingredient.id] ?? 0)}
                </span>
              </button>
            </li>
          )}
        </For>
      </ul>
    </>
  );

  return (
    <Dialog
      onOpenChange={(open) => {
        props.setOpen(open);
        if (!open) {
          reset();
        }
      }}
      open={props.open}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tambah bahan</DialogTitle>
        </DialogHeader>
        <div class="max-h-96 overflow-y-auto p-4">
          <Show
            fallback={
              <Show fallback={miniForm} when={!creating()}>
                {searchList}
              </Show>
            }
            when={pickedId()}
          >
            {/* ── Quantity step ── */}
            <p class="font-semibold text-sm">{picked()?.name}</p>
            <p class="mb-2 text-muted-foreground text-xs">
              Total untuk seluruh batch ini
            </p>
            <div class="flex items-center gap-2">
              <NumberField>
                <NumberFieldInput
                  ariaLabel="Jumlah"
                  class="h-9 w-28"
                  decimal
                  onChange={(v) => setQty(v)}
                  value={qty() === 0 ? undefined : qty()}
                />
              </NumberField>
              <Show
                fallback={
                  <span class="text-muted-foreground text-xs">
                    {picked()?.unit}
                  </span>
                }
                when={qtyUnit()}
              >
                <select
                  aria-label="Satuan jumlah"
                  class="h-9 rounded-md border border-border bg-transparent px-1 text-muted-foreground text-xs"
                  data-testid="qty-unit-select"
                  onChange={(e) =>
                    setQtyUnit(e.currentTarget.value as UnitCode)
                  }
                >
                  <For each={unitsForKind(kindOf(qtyUnit() as UnitCode))}>
                    {(code) => (
                      <option selected={code === qtyUnit()} value={code}>
                        {unitLabel(code)}
                      </option>
                    )}
                  </For>
                </select>
              </Show>
            </div>
            <DialogFooter>
              <Button
                look="outline"
                onClick={() => {
                  setPickedId();
                }}
              >
                Kembali
              </Button>
              <Button
                disabled={qty() <= 0}
                onClick={() => {
                  const ingredient = picked();
                  if (ingredient && qty() > 0) {
                    props.onAddIngredient({
                      ingredientId: ingredient.id,
                      qty: qtyUnit()
                        ? toBase(qty(), qtyUnit() as UnitCode)
                        : qty(),
                      // The reading preference chosen here sticks to the line.
                      ...(qtyUnit() ? { displayUnit: qtyUnit() } : {}),
                    });
                  }
                  reset();
                  props.setOpen(false);
                }}
              >
                + Tambah
              </Button>
            </DialogFooter>
          </Show>
        </div>
      </DialogContent>
    </Dialog>
  );
};
