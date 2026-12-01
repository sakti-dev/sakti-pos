import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  For,
  type JSX,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import {
  getTableBoardState,
  listDiningTables,
  listDiningZones,
} from "~/db/dining";
import { formatRupiah } from "~/lib/utils";
import { TableToken } from "./table-token";
import { ZonePickerDialog } from "./zone-picker-dialog";

interface FloorPlanBoardProps {
  /** board = operational surface (tab counts, bill flags); select =
      read-only picker for the hold form — tap = pick. */
  readonly mode: "board" | "select";
  /** Tap a table — both modes. */
  readonly onPick?: (tableId: string) => void;
}

const CANVAS_BASE = 1600;
/** Table tokens keep their editor pixel size inside the logical canvas,
 *  so spacing on the usage page matches exactly what was designed. */
const TOKEN_ALLOW_W = 130;
const TOKEN_ALLOW_H = 90;
const CANVAS_PAD = 24;

/** The dining floor plan — one canvas per zone (switched via the zone
 *  picker). The zone renders at its logical size (bounding box of the
 *  tables, in editor pixels) and scales to fit the container, so the
 *  usage page is a shrunken copy of the designed layout: same spacing,
 *  same proportions, never cramped, never scrolling. */
export function FloorPlanBoard(props: FloorPlanBoardProps): JSX.Element {
  const [zones] = createResource(listDiningZones);
  const [tables] = createResource(listDiningTables);
  const [boardState] = createResource(getTableBoardState);
  const [activeZoneId, setActiveZoneId] = createSignal<string | null>(null);
  const [pickerOpen, setPickerOpen] = createSignal(false);
  const [containerSize, setContainerSize] = createSignal({ w: 0, h: 0 });
  let containerRef: HTMLDivElement | undefined;

  createEffect(() => {
    const list = zones() ?? [];
    if (list.length > 0 && !list.some((z) => z.id === activeZoneId())) {
      setActiveZoneId(list[0]!.id);
    }
  });

  onMount(() => {
    const update = () =>
      setContainerSize({
        w: containerRef?.clientWidth ?? 0,
        h: containerRef?.clientHeight ?? 0,
      });
    update();
    window.addEventListener("resize", update);
    onCleanup(() => window.removeEventListener("resize", update));
  });

  const activeZone = () => zones()?.find((z) => z.id === activeZoneId());
  const zoneTables = () =>
    (tables() ?? []).filter((t) => t.zoneId === activeZoneId());

  const layout = createMemo(() => {
    const ts = zoneTables();
    const contentW =
      Math.max(
        CANVAS_BASE * 0.25,
        ...ts.map((t) => (t.x / 100) * CANVAS_BASE + TOKEN_ALLOW_W)
      ) +
      CANVAS_PAD * 2;
    const contentH =
      Math.max(
        CANVAS_BASE * 0.25,
        ...ts.map((t) => (t.y / 100) * CANVAS_BASE + TOKEN_ALLOW_H)
      ) +
      CANVAS_PAD * 2;
    const { w, h } = containerSize();
    const scale =
      w > 0 && h > 0 ? Math.min(w / contentW, h / contentH, 2.5) : 1;
    return { contentW, contentH, scale };
  });

  return (
    <div class="flex min-h-0 flex-1 flex-col gap-3">
      <Show
        fallback={
          <p class="text-body-sm text-muted-foreground">
            Belum ada zona — atur di Menu Utama → Meja.
          </p>
        }
        when={(zones()?.length ?? 0) > 0}
      >
        <button
          class="flex w-full items-center justify-between rounded-xl border border-border bg-card px-3.5 py-2.5 font-semibold text-body-sm text-foreground"
          data-testid="zone-switcher"
          onClick={() => setPickerOpen(true)}
          type="button"
        >
          {activeZone()?.name ?? "Pilih zona"}
          <span class="text-caption text-muted-foreground">Ganti zona ▾</span>
        </button>

        <div
          class="min-h-0 flex-1 overflow-hidden rounded-2xl border border-border"
          ref={containerRef}
        >
          <div
            class="relative"
            style={{
              width: `${layout().contentW * layout().scale}px`,
              height: `${layout().contentH * layout().scale}px`,
              margin: "0 auto",
              "background-image":
                "linear-gradient(rgba(128,128,128,.28) 1px, transparent 1px), linear-gradient(90deg, rgba(128,128,128,.28) 1px, transparent 1px)",
              "background-size": "44px 44px",
            }}
          >
            <div
              class="absolute top-0 left-0"
              style={{
                width: `${layout().contentW}px`,
                height: `${layout().contentH}px`,
                transform: `scale(${layout().scale})`,
                "transform-origin": "top left",
              }}
            >
              <Show
                fallback={
                  <div class="grid h-40 place-items-center text-body-sm text-muted-foreground">
                    Zona kosong — belum ada meja di sini.
                  </div>
                }
                when={zoneTables().length > 0}
              >
                <For each={zoneTables()}>
                  {(table) => {
                    const state = () => boardState()?.get(table.id);
                    const status = () => {
                      const s = state();
                      if (!s || s.tabCount === 0) {
                        return "empty" as const;
                      }
                      return s.billRequested
                        ? ("bill" as const)
                        : ("occupied" as const);
                    };
                    const sub = () => {
                      const s = state();
                      if (!s || s.tabCount === 0) {
                        return;
                      }
                      if (s.billRequested) {
                        return "Minta bill";
                      }
                      return s.tabCount === 1
                        ? formatRupiah(s.totalMinorUnits / 100)
                        : `${s.tabCount} tab · ${formatRupiah(s.totalMinorUnits / 100)}`;
                    };
                    return (
                      <TableToken
                        label={table.label}
                        onClick={() => props.onPick?.(table.id)}
                        shape={table.shape}
                        status={status()}
                        sub={sub()}
                        x={(table.x / 100) * CANVAS_BASE}
                        y={(table.y / 100) * CANVAS_BASE}
                      />
                    );
                  }}
                </For>
              </Show>
            </div>
          </div>
        </div>
      </Show>

      <ZonePickerDialog
        activeId={activeZoneId() ?? undefined}
        onClose={() => setPickerOpen(false)}
        onSelect={(zoneId) => setActiveZoneId(zoneId)}
        open={pickerOpen()}
        zones={(zones() ?? []).map((z) => ({ id: z.id, name: z.name }))}
      />
    </div>
  );
}
