import { createSignal, For, Show } from "solid-js";
import {
  AdaptiveDialog,
  AdaptiveDialogContent,
  AdaptiveDialogDescription,
  AdaptiveDialogHeader,
  AdaptiveDialogTitle,
} from "~/components/ui/adaptive-dialog";
import { Button } from "~/components/ui/button";
import {
  clearPrinterRole,
  getSavedPrinters,
  listPairedPrinters,
  type PairedPrinter,
  type PrinterRole,
  requestBluetoothPermission,
  savePrinterForRole,
  testPrinter,
} from "~/lib/hardware/printer";
import { createLogger } from "~/lib/utils";
import { CardDesc, CardTitle, SectionCard } from "./primitives";

const log = createLogger({ domain: "PRINTER", module: "devices" });

/** Mode options inside the add-device dialog. Extensible: a scanner mode
    slots in here once scanner hardware support lands. */
const ROLE_OPTIONS: readonly {
  readonly desc: string;
  readonly role: PrinterRole;
  readonly title: string;
}[] = [
  {
    desc: "Cetak struk pembayaran untuk pelanggan",
    role: "receipt",
    title: "Printer Struk",
  },
  {
    desc: "Cetak tiket pesanan untuk dapur",
    role: "kitchen",
    title: "Printer Dapur",
  },
];

/**
 * Perangkat — thermal-printer management with two roles (struk pembayaran
 * and dapur). One entry point: Tambah Perangkat opens an adaptive dialog
 * containing the form (pick a mode, then a paired device — test-printed
 * before it saves). Assignments are device-local, never synced.
 */
export function SectionDevices() {
  const [saved, setSaved] = createSignal(getSavedPrinters());
  const [dialogOpen, setDialogOpen] = createSignal(false);
  const [role, setRole] = createSignal<PrinterRole>("receipt");
  const [printers, setPrinters] = createSignal<PairedPrinter[]>([]);
  const [loading, setLoading] = createSignal(false);
  const [listError, setListError] = createSignal("");
  const [testingAddress, setTestingAddress] = createSignal("");
  const [busy, setBusy] = createSignal(false);

  /** Opens the dialog — device list loads immediately; the radio just picks
      which role a tapped device is assigned to. */
  const openDialog = (preset?: PrinterRole) => {
    if (preset) {
      setRole(preset);
    }
    setDialogOpen(true);
    void loadPrinters();
  };

  const loadPrinters = async () => {
    setListError("");
    setLoading(true);
    try {
      await requestBluetoothPermission();
      const list = await listPairedPrinters();
      setPrinters(list);
      log.info("list_loaded", { count: list.length });
    } catch (error) {
      setListError(String(error));
      log.warn("list_failed", { error: String(error) });
    } finally {
      setLoading(false);
    }
  };

  const pick = (printer: PairedPrinter) => {
    setBusy(true);
    setTestingAddress(printer.address);
    (async () => {
      try {
        await testPrinter(printer.address);
        savePrinterForRole(role(), printer);
        setSaved(getSavedPrinters());
        setDialogOpen(false);
        log.info("selected", {
          address: printer.address,
          name: printer.name,
          role: role(),
        });
      } catch (error) {
        log.warn("test_failed", {
          address: printer.address,
          error: String(error),
        });
      } finally {
        setBusy(false);
        setTestingAddress("");
      }
    })();
  };

  const testRole = (target: PrinterRole) => {
    const printer = saved()[target];
    if (!printer) {
      return;
    }
    setBusy(true);
    (async () => {
      try {
        await testPrinter(printer.address);
        log.info("test_printed", { address: printer.address, role: target });
      } catch (error) {
        log.warn("test_failed", {
          address: printer.address,
          error: String(error),
        });
      } finally {
        setBusy(false);
      }
    })();
  };

  const remove = (target: PrinterRole) => {
    const printer = saved()[target];
    clearPrinterRole(target);
    setSaved(getSavedPrinters());
    if (printer) {
      log.info("removed", { address: printer.address, role: target });
    }
  };

  return (
    <SectionCard>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>Perangkat</CardTitle>
          <CardDesc>
            Pilih printer Bluetooth per peran — tersimpan di perangkat ini.
          </CardDesc>
        </div>
        <Button
          data-testid="add-device"
          look="outline"
          onClick={() => openDialog()}
          tone="neutral"
          type="button"
        >
          <svg
            aria-hidden="true"
            class="h-4 w-4"
            fill="none"
            stroke="currentColor"
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2"
            viewBox="0 0 24 24"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
          Tambah Perangkat
        </Button>
      </div>

      <div class="flex flex-col gap-2" data-testid="device-list">
        <For each={ROLE_OPTIONS}>
          {(option) => (
            <div
              class="flex items-center gap-3.5 rounded-xl border border-border bg-muted p-4"
              data-testid={`printer-slot-${option.role}`}
            >
              <div class="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-xl bg-accent/10 text-primary dark:text-accent">
                <svg
                  aria-hidden="true"
                  class="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  viewBox="0 0 24 24"
                >
                  <path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                  <rect height="8" width="12" x="6" y="14" />
                </svg>
              </div>
              <div class="min-w-0 flex-1">
                <div class="font-semibold text-body-sm text-foreground">
                  {option.title}
                </div>
                <Show
                  fallback={
                    <div
                      class="mt-0.5 text-caption text-muted-foreground"
                      data-testid={`printer-empty-${option.role}`}
                    >
                      Belum ada printer — tekan Tambah Perangkat
                    </div>
                  }
                  when={saved()[option.role]}
                >
                  {(printer) => (
                    <div class="mt-0.5 truncate text-caption text-muted-foreground">
                      {printer().name} · {printer().address}
                    </div>
                  )}
                </Show>
              </div>
              <div class="flex shrink-0 items-center gap-2">
                <Show when={saved()[option.role]}>
                  <Button
                    data-testid={`test-printer-${option.role}`}
                    disabled={busy()}
                    look="outline"
                    onClick={() => testRole(option.role)}
                    size="sm"
                    type="button"
                  >
                    Tes
                  </Button>
                  <Button
                    data-testid={`remove-printer-${option.role}`}
                    disabled={busy()}
                    look="outline"
                    onClick={() => remove(option.role)}
                    size="sm"
                    tone="danger"
                    type="button"
                  >
                    Hapus
                  </Button>
                </Show>
                <Button
                  data-testid={`change-printer-${option.role}`}
                  disabled={busy()}
                  look="ghost"
                  onClick={() => openDialog(option.role)}
                  size="sm"
                  tone="neutral"
                  type="button"
                >
                  {saved()[option.role] ? "Ganti" : "Pilih"}
                </Button>
              </div>
            </div>
          )}
        </For>
      </div>

      {/* Add / change device — form inside the adaptive dialog */}
      <AdaptiveDialog
        onOpenChange={(open) => {
          if (!open) {
            setDialogOpen(false);
          }
        }}
        open={dialogOpen()}
      >
        <AdaptiveDialogContent class="max-w-md">
          <AdaptiveDialogHeader>
            <AdaptiveDialogTitle>Tambah Perangkat</AdaptiveDialogTitle>
            <AdaptiveDialogDescription>
              Pilih mode perangkat, lalu pilih printer Bluetooth yang sudah
              di-pairing. Memilih akan mencetak halaman tes.
            </AdaptiveDialogDescription>
          </AdaptiveDialogHeader>

          <div class="flex flex-col gap-4 px-4 pb-4">
            <div class="flex flex-col gap-4 px-4 pb-4">
              {/* Radio — which role a tapped device is assigned to */}
              <div
                aria-label="Mode perangkat"
                class="flex flex-col gap-2"
                data-testid="mode-options"
                role="radiogroup"
              >
                <For each={ROLE_OPTIONS}>
                  {(option) => (
                    <button
                      aria-checked={role() === option.role}
                      class={`flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition-colors ${
                        role() === option.role
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-muted"
                      }`}
                      data-testid={`mode-${option.role}`}
                      onClick={() => setRole(option.role)}
                      role="radio"
                      type="button"
                    >
                      <span
                        class={`grid size-5 shrink-0 place-items-center rounded-full border-2 ${
                          role() === option.role
                            ? "border-primary"
                            : "border-border"
                        }`}
                      >
                        <Show when={role() === option.role}>
                          <span class="size-2.5 rounded-full bg-primary" />
                        </Show>
                      </span>
                      <span>
                        <span class="block font-medium text-body-sm text-foreground">
                          {option.title}
                        </span>
                        <span class="block text-caption text-muted-foreground">
                          {option.desc}
                        </span>
                      </span>
                    </button>
                  )}
                </For>
              </div>

              {/* Connected devices — assign to the selected mode */}
              <div class="flex flex-col gap-2">
                <p class="font-semibold text-caption-sm text-muted-foreground uppercase">
                  Perangkat Terhubung
                </p>
                <Show
                  fallback={
                    <p class="text-muted-foreground text-sm">Memuat…</p>
                  }
                  when={!loading()}
                >
                  <Show
                    fallback={
                      <p
                        class="text-muted-foreground text-sm"
                        data-testid="printer-list-empty"
                      >
                        {listError() ||
                          "Tidak ada printer Bluetooth yang ter-pairing. Pairing dulu di pengaturan Bluetooth perangkat."}
                      </p>
                    }
                    when={printers().length > 0}
                  >
                    <div
                      class="flex flex-col gap-2"
                      data-testid="printer-options"
                    >
                      <For each={printers()}>
                        {(printer) => (
                          <div class="flex items-center justify-between gap-2 rounded-xl border border-border p-3">
                            <div class="min-w-0">
                              <div class="truncate font-medium text-sm">
                                {printer.name}
                              </div>
                              <div class="text-muted-foreground text-xs">
                                {printer.address}
                              </div>
                            </div>
                            <Button
                              data-testid={`pick-printer-${printer.address}`}
                              disabled={busy()}
                              onClick={() => pick(printer)}
                              size="sm"
                              type="button"
                            >
                              {testingAddress() === printer.address && busy()
                                ? "Mencetak…"
                                : "Tes & Pilih"}
                            </Button>
                          </div>
                        )}
                      </For>
                    </div>
                  </Show>
                </Show>
              </div>
            </div>
          </div>
        </AdaptiveDialogContent>
      </AdaptiveDialog>
    </SectionCard>
  );
}
