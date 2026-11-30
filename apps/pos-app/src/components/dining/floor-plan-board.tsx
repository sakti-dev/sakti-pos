import {
  createEffect,
  createResource,
  createSignal,
  For,
  type JSX,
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

type DiningTable = Awaited<ReturnType<typeof listDiningTables>>[number];

interface FloorPlanBoardProps {
  /** board = operational surface (tab counts, bill flags); select =
      read-only picker for the hold form — tap = pick. */
  readonly mode: "board" | "select";
  /** Tap a table — both modes. */
  readonly onPick?: (tableId: string) => void;
}

/** The dining floor plan — one canvas per zone (switched via the zone
 *  picker), content auto-fitted to the furthest table so the usage page
 *  never scrolls. One component, two modes: never a second layout. */
export function FloorPlanBoard(props: FloorPlanBoardProps): JSX.Element {
  const [zones] = createResource(listDiningZones);
  const [tables] = createResource(listDiningTables);
  const [boardState] = createResource(getTableBoardState);
  const [activeZoneId, setActiveZoneId] = createSignal<string | null>(null);
  const [pickerOpen, setPickerOpen] = createSignal(false);

  createEffect(() => {
    const list = zones() ?? [];
    if (list.length > 0 && !list.some((z) => z.id === activeZoneId())) {
      setActiveZoneId(list[0]!.id);
    }
  });

  const activeZone = () => zones()?.find((z) => z.id === activeZoneId());
  const zoneTables = (): DiningTable[] =>
    (tables() ?? []).filter((t) => t.zoneId === activeZoneId());

  /** Smart dimensions: remap the furthest table to fill the viewport —
      bound = furthest position + allowance, floored so sparse zones still
      spread. No scrolling on the usage page. */
  const boundX = () => Math.max(55, ...zoneTables().map((t) => t.x + 14));
  const boundY = () => Math.max(55, ...zoneTables().map((t) => t.y + 14));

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

        <div class="min-h-0 flex-1 overflow-hidden rounded-2xl border border-border">
          <div
            class="relative h-full w-full"
            style={{
              "background-image":
                "linear-gradient(rgba(128,128,128,.28) 1px, transparent 1px), linear-gradient(90deg, rgba(128,128,128,.28) 1px, transparent 1px)",
              "background-size": "44px 44px",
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
                      x={(table.x / boundX()) * 100}
                      y={(table.y / boundY()) * 100}
                    />
                  );
                }}
              </For>
            </Show>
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
