import { useNavigate } from "@solidjs/router";
import { createResource, createSignal, For, type JSX, Show } from "solid-js";
import { toast } from "solid-sonner";
import { FloorPlanBoard } from "~/components/dining/floor-plan-board";
import { SubPageShell } from "~/components/layout/sub-page-shell/sub-page-shell";
import {
  AdaptiveDialog,
  AdaptiveDialogContent,
} from "~/components/ui/adaptive-dialog";
import { type DiningTab, getTabsForTable, listDiningTables } from "~/db/dining";
import { getOrderEntry } from "~/db/orders";
import { formatPrecheckText } from "~/lib/hardware/precheck-print";
import { getSavedPrinters, printReceipt } from "~/lib/hardware/printer";
import { abandonDraft, continueDraft } from "~/lib/sales/sale-session";
import { createLogger } from "~/lib/utils";

const precheckLogger = createLogger({
  domain: "PRINTER",
  module: "precheck",
});

import { formatRupiah } from "~/lib/utils";

/** The operational board (Transaksi → "Lihat Meja"): tap a table to see
    its held tabs and act — continue (edit), pay now, toggle "minta bill",
    or abandon. Statuses are derived; nothing to reset manually. */
export function DiningBoardPage(): JSX.Element {
  const navigate = useNavigate();
  const [tables] = createResource(listDiningTables);
  const [activeTableId, setActiveTableId] = createSignal<string | null>(null);
  const [tabs, setTabs] = createSignal<readonly DiningTab[]>([]);
  const [tabsOpen, setTabsOpen] = createSignal(false);

  const tableLabel = (tableId: string): string =>
    tables()?.find((t) => t.id === tableId)?.label ?? tableId;

  const loadTabs = (tableId: string): void => {
    getTabsForTable(tableId)
      .then(setTabs)
      .catch(() => undefined);
  };

  const openTable = (tableId: string) => {
    setActiveTableId(tableId);
    loadTabs(tableId);
    setTabsOpen(true);
  };

  const refreshTabs = () => {
    const tableId = activeTableId();
    if (tableId) {
      loadTabs(tableId);
    }
    setTabsOpen(false);
  };

  const continueTab = (orderId: string): void => {
    continueDraft(orderId)
      .then(() => navigate("/transactions/cash-register"))
      .catch(() => undefined);
  };

  const [printingId, setPrintingId] = createSignal("");
  const [confirmingId, setConfirmingId] = createSignal("");

  const printTab = (tab: DiningTab): void => {
    const printer = getSavedPrinters().receipt;
    if (!printer) {
      toast.error("Belum ada printer struk — atur di Pengaturan → Perangkat");
      return;
    }
    (async () => {
      setPrintingId(tab.orderId);
      const entry = await getOrderEntry(tab.orderId);
      if (!entry) {
        toast.error("Pesanan tidak ditemukan");
        return;
      }
      const rows = entry.items.map((item) => ({
        label:
          [item.productName, item.variantName].filter(Boolean).join(" — ") +
          (item.modifierLabels.length > 0
            ? ` (${item.modifierLabels.join(", ")})`
            : ""),
        qty: item.quantity,
        subtotalMinorUnits: item.subtotalMinorUnits,
      }));
      await printReceipt(
        printer.address,
        formatPrecheckText({
          tableName: tableLabel(activeTableId()!) ?? "-",
          label: entry.order.orderNumber,
          items: rows,
        })
      );
      precheckLogger.info("precheck_printed", {
        order_id: tab.orderId,
        items: rows.length,
      });
      toast.success("Bill tercetak");
    })()
      .catch((error) => {
        precheckLogger.warn("precheck_print_failed", {
          order_id: tab.orderId,
          reason: String(error),
        });
        toast.error("Gagal mencetak — pastikan printer menyala");
      })
      .finally(() => {
        setPrintingId("");
      });
  };

  return (
    <SubPageShell backHref="/transactions" title="Meja">
      <div class="flex h-full min-h-0 flex-1 flex-col pt-3">
        <FloorPlanBoard mode="board" onPick={openTable} />
      </div>

      <AdaptiveDialog
        onOpenChange={(open) => {
          if (!open) {
            setTabsOpen(false);
          }
        }}
        open={tabsOpen()}
      >
        <AdaptiveDialogContent class="max-h-[85vh]">
          <div class="flex items-center justify-between">
            <h2 class="font-bold font-display text-foreground text-h5">
              {activeTableId() ? tableLabel(activeTableId()!) : ""}
            </h2>
          </div>
          <Show
            fallback={
              <p class="text-body-sm text-muted-foreground">
                Meja kosong — tidak ada pesanan tertahan.
              </p>
            }
            when={tabs().length > 0}
          >
            <div class="scrollbar-none flex flex-col gap-2 overflow-y-auto">
              <For each={tabs()}>
                {(tab) => (
                  <div class="rounded-xl border border-border p-3">
                    <div class="flex items-center justify-between gap-2">
                      <span class="truncate font-semibold text-body-sm text-foreground">
                        {tab.label}
                      </span>
                    </div>
                    <p class="text-caption text-muted-foreground">
                      {formatRupiah(tab.totalMinorUnits / 100)}
                    </p>
                    {confirmingId() === tab.orderId ? (
                      <div class="mt-2 flex flex-col gap-2">
                        <div
                          class="flex items-start gap-2 rounded-lg border border-danger/60 bg-danger/10 px-3 py-2"
                          data-testid="cancel-warning"
                        >
                          <span class="text-danger">⚠</span>
                          <span class="text-caption-sm text-danger leading-relaxed">
                            Batalkan pesanan{" "}
                            <b class="text-foreground">{tab.label}</b>? Draft
                            dihapus permanen dan tidak bisa dikembalikan.
                          </span>
                        </div>
                        <div class="flex items-stretch gap-2">
                          <button
                            class="flex-1 rounded-lg bg-danger px-3 py-2 font-semibold text-body-sm text-danger-foreground"
                            onClick={() => {
                              setConfirmingId("");
                              abandonDraft(tab.orderId)
                                .then(refreshTabs)
                                .catch(() => undefined);
                            }}
                            type="button"
                          >
                            Ya, batalkan
                          </button>
                          <button
                            class="flex-1 rounded-lg border border-border px-3 py-2 font-semibold text-body-sm text-foreground"
                            onClick={() => setConfirmingId("")}
                            type="button"
                          >
                            Kembali
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div class="mt-2 flex items-stretch gap-2">
                        <button
                          class="flex-1 rounded-lg bg-primary px-3 py-2 font-semibold text-body-sm text-primary-foreground"
                          onClick={() => continueTab(tab.orderId)}
                          type="button"
                        >
                          Proses
                        </button>
                        <button
                          class="flex-1 rounded-lg border border-border px-3 py-2 font-semibold text-body-sm text-foreground"
                          disabled={printingId() === tab.orderId}
                          onClick={() => printTab(tab)}
                          type="button"
                        >
                          {printingId() === tab.orderId
                            ? "Mencetak…"
                            : "Print bill"}
                        </button>
                        <button
                          class="flex-1 rounded-lg border border-danger/60 px-3 py-2 font-semibold text-body-sm text-danger"
                          onClick={() => setConfirmingId(tab.orderId)}
                          type="button"
                        >
                          Batalkan
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </For>
            </div>
          </Show>
        </AdaptiveDialogContent>
      </AdaptiveDialog>
    </SubPageShell>
  );
}

export default DiningBoardPage;
