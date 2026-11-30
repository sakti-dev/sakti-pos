import { createResource, createSignal, For, type JSX, Show } from "solid-js";
import {
  getTableBoardState,
  listDiningTables,
  listDiningZones,
} from "~/db/dining";
import { formatRupiah } from "~/lib/utils";

type DiningTable = Awaited<ReturnType<typeof listDiningTables>>[number];
type BoardState = Awaited<ReturnType<typeof getTableBoardState>>;

interface FloorPlanBoardProps {
  /** board = operational surface (tab counts, bill flags); select =
      read-only picker for the hold form — tap = pick. */
  readonly mode: "board" | "select";
  /** Tap a table — both modes. */
  readonly onPick?: (tableId: string) => void;
}

const ORDER_NUMBER_RE = /^\d{4}-\d{2}-\d{2}/;

const tableLine = (table: DiningTable, boardState: BoardState): string => {
  const state = boardState.get(table.id);
  if (!state || state.tabCount === 0) {
    return `${table.seats} kursi`;
  }
  const total = formatRupiah(state.totalMinorUnits / 100);
  if (state.billRequested) {
    return "Minta bill";
  }
  if (state.tabCount === 1) {
    const label = state.tabs[0]?.label;
    return label && !ORDER_NUMBER_RE.test(label)
      ? `${label} · ${total}`
      : total;
  }
  return `${state.tabCount} tab · ${total}`;
};

/** The dining floor plan. One component, two modes: the operational board
    (Transaksi) and the read-only picker (hold form) share the exact same
    rendering, so there is never a second layout to keep in sync. */
export function FloorPlanBoard(props: FloorPlanBoardProps): JSX.Element {
  const [zones] = createResource(listDiningZones);
  const [tables] = createResource(listDiningTables);
  const [boardState] = createResource(getTableBoardState);
  const [activeZone, setActiveZone] = createSignal<string>("all");

  const zoneTables = (zoneId: string): DiningTable[] =>
    (tables() ?? []).filter((t) => t.zoneId === zoneId);

  return (
    <div class="flex min-h-0 flex-1 flex-col gap-3">
      {/* Zone tabs — filter for long warungs (3 floors), never a scroll hunt */}
      <div class="scrollbar-none flex gap-2 overflow-x-auto pb-1">
        <button
          class="shrink-0 rounded-full border px-3.5 py-1.5 font-semibold text-caption transition-colors"
          classList={{
            "border-primary bg-primary/10 text-primary": activeZone() === "all",
            "border-border bg-card text-muted-foreground":
              activeZone() !== "all",
          }}
          onClick={() => setActiveZone("all")}
          type="button"
        >
          Semua
        </button>
        <For each={zones()}>
          {(zone) => (
            <button
              class="shrink-0 rounded-full border px-3.5 py-1.5 font-semibold text-caption transition-colors"
              classList={{
                "border-primary bg-primary/10 text-primary":
                  activeZone() === zone.id,
                "border-border bg-card text-muted-foreground":
                  activeZone() !== zone.id,
              }}
              onClick={() => setActiveZone(zone.id)}
              type="button"
            >
              {zone.name}
            </button>
          )}
        </For>
      </div>

      {/* Canvas — percent positions, scrollable for stacked floors */}
      <div class="scrollbar-none min-h-0 flex-1 overflow-y-auto">
        <div class="relative min-h-[320px] w-full">
          <Show
            fallback={
              <div class="grid h-40 place-items-center text-body-sm text-muted-foreground">
                Belum ada meja — atur di Menu Utama → Meja.
              </div>
            }
            when={(tables() ?? []).length > 0}
          >
            <For each={zones()}>
              {(zone) => (
                <Show when={activeZone() === "all" || activeZone() === zone.id}>
                  <div
                    class="absolute rounded-2xl border border-border/80 border-dashed bg-muted/30"
                    style={{
                      left: `${zone.x}%`,
                      top: `${zone.y}%`,
                      width: `${zone.width}%`,
                      height: `${zone.height}%`,
                    }}
                  >
                    <span class="absolute -top-2 left-3 rounded-full border border-border bg-card px-2 py-0.5 font-semibold text-[10px] text-muted-foreground uppercase">
                      {zone.name}
                    </span>
                    <For each={zoneTables(zone.id)}>
                      {(table) => {
                        const state = () => boardState()?.get(table.id);
                        return (
                          <button
                            aria-label={`${table.label} ${tableLine(table, boardState() ?? new Map())}`}
                            class="absolute flex flex-col items-center justify-center rounded-full border-1.5 text-center transition-transform duration-150 active:scale-95"
                            classList={{
                              "rounded-full": table.shape === "circle",
                              "rounded-xl": table.shape === "rect",
                              "border-dashed border-muted-foreground/50 bg-transparent text-muted-foreground":
                                !state() || state()!.tabCount === 0,
                              "border-success bg-success/10 text-foreground":
                                (state()?.tabCount ?? 0) > 0 &&
                                !state()?.billRequested,
                              "border-destructive bg-destructive/10 text-foreground ring-2 ring-destructive/20":
                                state()?.billRequested === true,
                            }}
                            onClick={() => props.onPick?.(table.id)}
                            style={{
                              left: `${table.x}%`,
                              top: `${table.y}%`,
                              width: table.shape === "circle" ? "72px" : "96px",
                              height:
                                table.shape === "circle" ? "72px" : "60px",
                            }}
                            type="button"
                          >
                            <span class="font-bold text-body-sm leading-tight">
                              {table.label}
                            </span>
                            <span
                              classList={{
                                "text-[10px]": true,
                                "text-success font-semibold":
                                  (state()?.tabCount ?? 0) > 0,
                                "text-destructive font-semibold":
                                  state()?.billRequested === true,
                              }}
                            >
                              {tableLine(table, boardState() ?? new Map())}
                            </span>
                          </button>
                        );
                      }}
                    </For>
                  </div>
                </Show>
              )}
            </For>
          </Show>
        </div>
      </div>
    </div>
  );
}
