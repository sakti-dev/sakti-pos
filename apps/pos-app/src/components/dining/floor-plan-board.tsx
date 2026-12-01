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
import { createLogger, formatRupiah } from "~/lib/utils";

const logger = createLogger({ domain: "DB", module: "dining_board" });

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

  // Measure with a ResizeObserver — clientWidth is 0 when measured at
  // mount (pre-layout), and window resize never fires afterwards, which
  // left the board stuck at scale=1 with the surface 4x the container.
  onMount(() => {
    const el = containerRef;
    if (!el) {
      return;
    }
    const update = () =>
      setContainerSize({
        w: el.clientWidth,
        h: el.clientHeight,
      });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    onCleanup(() => observer.disconnect());
  });

  const activeZone = () => zones()?.find((z) => z.id === activeZoneId());
  const zoneTables = () =>
    (tables() ?? []).filter((t) => t.zoneId === activeZoneId());

  /** WYSIWYG: the board is the FULL editor canvas (1600×1600) scaled to
      fit the container — every table lands exactly where it was placed,
      and the canvas fills the viewport per aspect ratio. */
  // Strategic probe: one log per reactive change pinpoints where the
  // board goes empty (zones load? tables load? zone picked? size measured?)
  createEffect(() => {
    logger.info("board_state", {
      zones: zones()?.length ?? -1,
      tables: tables()?.length ?? -1,
      active_zone: activeZoneId(),
      tables_in_zone: zoneTables().length,
      container_w: containerSize().w,
      container_h: containerSize().h,
      scale: layout().scale,
      mode: props.mode,
    });
  });

  const layout = createMemo(() => {
    const { w, h } = containerSize();
    const scale =
      w > 0 && h > 0 ? Math.min(w / CANVAS_BASE, h / CANVAS_BASE, 2.5) : 1;
    return { size: CANVAS_BASE * scale, scale };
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
          class="mx-4 mt-3 flex w-[calc(100%-2rem)] items-center justify-between rounded-xl border border-border bg-card px-3.5 py-2.5 font-semibold text-body-sm text-foreground"
          data-testid="zone-switcher"
          onClick={() => setPickerOpen(true)}
          type="button"
        >
          {activeZone()?.name ?? "Pilih zona"}
          <span class="text-caption text-muted-foreground">Ganti zona ▾</span>
        </button>

        <div
          class="min-h-[280px] flex-1 overflow-hidden border-border border-y"
          ref={containerRef}
        >
          <div
            class="relative"
            style={{
              width: `${layout().size}px`,
              height: `${layout().size}px`,
              margin: "0 auto",
              "background-image":
                "linear-gradient(rgba(128,128,128,.28) 1px, transparent 1px), linear-gradient(90deg, rgba(128,128,128,.28) 1px, transparent 1px)",
              "background-size": "44px 44px",
            }}
          >
            <div
              class="absolute top-0 left-0"
              style={{
                width: `${CANVAS_BASE}px`,
                height: `${CANVAS_BASE}px`,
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
                        // TableToken positions in percent of the surface;
                        // the surface IS the 1600px logical canvas.
                        x={table.x}
                        y={table.y}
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
