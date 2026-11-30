import { createEffect, createSignal, For, type JSX, Show } from "solid-js";
import { createLogger } from "~/lib/utils";

const logger = createLogger({ domain: "DB", module: "dining_picker" });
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

export interface PickerZone {
  readonly id: string;
  readonly name: string;
  /** live held tabs on this zone — shown on delete confirm */
  readonly tableCount?: number;
}

interface ZonePickerDialogProps {
  readonly activeId?: string;
  readonly onClose: () => void;
  /** "＋ Zona baru" row — editor passes its staged create. */
  readonly onCreate?: (name: string) => void;
  /** Trash icon per row — omit for select-only pickers (board). */
  readonly onDelete?: (zoneId: string) => void;
  /** Row tap applies the zone. */
  readonly onSelect: (zoneId: string) => void;
  readonly open: boolean;
  readonly zones: readonly PickerZone[];
}

/** Zone switcher for the dining header — NOT a plain dropdown: an
 *  AdaptiveDialog picker (PickerField pattern) where the row applies the
 *  zone and a trash icon on the right deletes it behind a confirm. */
export function ZonePickerDialog(props: ZonePickerDialogProps): JSX.Element {
  const [confirmingId, setConfirmingId] = createSignal<string | null>(null);
  const [creating, setCreating] = createSignal(false);
  const [newName, setNewName] = createSignal("");

  const confirming = () => props.zones.find((z) => z.id === confirmingId());

  const reset = () => {
    setConfirmingId(null);
    setCreating(false);
    setNewName("");
  };

  const close = () => {
    reset();
    props.onClose();
  };

  createEffect(() => {
    if (props.open) {
      logger.info("zone_picker_opened", {
        zones: props.zones.length,
        active_id: props.activeId,
      });
    } else {
      logger.info("zone_picker_closed", {});
    }
  });

  return (
    /* Unmount while closed — a closed corvu Drawer keeps its sheet layers
       mounted and swallows every tap on the page underneath. */
    <Show when={props.open}>
    <AdaptiveDialog
      onOpenChange={(open) => {
        if (!open) {
          close();
        }
      }}
      open={props.open}
    >
      <AdaptiveDialogContent class="max-h-[85vh]">
        <Show
          fallback={
            <Show
              fallback={
                <>
                  <div class="flex flex-col gap-1">
                    <h2 class="font-bold font-display text-foreground text-h4">
                      Pilih zona
                    </h2>
                    <p class="text-caption text-muted-foreground">
                      Ketuk zona untuk menerapkan
                    </p>
                  </div>
                  <div class="flex flex-col gap-2 py-2">
                    <For each={props.zones}>
                      {(zone) => (
                        <div class="flex items-center gap-2">
                          <button
                            class="flex flex-1 items-center justify-between rounded-2xl border border-border bg-card p-4 text-left transition-colors duration-150 hover:border-primary/30 hover:bg-primary/5"
                            classList={{
                              "border-primary bg-primary/5":
                                zone.id === props.activeId,
                            }}
                            data-testid={`zone-picker-row-${zone.id}`}
                            onClick={() => {
                              props.onSelect(zone.id);
                              reset();
                              props.onClose();
                            }}
                            type="button"
                          >
                            <span class="font-semibold text-body-sm text-foreground">
                              {zone.name}
                            </span>
                            <Show when={zone.id === props.activeId}>
                              <span class="font-semibold text-caption text-primary">
                                Aktif
                              </span>
                            </Show>
                          </button>
                          <Show when={props.onDelete}>
                            <button
                              aria-label={`Hapus zona ${zone.name}`}
                              class="shrink-0 rounded-xl border border-border bg-card p-3 text-destructive transition-colors hover:bg-destructive/10"
                              onClick={() => setConfirmingId(zone.id)}
                              type="button"
                            >
                              🗑
                            </button>
                          </Show>
                        </div>
                      )}
                    </For>
                    <Show when={props.onCreate}>
                      <button
                        class="rounded-2xl border border-border border-dashed p-4 text-left font-semibold text-body-sm text-primary transition-colors hover:bg-primary/5"
                        data-testid="zone-create-row"
                        onClick={() => setCreating(true)}
                        type="button"
                      >
                        ＋ Zona baru
                      </button>
                    </Show>
                  </div>
                </>
              }
              when={creating()}
            >
              <div class="flex flex-col gap-1">
                <h2 class="font-bold font-display text-foreground text-h4">
                  Zona baru
                </h2>
                <p class="text-caption text-muted-foreground">
                  Satu zona = satu canvas meja
                </p>
              </div>
              <TextField class="py-2" onChange={setNewName} value={newName()}>
                <TextFieldLabel>Nama zona</TextFieldLabel>
                <TextFieldInput
                  onKeyDown={(e: KeyboardEvent) => {
                    if (e.key === "Enter" && newName().trim()) {
                      props.onCreate?.(newName().trim());
                      reset();
                    }
                  }}
                  placeholder="Misal: Indoor"
                />
              </TextField>
              <div class="flex gap-2 pt-1">
                <Button
                  class="flex-1 rounded-2xl"
                  look="outline"
                  onClick={() => setCreating(false)}
                  size="lg"
                  tone="neutral"
                  type="button"
                >
                  Kembali
                </Button>
                <Button
                  class="flex-1 rounded-2xl"
                  data-testid="zone-create-confirm"
                  disabled={!newName().trim()}
                  onClick={() => {
                    logger.info("zone_create_confirmed", {
                      name: newName().trim(),
                    });
                    props.onCreate?.(newName().trim());
                    reset();
                    props.onClose();
                  }}
                  size="lg"
                  type="button"
                >
                  Buat
                </Button>
              </div>
            </Show>
          }
          when={confirming()}
        >
          {(zone) => (
            <>
              <div class="flex flex-col gap-1">
                <h2 class="font-bold font-display text-foreground text-h4">
                  Hapus zona {zone().name}?
                </h2>
                <p class="text-caption text-muted-foreground">
                  <Show
                    fallback="Zona kosong — aman dihapus."
                    when={(zone().tableCount ?? 0) > 0}
                  >
                    {zone().tableCount} meja di zona ini ikut terhapus.
                  </Show>
                </p>
              </div>
              <div class="flex gap-2 py-3">
                <Button
                  class="flex-1 rounded-2xl"
                  look="outline"
                  onClick={() => setConfirmingId(null)}
                  size="lg"
                  tone="neutral"
                  type="button"
                >
                  Batal
                </Button>
                <Button
                  class="flex-1 rounded-2xl"
                  data-testid="zone-delete-confirm"
                  onClick={() => {
                    logger.info("zone_delete_confirmed", {
                      id: zone().id,
                      name: zone().name,
                    });
                    props.onDelete?.(zone().id);
                    setConfirmingId(null);
                    reset();
                    props.onClose();
                  }}
                  size="lg"
                  tone="danger"
                  type="button"
                >
                  Hapus
                </Button>
              </div>
            </>
          )}
        </Show>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
    </Show>
  );
}
