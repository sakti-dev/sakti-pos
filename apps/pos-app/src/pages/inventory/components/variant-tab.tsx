import { useNavigate } from "@solidjs/router";
import { FiAlertTriangle, FiClipboard, FiInbox, FiTag } from "solid-icons/fi";
import { createMemo, createSignal, For, Show } from "solid-js";
import { toast } from "solid-sonner";
import { SearchBar } from "~/components/search-bar";
import { Button } from "~/components/ui/button";
import { FadeIn } from "~/components/ui/fade-in";
import {
  getModifierOptionStockList,
  type StockListItem,
  startTracking,
  stopTracking,
} from "~/db/inventory";

type VariantStockItem = StockListItem & { groupName: string };

import { useDrizzleQuery } from "~/lib/api/use-drizzle-query";
import { stockStatus } from "./lib/stats";
import { BadgeStock, StatCard } from "./shared";

/**
 * Stock tracking for modifier options — e.g. each flavor of one product
 * ("Nutrisari: Jeruk / Mango") held as variants of a single register item.
 */
export function VariantTab() {
  const navigate = useNavigate();
  const [search, setSearch] = createSignal("");

  const listQuery = useDrizzleQuery(
    ["drizzle", "inventory", "variant-stock-list"],
    () => getModifierOptionStockList()
  );
  const list = () => listQuery.data() ?? [];
  const invalidate = () => listQuery.refetch();

  const tracked = createMemo(() => list().filter((p) => p.tracked));

  const lowVariantCount = createMemo(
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
    return list().filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.groupName.toLowerCase().includes(q)
    );
  });

  return (
    <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div class="scrollbar-none min-h-0 flex-1 overflow-y-auto">
        <div class="grid grid-cols-2 gap-2 px-4 py-3 lg:px-6">
          <StatCard
            dot="warning"
            icon={<FiAlertTriangle class="h-4 w-4" />}
            label="Varian Mau Habis"
            value={String(lowVariantCount())}
            valueSuffix="Varian"
          />
          <StatCard
            icon={<FiTag class="h-4 w-4" />}
            label="Varian Dipantau"
            value={String(tracked().length)}
            valueSuffix={`dari ${list().length} varian`}
          />
        </div>

        <div class="flex flex-wrap justify-end gap-2 px-4 lg:px-6">
          <Button
            class="justify-center rounded-xl"
            look="outline"
            onClick={() => navigate("/inventory/stocktake/new?scope=varian")}
            size="sm"
            tone="primary"
          >
            <FiClipboard class="h-4 w-4" /> Stock Opname
          </Button>
        </div>

        <div class="sticky top-0 z-10 mt-2 bg-background px-4 py-2 lg:px-6">
          <SearchBar
            onInput={setSearch}
            placeholder="Cari varian..."
            value={search()}
          />
        </div>

        <div class="px-4 pb-28 lg:px-6 lg:pb-6">
          <For
            each={filtered()}
            fallback={
              <div class="flex flex-col items-center gap-1 py-20 text-center">
                <p class="text-body-sm text-muted-foreground">
                  Varian tidak ditemukan
                </p>
                <p class="text-caption text-faint-foreground">
                  Varian berasal dari katalog — pilih "Mulai Pantau" untuk
                  melacak stoknya
                </p>
              </div>
            }
          >
            {(p, i) => (
              <FadeIn delay={0.05 + i() * 0.02} duration={0.3} y={8}>
                <VariantRow item={p} onChanged={invalidate} />
              </FadeIn>
            )}
          </For>
        </div>
      </div>
    </div>
  );
}

function VariantRow(props: { item: VariantStockItem; onChanged: () => void }) {
  const p = () => props.item;

  const handleStop = () => {
    stopTracking("modifier_option", p().id)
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

  const handleStart = () => {
    startTracking("modifier_option", p().id)
      .then(() => {
        toast.success(`Mulai pantau stok ${p().name}`);
        props.onChanged();
      })
      .catch((error: unknown) => {
        toast.error(
          error instanceof Error ? error.message : "Gagal memantau varian"
        );
      });
  };

  return (
    <div class="mb-2 flex items-center gap-3 rounded-xl border border-border bg-card p-3">
      <FiInbox class="h-4 w-4 shrink-0 text-faint-foreground" />
      <div class="min-w-0 flex-1">
        <h3 class="truncate font-semibold text-body-sm text-foreground">
          {p().name}
        </h3>
        <p class="mt-0.5 truncate text-caption-sm text-faint-foreground">
          {p().groupName}
        </p>
      </div>
      <div class="shrink-0">
        <Show
          fallback={
            <Button
              look="outline"
              onClick={handleStart}
              size="xs"
              tone="primary"
            >
              Mulai Pantau
            </Button>
          }
          when={p().tracked}
        >
          <div class="flex items-center gap-1.5">
            <BadgeStock qty={p().onHandQty} threshold={p().lowStockThreshold} />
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
      </div>
    </div>
  );
}
