import { A } from "@solidjs/router";
import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  For,
  type JSX,
  Show,
} from "solid-js";
import { createStore } from "solid-js/store";
import { toast } from "solid-sonner";
import { ArrowLeftIcon } from "~/assets";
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
import { createLogger } from "~/lib/utils";

const logger = createLogger({ domain: "DB", module: "dining_editor" });

const TABLE_LABEL_RE = /^M(\d+)$/;

interface ZoneStaged {
  height: number;
  id?: string;
  key: string;
  name: string;
  sortOrder: number;
  width: number;
  x: number;
  y: number;
}

interface TableStaged {
  id?: string;
  key: string;
  label: string;
  seats: number;
  shape: "circle" | "rect";
  sortOrder: number;
  x: number;
  y: number;
  zoneId: string | null;
}

const stagedKey = (): string => crypto.randomUUID();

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

  const hydrate = () => {
    const loaded = load.latest;
    setZones(
      (loaded?.zones ?? []).map((z) => ({
        key: stagedKey(),
        height: z.height,
        id: z.id,
        name: z.name,
        sortOrder: z.sortOrder,
        width: z.width,
        x: z.x,
        y: z.y,
      }))
    );
    setTables(
      (loaded?.tables ?? []).map((t) => ({
        id: t.id,
        key: stagedKey(),
        label: t.label,
        seats: t.seats,
        shape: t.shape,
        sortOrder: t.sortOrder,
        x: t.x,
        y: t.y,
        zoneId: t.zoneId,
      }))
    );
    setSelected(null);
  };

  const [zones, setZones] = createStore<ZoneStaged[]>([]);
  const [tables, setTables] = createStore<TableStaged[]>([]);
  const [selected, setSelected] = createSignal<{
    kind: "zone" | "table";
    key: string;
  } | null>(null);

  // hydrate once the load resource resolves
  createEffect(() => {
    if (load.state === "ready") {
      hydrate();
    }
  });

  const selectedZone = createMemo(() =>
    selected()?.kind === "zone"
      ? zones.find((z) => z.key === selected()!.key)
      : undefined
  );
  const selectedTable = createMemo(() =>
    selected()?.kind === "table"
      ? tables.find((t) => t.key === selected()!.key)
      : undefined
  );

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

  const zoneDrag = (key: string) =>
    startPointerDrag({
      canvas: canvasEl,
      begin: (_dx, _dy) => {
        const zone = zones.find((z) => z.key === key);
        if (zone) {
          setDragBase({ x: zone.x, y: zone.y });
        }
        setSelected({ kind: "zone", key });
        logger.info("zone_drag_started", { key, mode: "move" });
      },
      move: (dx, dy) => {
        const base = dragBase();
        setZones((z) => z.key === key, { x: base.x + dx, y: base.y + dy });
      },
      end: (info) => {
        logger.info("zone_drag_ended", { key, mode: "move", ...info });
      },
    });

  const zoneResize = (key: string) =>
    startPointerDrag({
      canvas: canvasEl,
      begin: (_dx, _dy) => {
        const zone = zones.find((z) => z.key === key);
        if (zone) {
          setDragBase({ x: zone.width, y: zone.height });
        }
        logger.info("zone_drag_started", { key, mode: "resize" });
      },
      move: (dx, dy) => {
        const base = dragBase();
        setZones((z) => z.key === key, {
          height: Math.max(10, base.y + dy),
          width: Math.max(15, base.x + dx),
        });
      },
      end: (info) => {
        logger.info("zone_drag_ended", { key, mode: "resize", ...info });
      },
    });

  const tableDrag = (key: string) =>
    startPointerDrag({
      canvas: canvasEl,
      begin: (_dx, _dy) => {
        const table = tables.find((t) => t.key === key);
        if (table) {
          setDragBase({ x: table.x, y: table.y });
        }
        setSelected({ kind: "table", key });
        logger.info("table_drag_started", { key });
      },
      move: (dx, dy) => {
        const base = dragBase();
        setTables((t) => t.key === key, { x: base.x + dx, y: base.y + dy });
      },
      end: (info) => {
        logger.info("table_drag_ended", { key, ...info });
      },
    });

  const addZone = () => {
    const key = stagedKey();
    const sortOrder = zones.length;
    setZones([
      ...zones,
      {
        height: 30,
        key,
        name: "Zona baru",
        sortOrder,
        width: 90,
        x: 5,
        y: sortOrder * 34,
      },
    ]);
    setSelected({ kind: "zone", key });
  };

  const addTable = () => {
    const zoneKey =
      selected()?.kind === "zone" ? selected()!.key : zones[0]?.key;
    const zone = zones.find((z) => z.key === zoneKey);
    const zoneId = zone?.id ?? null;
    const numbers = tables
      .map((t) => TABLE_LABEL_RE.exec(t.label)?.[1])
      .filter((n): n is string => n != null)
      .map(Number);
    const next = (numbers.length > 0 ? Math.max(...numbers) : 0) + 1;
    const key = stagedKey();
    setTables([
      ...tables,
      {
        key,
        label: `M${next}`,
        seats: 4,
        shape: "circle",
        sortOrder: tables.length,
        x: 40,
        y: 40,
        zoneId,
      },
    ]);
    setSelected({ kind: "table", key });
  };

  const deleteSelected = () => {
    const sel = selected();
    if (!sel) {
      return;
    }
    if (sel.kind === "table") {
      const table = tables.find((t) => t.key === sel.key);
      if (table?.id) {
        logger.info("table_deleted_staged", { label: table.label });
      }
      setTables(tables.filter((t) => t.key !== sel.key));
    } else {
      setZones(zones.filter((z) => z.key !== sel.key));
      // tables in a deleted zone become "Tanpa zona"
      setTables((t) => t.zoneId === zones.find((z) => z.key === sel.key)?.id, {
        zoneId: null,
      });
    }
    setSelected(null);
  };

  const save = async () => {
    try {
      await saveDiningLayout(
        zones.map((z) => ({
          height: z.height,
          id: z.id,
          name: z.name,
          sortOrder: z.sortOrder,
          width: z.width,
          x: z.x,
          y: z.y,
        })),
        tables.map((t) => ({
          id: t.id,
          label: t.label,
          seats: t.seats,
          shape: t.shape,
          sortOrder: t.sortOrder,
          x: t.x,
          y: t.y,
          zoneId: t.zoneId,
        }))
      );
      toast.success("Layout tersimpan");
      logger.info("layout_saved", {
        tables: tables.length,
        zones: zones.length,
      });
      await refetch();
      hydrate();
    } catch (error) {
      logger.error("layout_save_failed", error);
      toast.error(`Gagal menyimpan layout: ${String(error)}`);
    }
  };

  const cancel = () => {
    hydrate();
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
        <div class="ml-auto flex gap-2">
          <Button
            data-testid="cancel-layout"
            look="outline"
            onClick={cancel}
            size="sm"
            tone="neutral"
            type="button"
          >
            Batal
          </Button>
          <Button
            data-testid="save-layout"
            onClick={save}
            size="sm"
            type="button"
          >
            Simpan
          </Button>
        </div>
      </div>

      {/* Toolbar pinned under the header — buttons never scroll away */}
      <div class="flex shrink-0 gap-2 border-border border-b bg-background px-3.5 py-2">
        <Button
          data-testid="add-zone"
          look="outline"
          onClick={addZone}
          size="sm"
          type="button"
        >
          ＋ Zona
        </Button>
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

      <div
        class="min-h-0 flex-1 overflow-auto"
        ref={setContainerEl}
        style={{ "touch-action": "pan-x pan-y" }}
      >
        {/* Canvas — percent positions */}
        {/* Virtual surface: big fixed area, stretches to at least the
            viewport — percent positions stay proportionate at any size and
            the board renders the same layout on any screen. */}
        <div
          class="relative min-h-full min-w-full touch-pan-x touch-pan-y border-border border-r border-b border-dashed"
          onPointerCancel={surfacePointerUp}
          onPointerDown={surfacePointerDown}
          onPointerMove={surfacePointerMove}
          onPointerUp={surfacePointerUp}
          ref={setCanvasEl}
          style={{
            height: `${CANVAS_BASE * canvasScale()}px`,
            width: `${CANVAS_BASE * canvasScale()}px`,
            "background-image":
              "radial-gradient(circle at 1px 1px, rgba(128,128,128,.25) 1px, transparent 0)",
            "background-size": `${22 * canvasScale()}px ${22 * canvasScale()}px`,
          }}
        >
          <For each={zones}>
            {(zone) => (
              <div
                class="absolute touch-none rounded-2xl border border-dashed bg-muted/30"
                classList={{
                  "border-primary bg-primary/5": selected()?.key === zone.key,
                  "border-border": selected()?.key !== zone.key,
                }}
                data-testid={`zone-${zone.name}`}
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).dataset.handle) {
                    return;
                  }
                  if ((e.target as HTMLElement).dataset.tableDrag) {
                    return;
                  }
                  zoneDrag(zone.key)(e);
                }}
                style={{
                  left: `${zone.x}%`,
                  top: `${zone.y}%`,
                  width: `${zone.width}%`,
                  height: `${zone.height}%`,
                }}
              >
                <button
                  class="absolute -top-2 left-3 rounded-full border border-border bg-card px-2 py-0.5 font-semibold text-[10px] text-muted-foreground uppercase"
                  classList={{
                    "border-primary text-primary": selected()?.key === zone.key,
                  }}
                  onClick={() => setSelected({ kind: "zone", key: zone.key })}
                  type="button"
                >
                  {zone.name}
                </button>
                <span
                  class="absolute -right-1.5 -bottom-1.5 h-4 w-4 touch-none rounded-sm border border-border bg-card"
                  data-handle="resize"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    zoneResize(zone.key)(e);
                  }}
                />
              </div>
            )}
          </For>
          <For each={tables}>
            {(table) => (
              <button
                class="absolute flex touch-none select-none flex-col items-center justify-center border-2 text-center"
                classList={{
                  "rounded-full border-primary bg-primary/10":
                    selected()?.key === table.key && table.shape === "circle",
                  "rounded-xl border-primary bg-primary/10":
                    selected()?.key === table.key && table.shape === "rect",
                  "rounded-full border-muted-foreground/60 bg-card":
                    selected()?.key !== table.key && table.shape === "circle",
                  "rounded-xl border-muted-foreground/60 bg-card":
                    selected()?.key !== table.key && table.shape === "rect",
                }}
                data-table-drag="true"
                data-testid={`table-${table.label}`}
                onClick={() => setSelected({ kind: "table", key: table.key })}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  tableDrag(table.key)(e);
                }}
                style={{
                  left: `${table.x}%`,
                  top: `${table.y}%`,
                  width: table.shape === "circle" ? "72px" : "96px",
                  height: table.shape === "circle" ? "72px" : "60px",
                }}
                type="button"
              >
                <span class="font-bold text-body-sm">{table.label}</span>
              </button>
            )}
          </For>
        </div>
      </div>

      {/* Property panel for the selection — pinned to the bottom, height
          follows the active form; scrolls internally if it ever exceeds
          the space the canvas gives up. */}
      <div class="scrollbar-none max-h-[46vh] shrink-0 overflow-y-auto border-border border-t bg-background px-3.5 py-3">
        <Show
          fallback={
            <p class="text-caption text-muted-foreground">
              Pilih zona atau meja untuk mengatur — geser langsung di kanvas;
              tarik pojok zona untuk resize.
            </p>
          }
          when={selected()}
        >
          {(sel) => (
            <Show
              fallback={
                <Show when={selectedTable()}>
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
                        <p class="mb-1 text-caption text-muted-foreground">
                          Bentuk
                        </p>
                        <div class="flex gap-1">
                          <Button
                            data-testid={`shape-${table().key}-circle`}
                            look={
                              table().shape === "circle" ? "solid" : "outline"
                            }
                            onClick={() =>
                              setTables((t) => t.key === table().key, {
                                shape: "circle",
                              })
                            }
                            size="sm"
                            type="button"
                          >
                            Bulat
                          </Button>
                          <Button
                            look={
                              table().shape === "rect" ? "solid" : "outline"
                            }
                            onClick={() =>
                              setTables((t) => t.key === table().key, {
                                shape: "rect",
                              })
                            }
                            size="sm"
                            type="button"
                          >
                            Kotak
                          </Button>
                        </div>
                      </div>
                      <TextField class="w-20">
                        <TextFieldLabel>Kursi</TextFieldLabel>
                        <TextFieldInput
                          onInput={(e) =>
                            setTables((t) => t.key === table().key, {
                              seats: Number(e.currentTarget.value) || 0,
                            })
                          }
                          type="number"
                          value={String(table().seats)}
                        />
                      </TextField>
                      <Button
                        data-testid="delete-table"
                        look="outline"
                        onClick={deleteSelected}
                        size="sm"
                        tone="danger"
                        type="button"
                      >
                        Hapus
                      </Button>
                    </div>
                  )}
                </Show>
              }
              when={sel().kind === "zone"}
            >
              <Show when={selectedZone()}>
                {(zone) => (
                  <div class="flex flex-wrap items-end gap-3">
                    <TextField class="w-40">
                      <TextFieldLabel>Nama zona</TextFieldLabel>
                      <TextFieldInput
                        onInput={(e) =>
                          setZones((z) => z.key === zone().key, {
                            name: e.currentTarget.value,
                          })
                        }
                        value={zone().name}
                      />
                    </TextField>
                    <Button
                      data-testid="delete-zone"
                      look="outline"
                      onClick={deleteSelected}
                      size="sm"
                      tone="danger"
                      type="button"
                    >
                      Hapus zona
                    </Button>
                  </div>
                )}
              </Show>
            </Show>
          )}
        </Show>
      </div>
    </div>
  );
}

export default DiningEditorPage;
