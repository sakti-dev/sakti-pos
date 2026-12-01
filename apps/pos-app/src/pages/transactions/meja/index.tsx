import { useNavigate } from "@solidjs/router";
import { createResource, createSignal, For, type JSX, Show } from "solid-js";
import { FloorPlanBoard } from "~/components/dining/floor-plan-board";
import { SubPageShell } from "~/components/layout/sub-page-shell/sub-page-shell";
import {
  type DiningTab,
  getTabsForTable,
  listDiningTables,
  setBillRequested,
} from "~/db/dining";
import { abandonDraft, continueDraft } from "~/lib/sales/sale-session";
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

  const loadTabs = (tableId: string) => {
    void getTabsForTable(tableId).then(setTabs);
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

  const continueTab = (orderId: string) => {
    void continueDraft(orderId).then(() => {
      navigate("/transactions/cash-register");
    });
  };

  const payTab = (orderId: string) => {
    void continueDraft(orderId).then(() => {
      navigate("/transactions/payment");
    });
  };

  const toggleBill = (tab: DiningTab) => {
    void setBillRequested(tab.orderId, !tab.billRequested).then(() => {
      refreshTabs();
    });
  };

  return (
    <SubPageShell backHref="/transactions" title="Meja">
      <div class="flex h-full min-h-0 flex-1 flex-col pt-3">
        <FloorPlanBoard mode="board" onPick={openTable} />
      </div>

      <Show when={tabsOpen()}>
        <div class="fixed inset-0 z-50 flex items-end bg-black/40 lg:items-center lg:justify-center">
          <div class="flex max-h-[70vh] w-full flex-col gap-3 rounded-t-3xl bg-card p-4 lg:max-w-md lg:rounded-3xl">
            <div class="flex items-center justify-between">
              <h2 class="font-bold font-display text-foreground text-h5">
                {activeTableId() ? tableLabel(activeTableId()!) : ""}
              </h2>
              <button
                aria-label="Tutup"
                class="rounded-full p-1.5 text-muted-foreground hover:bg-muted"
                onClick={() => setTabsOpen(false)}
                type="button"
              >
                ✕
              </button>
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
                        <Show when={tab.billRequested}>
                          <span class="shrink-0 rounded-full bg-destructive/10 px-2 py-0.5 font-semibold text-caption-sm text-destructive">
                            Minta bill
                          </span>
                        </Show>
                      </div>
                      <p class="text-caption text-muted-foreground">
                        {formatRupiah(tab.totalMinorUnits / 100)}
                      </p>
                      <div class="mt-2 flex flex-wrap gap-2">
                        <button
                          class="rounded-lg border border-border px-3 py-1.5 font-semibold text-caption-sm"
                          onClick={() => continueTab(tab.orderId)}
                          type="button"
                        >
                          Lanjutkan
                        </button>
                        <button
                          class="rounded-lg bg-primary px-3 py-1.5 font-semibold text-caption-sm text-primary-foreground"
                          onClick={() => payTab(tab.orderId)}
                          type="button"
                        >
                          Bayar
                        </button>
                        <button
                          class="rounded-lg border border-border px-3 py-1.5 font-semibold text-caption-sm text-muted-foreground"
                          onClick={() => toggleBill(tab)}
                          type="button"
                        >
                          {tab.billRequested
                            ? "Batalkan minta bill"
                            : "Minta bill"}
                        </button>
                        <button
                          class="rounded-lg px-3 py-1.5 font-semibold text-caption-sm text-destructive"
                          onClick={() => {
                            void abandonDraft(tab.orderId).then(refreshTabs);
                          }}
                          type="button"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  )}
                </For>
              </div>
            </Show>
          </div>
        </div>
      </Show>
    </SubPageShell>
  );
}

export default DiningBoardPage;
