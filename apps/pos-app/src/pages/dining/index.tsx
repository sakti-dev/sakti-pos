import { A } from "@solidjs/router";
import {
  createMemo,
  createResource,
  createSignal,
  For,
  type JSX,
  onMount,
  Show,
} from "solid-js";
import { createStore } from "solid-js/store";
import { toast } from "solid-sonner";
import { ArrowLeftIcon } from "~/assets";
import type { TableShape } from "~/components/dining/table-token";
import { TableToken } from "~/components/dining/table-token";
import { ZonePickerDialog } from "~/components/dining/zone-picker-dialog";
import {
  AdaptiveDialog,
  AdaptiveDialogContent,
} from "~/components/ui/adaptive-dialog";
import { Button } from "~/components/ui/button";
import {
  TextField,
  TextFieldInput,
  TextFieldLabel,
} from "~/components/ui/text-field";
import {
  listDiningTables,
  listDiningZones,
  saveDiningLayout,
} from "~/db/dining";
import { createLogger, newId } from "~/lib/utils";

const logger = createLogger({ domain: "DB", module: "dining_editor" });

const TABLE_LABEL_RE = /^M(\d+)$/;

/** Grid: 40px steps on the 1600px canvas = 2.5% steps. Zoom-invariant —
    both scale together, so snapping always lands on a drawn grid line. */
export const GRID_STEP_PERCENT = 2.5;

export function snapToGrid(value: number): number {
  return Math.round(value / GRID_STEP_PERCENT) * GRID_STEP_PERCENT;
}

interface ZoneStaged {
  id?: string;
  key: string;
  name: string;
  sortOrder: number;
}

interface TableStaged {
  id?: string;
  key: string;
  label: string;
  shape: TableShape;
  sortOrder: number;
  x: number;
  y: number;
  /** staged zone key — resolved to the real id at save */
  zoneKey: string | null;
}

const stagedKey = (): string => newId();

/** Drag math: one pointerdown → pointermove → pointerup cycle mutating
    staged percent coordinates. Same dependency-free approach as
    lib/ui/drag-sort.ts — no dnd library. */
function startPointerDrag(opts: {
  canvas: () => HTMLElement | undefined;
  begin: (dxPercent: number, dyPercent: number) => void;
  move: (dxPercent: number, dyPercent: number) => void;
  /** Drag termination diagnostics: pointercancel (the webview stole the
      gesture for scrolling) vs a real pointerup. */
  end?: (info: {
    cancelled: boolean;
    dxPercent: number;
    dyPercent: number;
  }) => void;
}): (event: PointerEvent) => void {
  return (event: PointerEvent) => {
    const canvas = opts.canvas();
    if (!canvas) {
      return;
    }
    event.preventDefault();
    const handle = event.currentTarget as HTMLElement;
    handle.setPointerCapture(event.pointerId);
    const rect = canvas.getBoundingClientRect();
    const startX = event.clientX;
    const startY = event.clientY;
    const toPercent = (dx: number, dy: number): [number, number] => [
      (dx / rect.width) * 100,
      (dy / rect.height) * 100,
    ];
    let lastDx = 0;
    let lastDy = 0;

    const onMove = (ev: PointerEvent) => {
      lastDx = ev.clientX - startX;
      lastDy = ev.clientY - startY;
      opts.move(...toPercent(lastDx, lastDy));
    };
    const finish = (cancelled: boolean) => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onUp);
      handle.removeEventListener("pointercancel", onCancel);
      opts.end?.({
        cancelled,
        dxPercent: rect.width > 0 ? (lastDx / rect.width) * 100 : 0,
        dyPercent: rect.height > 0 ? (lastDy / rect.height) * 100 : 0,
      });
    };
    const onUp = () => finish(false);
    const onCancel = () => finish(true);
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onUp);
    handle.addEventListener("pointercancel", onCancel);
    opts.begin(0, 0);
  };
}

export function DiningEditorPage(): JSX.Element {
  const [load, { refetch }] = createResource(async () => {
    const [zones, tables] = await Promise.all([
      listDiningZones(),
      listDiningTables(),
    ]);
    return { zones, tables };
  });

  // zone geometry died with 1-canvas-1-zone: hydrate maps saved rows to
  // staged entries keyed by their real id.
  const hydrate = () => {
    const loaded = load.latest;
    setZones(
      (loaded?.zones ?? []).map((z) => ({
        id: z.id,
        key: z.id,
        name: z.name,
        sortOrder: z.sortOrder,
      }))
    );
    setTables(
      (loaded?.tables ?? []).map((t) => ({
        id: t.id,
        key: t.id,
        label: t.label,
        shape: t.shape,
        sortOrder: t.sortOrder,
        x: t.x,
        y: t.y,
        zoneKey: t.zoneId,
      }))
    );
  };

  const [zones, setZones] = createStore<ZoneStaged[]>([]);
  const [tables, setTables] = createStore<TableStaged[]>([]);
  const [activeKey, setActiveKey] = createSignal<string | null>(null);
  const [pickerOpen, setPickerOpen] = createSignal(false);
  /** First-run create dialog: separate from the picker so the two open
      conditions never fight over the same AdaptiveDialog. */
  const [firstZoneName, setFirstZoneName] = createSignal("");

  // Hydrate once on mount — NOT via a tracked effect: the effect re-ran
  // whenever load.state changed and wiped staged zones right after a
  // create (the zones[0] read through setActiveKey re-armed it).
  onMount(async () => {
    const [zones0, tables0] = await Promise.all([
      listDiningZones(),
      listDiningTables(),
    ]);
    // The await can resolve AFTER the user already staged something
    // (fast taps) — never clobber staged work with the saved state.
    if (zones.length > 0 || tables.length > 0 || selectedKey() != null) {
      logger.info("hydrate_skipped_staged_work", {
        zones: zones.length,
        tables: tables.length,
      });
      return;
    }
    setZones(
      zones0.map((z) => ({
        id: z.id,
        key: z.id,
        name: z.name,
        sortOrder: z.sortOrder,
      }))
    );
    setTables(
      tables0.map((t) => ({
        id: t.id,
        key: t.id,
        label: t.label,
        shape: t.shape,
        sortOrder: t.sortOrder,
        x: t.x,
        y: t.y,
        zoneKey: t.zoneId,
      }))
    );
    setActiveKey(zones0[0]?.id ?? null);
  });

  /** Simpan renders only when staged state differs from the saved
      snapshot — an untouched editor has nothing to save. */
  const isDirty = createMemo(() => {
    const savedZones = load.latest?.zones ?? [];
    const savedTables = load.latest?.tables ?? [];
    if (
      zones.length !== savedZones.length ||
      tables.length !== savedTables.length
    ) {
      return true;
    }
    for (const z of zones) {
      const match = savedZones.find((s) => s.id === z.id);
      if (
        !(z.id && match) ||
        match.name !== z.name ||
        match.sortOrder !== z.sortOrder
      ) {
        return true;
      }
    }
    for (const t of tables) {
      const match = savedTables.find((s) => s.id === t.id);
      if (
        !(t.id && match) ||
        match.label !== t.label ||
        match.shape !== t.shape ||
        match.x !== t.x ||
        match.y !== t.y ||
        match.sortOrder !== t.sortOrder ||
        match.zoneId !== t.zoneKey
      ) {
        return true;
      }
    }
    return false;
  });

  const activeZone = () => zones.find((z) => z.key === activeKey());
  const zoneTables = () => tables.filter((t) => t.zoneKey === activeKey());
  const selectedTable = () => tables.find((t) => t.key === selectedKey());

  const [canvasEl, setCanvasEl] = createSignal<HTMLElement | undefined>();
  const [containerEl, setContainerEl] = createSignal<HTMLElement | undefined>();
  /** Pinch-to-zoom: two pointers on the surface scale the virtual surface.
      Single-finger pan stays native (touch-action pan-x pan-y). */
  const CANVAS_BASE = 1600;
  const SCALE_MIN = 0.5;
  const SCALE_MAX = 3;
  const [canvasScale, setCanvasScale] = createSignal(1);
  const pinchPointers = new Map<number, { x: number; y: number }>();
  let pinchBase: { dist: number; scale: number } | null = null;
  let zoomed = false;

  const surfacePointerDown = (event: PointerEvent) => {
    pinchPointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    if (pinchPointers.size === 2) {
      const [a, b] = [...pinchPointers.values()];
      pinchBase = {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        scale: canvasScale(),
      };
    }
  };

  const surfacePointerMove = (event: PointerEvent) => {
    if (!(pinchPointers.has(event.pointerId) && pinchBase)) {
      return;
    }
    pinchPointers.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    if (pinchPointers.size < 2) {
      return;
    }
    const [a, b] = [...pinchPointers.values()];
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    if (pinchBase.dist <= 0) {
      return;
    }
    const prev = canvasScale();
    const next = Math.min(
      SCALE_MAX,
      Math.max(SCALE_MIN, pinchBase.scale * (dist / pinchBase.dist))
    );
    if (next === prev) {
      return;
    }
    zoomed = true;
    // keep the pinch midpoint visually anchored while the surface grows
    const container = containerEl();
    if (container) {
      const rect = container.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const midX = (a.x + b.x) / 2 - rect.left + container.scrollLeft;
        const midY = (a.y + b.y) / 2 - rect.top + container.scrollTop;
        const ratio = next / prev;
        container.scrollLeft = midX * ratio - (midX - container.scrollLeft);
        container.scrollTop = midY * ratio - (midY - container.scrollTop);
      }
    }
    setCanvasScale(next);
  };

  const surfacePointerUp = (event: PointerEvent) => {
    pinchPointers.delete(event.pointerId);
    if (pinchPointers.size < 2) {
      if (zoomed) {
        logger.info("canvas_zoom_ended", { scale: canvasScale() });
        zoomed = false;
      }
      pinchBase = null;
    }
  };
  const [dragBase, setDragBase] = createSignal<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });

  const [selectedKey, setSelectedKey] = createSignal<string | null>(null);

  const tableDrag = (key: string) =>
    startPointerDrag({
      canvas: canvasEl,
      begin: (_dx, _dy) => {
        const table = tables.find((t) => t.key === key);
        if (table) {
          setDragBase({ x: table.x, y: table.y });
        }
        setSelectedKey(key);
        logger.info("table_drag_started", { key });
      },
      move: (dx, dy) => {
        const base = dragBase();
        // Magnetic: the table snaps to the drawn grid lines while dragging.
        setTables((t) => t.key === key, {
          x: snapToGrid(base.x + dx),
          y: snapToGrid(base.y + dy),
        });
      },
      end: (info) => {
        logger.info("table_drag_ended", { key, ...info });
      },
    });

  const createZone = (name: string) => {
    try {
      const key = stagedKey();
      setZones([...zones, { key, name, sortOrder: zones.length }]);
      setActiveKey(key);
      logger.info("zone_created_staged", { key, name });
    } catch (error) {
      logger.error("zone_create_failed", error);
      toast.error(`Gagal membuat zona: ${String(error)}`);
    }
  };

  const deleteZone = (key: string) => {
    const zone = zones.find((z) => z.key === key);
    const removed = tables.filter((t) => t.zoneKey === key);
    setZones(zones.filter((z) => z.key !== key));
    setTables(tables.filter((t) => t.zoneKey !== key));
    if (activeKey() === key) {
      setActiveKey(zones.find((z) => z.key !== key)?.key ?? null);
    }
    logger.info("zone_deleted_staged", {
      key,
      name: zone?.name,
      tables: removed.length,
    });
  };

  const addTable = () => {
    const zoneKey = activeKey();
    if (!zoneKey) {
      return;
    }
    const numbers = tables
      .map((t) => TABLE_LABEL_RE.exec(t.label)?.[1])
      .filter((n): n is string => n != null)
      .map(Number);
    const next = (numbers.length > 0 ? Math.max(...numbers) : 0) + 1;
    const key = stagedKey();
    // Drop the new table in the CENTER OF THE VIEWPORT — a fresh table
    // must be visible immediately, never lost at 40% of a 1600px surface.
    const container = containerEl();
    const surface = CANVAS_BASE * canvasScale();
    const vw = container?.clientWidth ?? 800;
    const vh = container?.clientHeight ?? 600;
    let x = Math.min(
      95,
      Math.max(
        2,
        (((container?.scrollLeft ?? 0) + vw / 2 - 36) / surface) * 100
      )
    );
    let y = Math.min(
      95,
      Math.max(2, (((container?.scrollTop ?? 0) + vh / 2 - 36) / surface) * 100)
    );
    // Cascade: never spawn on an occupied grid cell — shift diagonally
    // until a free cell is found, so new tables never stack invisibly.
    const occupied = (px: number, py: number): boolean =>
      tables.some(
        (t) =>
          Math.abs(t.x - px) < GRID_STEP_PERCENT &&
          Math.abs(t.y - py) < GRID_STEP_PERCENT
      );
    let guard = 0;
    while (occupied(x, y) && guard < 40) {
      x = snapToGrid(x + GRID_STEP_PERCENT);
      y = snapToGrid(y + GRID_STEP_PERCENT);
      guard += 1;
    }
    setTables([
      ...tables,
      {
        key,
        label: `M${next}`,
        shape: "circle",
        sortOrder: tables.length,
        x,
        y,
        zoneKey,
      },
    ]);
    setSelectedKey(key);
  };

  const deleteSelectedTable = () => {
    const key = selectedKey();
    if (!key) {
      return;
    }
    const table = tables.find((t) => t.key === key);
    if (table?.id) {
      logger.info("table_deleted_staged", { label: table.label });
    }
    setTables(tables.filter((t) => t.key !== key));
    setSelectedKey(null);
  };

  const save = async () => {
    try {
      await saveDiningLayout(
        zones.map((z) => ({
          id: z.id,
          key: z.key,
          name: z.name,
          sortOrder: z.sortOrder,
        })),
        tables.map((t) => ({
          id: t.id,
          key: t.key,
          label: t.label,
          shape: t.shape,
          sortOrder: t.sortOrder,
          x: t.x,
          y: t.y,
          zoneKey: t.zoneKey,
        }))
      );
      toast.success("Layout tersimpan");
      logger.info("layout_saved", {
        tables: tables.length,
        zones: zones.length,
      });
      const prevActive = activeZone()?.name;
      await refetch();
      hydrate();
      setActiveKey(
        zones.find((z) => z.name === prevActive)?.key ?? zones[0]?.key ?? null
      );
    } catch (error) {
      logger.error("layout_save_failed", error);
      toast.error(`Gagal menyimpan layout: ${String(error)}`);
    }
  };

  return (
    <div class="flex h-full flex-col bg-background">
      <div class="flex h-header shrink-0 items-center gap-3 border-border border-b px-3.5">
        <A
          aria-label="Kembali"
          class="grid h-[38px] w-[38px] place-items-center rounded-xl border border-border bg-card text-foreground"
          href="/"
        >
          <ArrowLeftIcon class="size-5" />
        </A>
        <span class="font-bold font-display text-body-lg text-foreground">
          Editor Meja
        </span>
        <Show when={isDirty()}>
          <div class="ml-auto flex gap-2">
            <Button
              data-testid="save-layout"
              onClick={save}
              size="sm"
              type="button"
            >
              Simpan
            </Button>
          </div>
        </Show>
      </div>

      <div class="flex shrink-0 items-center justify-between gap-2 border-border border-b bg-background px-3.5 py-2">
        <div class="flex gap-2">
          <Button
            data-testid="add-table"
            disabled={zones.length === 0}
            look="outline"
            onClick={addTable}
            size="sm"
            type="button"
          >
            ＋ Meja
          </Button>
        </div>
        <Show when={zones.length > 0}>
          <button
            class="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 font-semibold text-body-sm text-foreground"
            data-testid="zone-switcher"
            onClick={() => setPickerOpen(true)}
            type="button"
          >
            {activeZone()?.name ?? "Pilih zona"}
            <span class="text-muted-foreground">▾</span>
          </button>
        </Show>
      </div>

      <div
        class="min-h-0 flex-1 overflow-auto"
        ref={setContainerEl}
        style={{ "touch-action": "pan-x pan-y" }}
      >
        {/* Virtual surface for the ACTIVE zone — big fixed area, stretches
            to at least the viewport; percent positions stay proportionate. */}
        <div
          aria-hidden
          class="relative min-h-full min-w-full touch-pan-x touch-pan-y border-border border-r border-b"
          onClick={() => setSelectedKey(null)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              setSelectedKey(null);
            }
          }}
          onPointerCancel={surfacePointerUp}
          onPointerDown={surfacePointerDown}
          onPointerMove={surfacePointerMove}
          onPointerUp={surfacePointerUp}
          ref={setCanvasEl}
          role="presentation"
          style={{
            height: `${CANVAS_BASE * canvasScale()}px`,
            width: `${CANVAS_BASE * canvasScale()}px`,
            "background-image":
              "linear-gradient(rgba(128,128,128,.28) 1px, transparent 1px), linear-gradient(90deg, rgba(128,128,128,.28) 1px, transparent 1px)",
            "background-size": `${40 * canvasScale()}px ${40 * canvasScale()}px`,
          }}
        >
          <For each={zoneTables()}>
            {(table) => (
              <TableToken
                label={table.label}
                onClick={() => setSelectedKey(table.key)}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  tableDrag(table.key)(e);
                }}
                selected={selectedKey() === table.key}
                shape={table.shape}
                status="neutral"
                x={table.x}
                y={table.y}
              />
            )}
          </For>
          <Show when={zones.length > 0 && zoneTables().length === 0}>
            <div class="grid h-32 place-items-center text-body-sm text-muted-foreground">
              Zona kosong — ＋ Meja untuk mulai
            </div>
          </Show>
        </div>
      </div>

      {/* Property panel — pinned bottom, height follows the form mode */}
      <div class="scrollbar-none max-h-[46vh] shrink-0 overflow-y-auto border-border border-t bg-background px-3.5 py-3">
        <Show
          fallback={
            <p class="text-caption text-muted-foreground">
              Ketuk meja untuk mengatur — drag langsung di kanvas untuk
              memindah.
            </p>
          }
          when={selectedTable()}
        >
          {(table) => (
            <div class="flex flex-wrap items-end gap-3">
              <TextField class="w-28">
                <TextFieldLabel>Label</TextFieldLabel>
                <TextFieldInput
                  onInput={(e) =>
                    setTables((t) => t.key === table().key, {
                      label: e.currentTarget.value,
                    })
                  }
                  value={table().label}
                />
              </TextField>
              <div>
                <p class="mb-1 text-caption text-muted-foreground">Bentuk</p>
                <div class="flex gap-1">
                  <Button
                    aria-label="Bulat"
                    data-testid={`shape-${table().key}-circle`}
                    look={table().shape === "circle" ? "solid" : "outline"}
                    onClick={() =>
                      setTables((t) => t.key === table().key, {
                        shape: "circle",
                      })
                    }
                    size="sm"
                    type="button"
                  >
                    <svg aria-hidden class="size-4" viewBox="0 0 16 16">
                      <circle cx="8" cy="8" fill="currentColor" r="6" />
                    </svg>
                  </Button>
                  <Button
                    aria-label="Kotak mendatar"
                    data-testid={`shape-${table().key}-rect`}
                    look={table().shape === "rect" ? "solid" : "outline"}
                    onClick={() =>
                      setTables((t) => t.key === table().key, {
                        shape: "rect",
                      })
                    }
                    size="sm"
                    type="button"
                  >
                    <svg aria-hidden class="size-4" viewBox="0 0 16 16">
                      <rect
                        fill="currentColor"
                        height="9"
                        rx="2"
                        width="14"
                        x="1"
                        y="3.5"
                      />
                    </svg>
                  </Button>
                  <Button
                    aria-label="Kotak tegak"
                    data-testid={`shape-${table().key}-rect_portrait`}
                    look={
                      table().shape === "rect_portrait" ? "solid" : "outline"
                    }
                    onClick={() =>
                      setTables((t) => t.key === table().key, {
                        shape: "rect_portrait",
                      })
                    }
                    size="sm"
                    type="button"
                  >
                    <svg aria-hidden class="size-4" viewBox="0 0 16 16">
                      <rect
                        fill="currentColor"
                        height="14"
                        rx="2"
                        width="9"
                        x="3.5"
                        y="1"
                      />
                    </svg>
                  </Button>
                </div>
              </div>
              <Button
                data-testid="delete-table"
                look="outline"
                onClick={deleteSelectedTable}
                size="sm"
                tone="danger"
                type="button"
              >
                Hapus
              </Button>
            </div>
          )}
        </Show>
      </div>

      <ZonePickerDialog
        activeId={activeKey() ?? undefined}
        onClose={() => {
          logger.info("zone_picker_close_requested", {
            zones: zones.length,
          });
          setPickerOpen(false);
        }}
        onCreate={createZone}
        onDelete={deleteZone}
        onSelect={(key) => setActiveKey(key)}
        open={pickerOpen()}
        zones={zones.map((z) => ({
          id: z.key,
          name: z.name,
          tableCount: tables.filter((t) => t.zoneKey === z.key).length,
        }))}
      />

      {/* First-run: no zone yet → dedicated create dialog, closes itself
          the moment the zone lands. Unmounted while closed — a closed
          corvu Dialog keeps its blur backdrop mounted over every screen. */}
      <Show when={zones.length === 0}>
        <AdaptiveDialog
          onOpenChange={() => {
            /* forced while no zone exists — closing is a no-op */
          }}
          open
        >
          <AdaptiveDialogContent class="max-h-[85vh]">
            <div class="flex flex-col gap-1">
              <h2 class="font-bold font-display text-foreground text-h4">
                Zona pertama
              </h2>
              <p class="text-caption text-muted-foreground">
                Satu zona = satu canvas meja. Bikin dulu biar meja bisa ditaruh.
              </p>
            </div>
            <TextField
              class="py-2"
              onChange={setFirstZoneName}
              value={firstZoneName()}
            >
              <TextFieldLabel>Nama zona</TextFieldLabel>
              <TextFieldInput
                data-testid="first-zone-name"
                onKeyDown={(e: KeyboardEvent) => {
                  if (e.key === "Enter" && firstZoneName().trim()) {
                    createZone(firstZoneName().trim());
                    setFirstZoneName("");
                  }
                }}
                placeholder="Misal: Indoor"
              />
            </TextField>
            <Button
              class="rounded-2xl"
              data-testid="first-zone-create"
              disabled={!firstZoneName().trim()}
              onClick={() => {
                createZone(firstZoneName().trim());
                setFirstZoneName("");
              }}
              size="lg"
              type="button"
            >
              Buat zona
            </Button>
          </AdaptiveDialogContent>
        </AdaptiveDialog>
      </Show>
    </div>
  );
}

export default DiningEditorPage;
