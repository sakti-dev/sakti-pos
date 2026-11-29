import { useNavigate } from "@solidjs/router";
import {
  FiAlertTriangle,
  FiChevronDown,
  FiChevronRight,
  FiClipboard,
  FiInbox,
} from "solid-icons/fi";
import { createMemo, createSignal, For, Show } from "solid-js";
import { toast } from "solid-sonner";
import { SearchBar } from "~/components/search-bar";
import { Button } from "~/components/ui/button";
import { FadeIn } from "~/components/ui/fade-in";
import {
  getProductStockList,
  getProductVariantStocks,
  type StockListItem,
  startTrackingWithOptions,
  stopTracking,
  type VariantStockGroup,
} from "~/db/inventory";
import { useDrizzleQuery } from "~/lib/api/use-drizzle-query";
import { stockStatus } from "./lib/stats";
import { BadgeStock, StatCard } from "./shared";

export function RetailTab() {
  const navigate = useNavigate();
  const [search, setSearch] = createSignal("");

  const listQuery = useDrizzleQuery(
    ["drizzle", "inventory", "product-stock-list"],
    () => getProductStockList()
  );
  const list = () => listQuery.data() ?? [];
  const invalidate = () => listQuery.refetch();

  const variantsQuery = useDrizzleQuery(
    ["drizzle", "inventory", "product-variant-stocks"],
    () => getProductVariantStocks()
  );
  const variantsByProduct = () => variantsQuery.data() ?? new Map();
  const invalidateVariants = () => variantsQuery.refetch();

  const tracked = createMemo(() => list().filter((p) => p.tracked));

  const lowRetailCount = createMemo(
    () =>
      tracked().filter(
        (p) =>
          stockStatus(p.onHandQty, p.lowStockThreshold).status !== "available"
      ).length
  );

  const filtered = createMemo(() => {
    const q = search().toLowerCase().trim();
    if (!q) {
      return list();
    }
    return list().filter((p) => p.name.toLowerCase().includes(q));
  });

  return (
    <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div class="scrollbar-none min-h-0 flex-1 overflow-y-auto">
        {/* KPI cards — scroll away, giving the list full height once past */}
        <div class="grid grid-cols-2 gap-2 px-4 py-3 lg:px-6">
          <StatCard
            dot="warning"
            icon={<FiAlertTriangle class="h-4 w-4" />}
            label="Produk Mau Habis"
            value={String(lowRetailCount())}
            valueSuffix="Item"
          />
          <StatCard
            icon={<FiInbox class="h-4 w-4" />}
            label="Produk Dipantau"
            value={String(tracked().length)}
            valueSuffix={`dari ${list().length} menu`}
          />
        </div>

        {/* Actions — scroll away too */}
        <div class="flex flex-wrap justify-end gap-2 px-4 lg:px-6">
          <Button
            class="justify-center rounded-xl"
            look="outline"
            onClick={() => navigate("/inventory/stocktake/new?scope=retail")}
            size="sm"
            tone="primary"
          >
            <FiClipboard class="h-4 w-4" /> Stock Opname
          </Button>
          <Button
            class="justify-center rounded-xl"
            look="outline"
            onClick={() => navigate("/inventory/stocktake/new?scope=varian")}
            size="sm"
            tone="neutral"
          >
            <FiClipboard class="h-4 w-4" /> Opname Varian
          </Button>
        </div>

        {/* Search — sticks while the cards above scroll away.
            bg-background matches the page so no visible band; covers the
            parchment-darker rows scrolling behind it. */}
        <div class="sticky top-0 z-10 mt-2 bg-background px-4 py-2 lg:px-6">
          <SearchBar
            onInput={setSearch}
            placeholder="Cari menu jualan..."
            value={search()}
          />
        </div>

        {/* List */}
        <div class="px-4 pb-28 lg:px-6 lg:pb-6">
          <For
            each={filtered()}
            fallback={
              <div class="flex flex-col items-center gap-1 py-20 text-center">
                <p class="text-body-sm text-muted-foreground">
                  Menu tidak ditemukan
                </p>
                <p class="text-caption text-faint-foreground">
                  Coba ubah kata kunci pencarian
                </p>
              </div>
            }
          >
            {(p, i) => (
              <FadeIn delay={0.05 + i() * 0.02} duration={0.3} y={8}>
                <ProductRow
                  groups={variantsByProduct().get(p.id) ?? []}
                  invalidateVariants={invalidateVariants}
                  item={p}
                  onChanged={invalidate}
                />
              </FadeIn>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}

function ProductRow(props: {
  item: StockListItem;
  groups: VariantStockGroup[];
  onChanged: () => void;
  invalidateVariants: () => void;
}) {
  const navigate = useNavigate();
  const p = () => props.item;
  // Stock level per product: SKU-like groups track per variant (the row
  // expands); serving-choice groups (Hot/Ice) leave the parent tracked —
  // those render like a plain product and never expand.
  const variantTracked = () =>
    props.groups.some((g) => g.options.some((o) => o.tracked));
  const [expanded, setExpanded] = createSignal(false);

  const handleStop = () => {
    stopTracking("product", p().id)
      .then(() => {
        toast.success(`Berhenti pantau stok ${p().name}`);
        props.onChanged();
      })
      .catch((error: unknown) => {
        toast.error(
          error instanceof Error ? error.message : "Gagal berhenti pantau"
        );
      });
  };

  return (
    <div class="mb-2 rounded-xl border border-border bg-card p-3">
      <div
        classList={{
          "flex items-center gap-3": true,
          "cursor-pointer": variantTracked(),
        }}
        onClick={() => {
          if (variantTracked()) {
            setExpanded(!expanded());
          }
        }}
        onKeyDown={(e) => {
          if (variantTracked() && (e.key === "Enter" || e.key === " ")) {
            setExpanded(!expanded());
          }
        }}
        role={variantTracked() ? "button" : undefined}
        tabindex={variantTracked() ? 0 : undefined}
      >
        <div class="min-w-0 flex-1">
          <h3 class="truncate font-semibold text-body-sm text-foreground">
            <Show fallback={null} when={variantTracked()}>
              <span aria-hidden="true" class="mr-1.5 inline-flex items-center">
                <Show
                  fallback={<FiChevronRight class="h-4 w-4" />}
                  when={expanded()}
                >
                  <FiChevronDown class="h-4 w-4" />
                </Show>
              </span>
            </Show>
            {p().name}
          </h3>
          <p class="mt-0.5 text-caption-sm text-faint-foreground">
            Menu jualan
          </p>
        </div>
        <div class="shrink-0">
          <Show when={variantTracked()}>
            <span class="flex items-center gap-1.5">
              <span class="text-caption-sm text-muted-foreground">
                {props.groups.reduce((sum, g) => sum + g.options.length, 0)}{" "}
                varian
              </span>
              <span class="rounded-full border border-border px-2 py-0.5 text-caption-sm text-muted-foreground">
                stok per varian
              </span>
            </span>
          </Show>
          <Show when={!variantTracked() && p().tracked}>
            <div class="flex items-center gap-1.5">
              <BadgeStock
                qty={p().onHandQty}
                threshold={p().lowStockThreshold}
              />
              <button
                aria-label={`Berhenti pantau ${p().name}`}
                class="rounded-full p-1.5 text-faint-foreground transition hover:bg-muted hover:text-foreground"
                onClick={handleStop}
                title="Berhenti pantau"
                type="button"
              >
                ✕
              </button>
            </div>
          </Show>
          <Show when={!(variantTracked() || p().tracked)}>
            <Button
              look="outline"
              onClick={() =>
                navigate(`/catalog/product/${p().id}?highlight=stok`)
              }
              size="xs"
              tone="primary"
            >
              Mulai Pantau
            </Button>
          </Show>
        </div>
      </div>

      <Show when={variantTracked() && expanded()}>
        <div class="mt-2 border-border border-l-2 pl-3">
          <For each={props.groups}>
            {(group) => (
              <div class="mb-1">
                <div class="mb-0.5 font-semibold text-caption-sm text-muted-foreground">
                  {group.groupName}
                </div>
                <For each={group.options}>
                  {(option) => (
                    <VariantOptionRow
                      onChanged={() => {
                        props.invalidateVariants();
                        props.onChanged();
                      }}
                      option={option}
                    />
                  )}
                </For>
              </div>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}

function VariantOptionRow(props: {
  option: {
    id: string;
    label: string;
    tracked: boolean;
    onHandQty: number;
    lowStockThreshold: number;
  };
  onChanged: () => void;
}) {
  const [starting, setStarting] = createSignal(false);
  const [qty, setQty] = createSignal("");
  const [min, setMin] = createSignal(5);

  const o = () => props.option;

  const handleStart = () => {
    const parsedQty = Math.max(0, Math.round(Number(qty()) || 0));
    startTrackingWithOptions("modifier_option", o().id, {
      lowStockThreshold: Math.max(0, Math.round(min())),
      onHandQty: parsedQty,
    })
      .then(() => {
        toast.success(`Mulai pantau stok ${o().label}`);
        setStarting(false);
        props.onChanged();
      })
      .catch((error: unknown) => {
        toast.error(
          error instanceof Error ? error.message : "Gagal memantau varian"
        );
      });
  };

  const handleStop = () => {
    stopTracking("modifier_option", o().id)
      .then(() => {
        toast.success(`Berhenti pantau stok ${o().label}`);
        props.onChanged();
      })
      .catch((error: unknown) => {
        toast.error(
          error instanceof Error ? error.message : "Gagal berhenti pantau"
        );
      });
  };

  return (
    <div class="py-1.5">
      <div class="flex items-center justify-between gap-2">
        <span class="min-w-0 flex-1 truncate text-body-sm">{o().label}</span>
        <Show
          fallback={
            <button
              class="shrink-0 rounded-lg border border-border px-2.5 py-1 font-semibold text-accent text-caption-sm"
              onClick={() => setStarting(true)}
              type="button"
            >
              Mulai Pantau
            </button>
          }
          when={o().tracked}
        >
          <div class="flex items-center gap-1.5">
            <BadgeStock qty={o().onHandQty} threshold={o().lowStockThreshold} />
            <button
              aria-label={`Berhenti pantau ${o().label}`}
              class="rounded-full p-1 text-faint-foreground transition hover:bg-muted hover:text-foreground"
              onClick={handleStop}
              title="Berhenti pantau — koreksi stok lewat Stock Opname Varian"
              type="button"
            >
              ✕
            </button>
          </div>
        </Show>
      </div>
      <Show when={starting()}>
        <div class="mt-1.5 flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-2">
          <label class="flex items-center gap-1.5 text-caption text-muted-foreground">
            Stok
            <input
              class="w-14 rounded-md border border-input bg-background px-2 py-1 text-right font-semibold text-foreground tabular-nums"
              onInput={(e) => setQty(e.currentTarget.value)}
              placeholder="0"
              type="number"
              value={qty()}
            />
          </label>
          <label class="flex items-center gap-1.5 text-caption text-muted-foreground">
            Min
            <input
              class="w-12 rounded-md border border-input bg-background px-2 py-1 text-right text-foreground tabular-nums"
              onInput={(e) => setMin(e.currentTarget.valueAsNumber || 0)}
              type="number"
              value={min()}
            />
          </label>
          <button
            class="ml-auto rounded-lg bg-primary px-3 py-1 font-semibold text-caption-sm text-primary-foreground"
            onClick={handleStart}
            type="button"
          >
            Simpan
          </button>
          <button
            class="text-caption-sm text-muted-foreground hover:text-foreground"
            onClick={() => setStarting(false)}
            type="button"
          >
            Batal
          </button>
        </div>
      </Show>
    </div>
  );
}
