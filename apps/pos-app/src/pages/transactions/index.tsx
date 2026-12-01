import { A, useNavigate } from "@solidjs/router";
import dayjs from "dayjs";
import { createResource, createSignal, For, Show } from "solid-js";
import { toast } from "solid-sonner";
import {
  BanknoteIcon,
  ChevronDownIcon,
  QrCodeIcon,
  WalletIcon,
} from "~/assets";
import { Numpad, PinDots } from "~/components/pin";
import { SearchBar } from "~/components/search-bar";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";
import { FadeIn } from "~/components/ui/fade-in";
import { listDiningTables } from "~/db/dining";
import { cancelOrder, fulfillOrder, listRecentOrderEntries } from "~/db/orders";
import { getStaff, verifySupervisorPin } from "~/db/staff";
import { ROLE_PERMISSIONS } from "~/lib/auth/roles";
import { currentUser, currentUserRole } from "~/lib/auth/session";
import { continueDraft } from "~/lib/sales/sale-session";
import { useOrientation } from "~/lib/ui/use-orientation";
import { createLogger, formatItems, formatRupiah } from "~/lib/utils";

const METHOD_META: Record<
  string,
  { Icon: typeof BanknoteIcon; label: string }
> = {
  cash: { Icon: BanknoteIcon, label: "Tunai" },
  qris: { Icon: QrCodeIcon, label: "QRIS" },
  qris_static: { Icon: QrCodeIcon, label: "QRIS" },
};

const cancelLogger = createLogger({
  domain: "POS",
  module: "order-cancel",
});

const fulfillLogger = createLogger({
  domain: "POS",
  module: "order-fulfill",
});

const STATUS_FILTERS = [
  { label: "Semua", value: "all" },
  { label: "Draft", value: "draft" },
  { label: "Belum dibuat", value: "preparing" },
  { label: "Selesai", value: "completed" },
  { label: "Dibatalkan", value: "cancelled" },
] as const;

type StatusFilter = (typeof STATUS_FILTERS)[number]["value"];

export default function Transactions() {
  const navigate = useNavigate();
  const isPortrait = useOrientation();
  const enable = () => !isPortrait();
  const [search, setSearch] = createSignal("");
  const me = currentUser();
  const role = currentUserRole() ?? "cashier";

  const [entries, { refetch }] = createResource(() => listRecentOrderEntries());
  const [tables] = createResource(listDiningTables);
  const tableLabel = (tableId: string | null): string | null =>
    tableId ? (tables()?.find((t) => t.id === tableId)?.label ?? null) : null;
  const [staffNames, setStaffNames] = createSignal<Record<string, string>>({});

  createResource(async () => {
    const rows = await getStaff();
    const map: Record<string, string> = {};
    for (const row of rows) {
      map[row.id] = row.name;
    }
    setStaffNames(map);
    return map;
  });

  const [cancelTarget, setCancelTarget] = createSignal<{
    id: string;
    orderNumber: string;
  } | null>(null);
  const [approvalPin, setApprovalPin] = createSignal("");
  const [approvalError, setApprovalError] = createSignal("");
  const [cancelling, setCancelling] = createSignal(false);
  const [statusFilter, setStatusFilter] = createSignal<StatusFilter>("all");
  const [fulfillingId, setFulfillingId] = createSignal("");
  /** Accordion: one expanded card at a time ("" = none). */
  const [expandedId, setExpandedId] = createSignal("");

  const fulfill = async (order: {
    readonly id: string;
    readonly orderNumber: string;
  }): Promise<void> => {
    if (!me || fulfillingId()) {
      return;
    }
    setFulfillingId(order.id);
    try {
      await fulfillOrder({
        fulfilledByStaffId: me.id,
        orderId: order.id,
      });
      fulfillLogger.info("order_fulfilled", { order_id: order.id });
      toast.success(`${order.orderNumber} selesai`);
      await refetch();
    } catch (error) {
      fulfillLogger.warn("order_fulfill_failed", {
        error: String(error),
        order_id: order.id,
      });
      toast.error("Gagal menandai pesanan selesai");
    } finally {
      setFulfillingId("");
    }
  };

  const cancelPolicy = () => ROLE_PERMISSIONS.cancelOrder(role);
  const approverName = (id: string | null | undefined): string | null =>
    id ? (staffNames()[id] ?? null) : null;

  const filtered = () => {
    const q = search().toLowerCase();
    return (entries() ?? []).filter((e) => {
      if (statusFilter() !== "all" && e.order.status !== statusFilter()) {
        return false;
      }
      if (!q) {
        return true;
      }
      if (e.order.customerName?.toLowerCase().includes(q)) {
        return true;
      }
      const label = tableLabel(e.order.tableId);
      if (label?.toLowerCase().includes(q)) {
        return true;
      }
      return (
        e.order.orderNumber.toLowerCase().includes(q) ||
        e.items.some((i) => i.productName.toLowerCase().includes(q))
      );
    });
  };

  function requestCancel(order: { id: string; orderNumber: string }) {
    if (cancelPolicy() !== "needs-approval" && cancelPolicy() !== "direct") {
      return;
    }
    setApprovalPin("");
    setApprovalError("");
    setCancelTarget(order);
  }

  async function confirmCancel() {
    const target = cancelTarget();
    if (!(target && me)) {
      return;
    }
    setCancelling(true);
    try {
      let approvedBy: string | null = null;
      if (cancelPolicy() === "needs-approval") {
        const approver = await verifySupervisorPin(approvalPin());
        if (!approver) {
          setApprovalError("PIN supervisor tidak valid");
          return;
        }
        approvedBy = approver.id;
      }

      await cancelOrder({
        orderId: target.id,
        cancelledByStaffId: me.id,
        approvedByStaffId: approvedBy,
      });
      cancelLogger.info("order_cancelled", {
        approved_by: approvedBy,
        cancelled_by: me.id,
        order_id: target.id,
      });
      toast.success(`${target.orderNumber} dibatalkan`);
      setCancelTarget(null);
      await refetch();
    } catch (err) {
      cancelLogger.error("order_cancel_failed", err, {
        order_id: target.id,
      });
      toast.error(err instanceof Error ? err.message : "Gagal membatalkan");
    } finally {
      setCancelling(false);
    }
  }

  function approvalAddDigit(d: string) {
    if (approvalPin().length >= 6) {
      return;
    }
    setApprovalPin(approvalPin() + d);
  }

  function approvalRemoveDigit() {
    setApprovalPin(approvalPin().slice(0, -1));
  }

  return (
    <div
      class="flex flex-1 flex-col overflow-hidden"
      data-ssgoi-transition="/transactions"
    >
      {/* Header bar */}
      <FadeIn
        class="flex shrink-0 items-center justify-between gap-3 px-gutter pt-5 pb-3 lg:px-6"
        duration={0.35}
        enable={enable()}
        y={-8}
      >
        <h1 class="font-bold font-display text-foreground text-heading-sm">
          Transaksi
        </h1>
      </FadeIn>

      {/* Action row: table board + wallet sit together under the title —
          two half-width cards that stay balanced on phone and tablet. */}
      <FadeIn
        class="flex shrink-0 gap-2 px-gutter pb-3 lg:px-6"
        delay={0.03}
        duration={0.35}
        enable={enable()}
        y={8}
      >
        <Show when={(tables()?.length ?? 0) > 0}>
          <button
            class="flex flex-1 items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 transition-colors hover:border-primary/30"
            data-testid="view-tables"
            onClick={() => navigate("/transactions/meja")}
            type="button"
          >
            <span class="font-semibold text-body-sm text-foreground">
              Lihat Meja
            </span>
            <span class="font-semibold text-caption text-primary">
              Buka papan →
            </span>
          </button>
        </Show>
        <A
          class="flex flex-1 items-center justify-between gap-2 rounded-xl border border-border bg-card px-3.5 py-2.5 transition-colors hover:border-primary/30"
          data-testid="wallet-button"
          href="/transactions/dompet"
        >
          <span class="flex items-center gap-1.5 font-semibold text-body-sm text-foreground">
            <WalletIcon class="h-4 w-4" /> Dompet
          </span>
          <span class="font-semibold text-caption text-primary">Buka →</span>
        </A>
      </FadeIn>

      {/* Search + status filter row */}
      <FadeIn
        class="flex shrink-0 flex-col gap-3 px-gutter pb-3 lg:px-6"
        delay={0.05}
        duration={0.4}
        enable={enable()}
        y={8}
      >
        <SearchBar
          onInput={setSearch}
          placeholder="Cari nomor atau item transaksi..."
          value={search()}
        />
        <div
          class="scrollbar-none flex gap-2 overflow-x-auto"
          data-testid="status-filter"
        >
          <For each={STATUS_FILTERS}>
            {(f) => (
              <button
                class={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 font-medium text-caption-sm transition-colors ${
                  statusFilter() === f.value
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
                data-testid={`status-filter-${f.value}`}
                onClick={() => setStatusFilter(f.value)}
                type="button"
              >
                {f.label}
              </button>
            )}
          </For>
        </div>
      </FadeIn>

      {/* Transaction list */}
      <div class="scrollbar-none flex flex-1 flex-col gap-2 overflow-y-auto px-gutter pb-28 lg:px-6 lg:pb-24">
        <Show
          fallback={
            <div class="flex flex-1 flex-col items-center justify-center gap-2 py-20 text-center">
              <p class="text-faint-foreground text-sm">
                {entries.loading ? "Memuat transaksi…" : "Belum ada transaksi"}
              </p>
              <Show when={!entries.loading && (entries() ?? []).length === 0}>
                <A
                  class="font-medium text-body-sm text-primary underline underline-offset-4"
                  href="/transactions/cash-register"
                >
                  Mulai transaksi baru
                </A>
              </Show>
            </div>
          }
          when={filtered().length > 0}
        >
          <For each={filtered()}>
            {(entry, i) => {
              const meta =
                METHOD_META[entry.order.paymentMethod ?? ""] ??
                METHOD_META.cash;
              const isCancelled = entry.order.status === "cancelled";
              const isDraft = entry.order.status === "draft";
              const approver = approverName(entry.order.approvedByStaffId);
              const expanded = () => expandedId() === entry.order.id;
              const toggle = () =>
                setExpandedId(expanded() ? "" : entry.order.id);
              return (
                <FadeIn
                  class="flex flex-col rounded-2xl border bg-card shadow-card"
                  delay={0.1 + i() * 0.03}
                  duration={0.35}
                  enable={enable()}
                  y={12}
                >
                  {/* Clickable header */}
                  <div
                    aria-expanded={expanded()}
                    class="flex cursor-pointer select-none items-start gap-3 p-4"
                    data-testid={`tx-card-${entry.order.id}`}
                    onClick={() => toggle()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggle();
                      }
                    }}
                    role="button"
                    tabIndex={0}
                  >
                    {/* Icon */}
                    <div
                      class={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                        isCancelled
                          ? "bg-danger/10"
                          : "bg-accent/10 dark:bg-accent"
                      }`}
                    >
                      <meta.Icon
                        class={`h-5 w-5 ${isCancelled ? "text-danger" : "text-primary"}`}
                      />
                    </div>

                    {/* Body */}
                    <div class="flex min-w-0 flex-1 flex-col gap-1">
                      <div class="flex items-center justify-between gap-2">
                        <span
                          class={`truncate font-semibold text-sm ${
                            isCancelled
                              ? "text-faint-foreground line-through"
                              : "text-foreground"
                          }`}
                        >
                          {entry.order.orderNumber}
                        </span>
                        <span class="flex shrink-0 items-center gap-2">
                          <span
                            class={`font-semibold text-sm ${
                              isCancelled
                                ? "text-faint-foreground line-through"
                                : "text-foreground"
                            }`}
                          >
                            {formatRupiah(entry.order.totalMinorUnits / 100)}
                          </span>
                          <ChevronDownIcon
                            class={`h-4 w-4 text-muted-foreground transition-transform duration-200 ${
                              expanded() ? "rotate-180" : ""
                            }`}
                          />
                        </span>
                      </div>
                      <div class="flex items-center justify-between gap-2">
                        <span class="truncate text-faint-foreground text-xs">
                          {formatItems(entry.items.map((i) => i.productName))} ·{" "}
                          {dayjs(entry.order.createdAt).format("HH:mm")}
                          <Show when={tableLabel(entry.order.tableId)}>
                            {" · "}
                            <span class="font-medium text-muted-foreground">
                              {tableLabel(entry.order.tableId)}
                            </span>
                          </Show>
                          <Show when={entry.order.customerName}>
                            {" · "}
                            <span class="font-medium text-muted-foreground">
                              {entry.order.customerName}
                            </span>
                          </Show>
                        </span>
                        <span class="flex shrink-0 items-center gap-1.5">
                          <Show when={entry.order.status === "preparing"}>
                            <span
                              class="rounded-full bg-amber-100 px-2.5 py-0.5 font-medium text-amber-800 text-caption-sm dark:bg-amber-950 dark:text-amber-200"
                              data-testid={`preparing-badge-${entry.order.id}`}
                            >
                              Belum dibuat
                            </span>
                          </Show>
                          <span
                            class={`rounded-full px-2.5 py-0.5 font-medium text-caption-sm ${
                              isCancelled
                                ? "bg-danger/10 text-danger"
                                : isDraft
                                  ? "bg-muted text-muted-foreground"
                                  : "bg-accent/10 text-primary dark:bg-accent dark:text-primary"
                            }`}
                          >
                            {isCancelled
                              ? "Dibatalkan"
                              : isDraft
                                ? "Belum Bayar"
                                : meta.label}
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Expanded detail — items as a table */}
                  <Show when={expanded()}>
                    <div
                      class="border-border border-t px-4 pt-3 pb-1"
                      data-testid={`detail-${entry.order.id}`}
                    >
                      <div class="overflow-x-auto rounded-xl border border-border">
                        <table class="w-full min-w-max border-collapse text-sm">
                          <thead>
                            <tr class="border-border border-b text-left text-muted-foreground text-xs">
                              <th class="px-3 py-2 font-medium">Item</th>
                              <th class="px-3 py-2 text-right font-medium">
                                Qty
                              </th>
                              {/* Unit price is redundant on narrow screens —
                                  subtotal carries the math. */}
                              <th class="hidden px-3 py-2 text-right font-medium sm:table-cell">
                                Harga
                              </th>
                              <th class="px-3 py-2 text-right font-medium">
                                Subtotal
                              </th>
                            </tr>
                          </thead>
                          <tbody class="divide-y divide-border">
                            <For each={entry.items}>
                              {(item) => (
                                <tr>
                                  <td class="whitespace-nowrap px-3 py-2">
                                    {item.productName}
                                  </td>
                                  <td class="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                                    {item.quantity}
                                  </td>
                                  <td class="hidden whitespace-nowrap px-3 py-2 text-right tabular-nums sm:table-cell">
                                    {formatRupiah(
                                      item.unitPriceMinorUnits / 100
                                    )}
                                  </td>
                                  <td class="whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums">
                                    {formatRupiah(
                                      item.subtotalMinorUnits / 100
                                    )}
                                  </td>
                                </tr>
                              )}
                            </For>
                          </tbody>
                        </table>
                      </div>
                      <p class="py-2 text-muted-foreground text-xs">
                        Bayar{" "}
                        {formatRupiah(
                          (entry.order.amountPaidMinorUnits ??
                            entry.order.totalMinorUnits) / 100
                        )}
                        <Show
                          when={(entry.order.changeAmountMinorUnits ?? 0) > 0}
                        >
                          {" "}
                          · kembali{" "}
                          {formatRupiah(
                            (entry.order.changeAmountMinorUnits ?? 0) / 100
                          )}
                        </Show>
                      </p>
                      <Show
                        when={
                          entry.order.staffId != null &&
                          (staffNames()[entry.order.staffId] ?? null)
                        }
                      >
                        <p class="pb-2 text-muted-foreground text-xs">
                          Diproses oleh {staffNames()[entry.order.staffId!]}
                        </p>
                      </Show>
                    </div>
                  </Show>

                  {/* Actions — always visible, never part of the toggle */}
                  <div class="flex items-center gap-2 px-4 pb-4">
                    <Show when={isDraft}>
                      <Button
                        data-testid={`process-draft-${entry.order.id}`}
                        look="outline"
                        onClick={() => {
                          void continueDraft(entry.order.id)
                            .then(() => navigate("/transactions/cash-register"))
                            .catch((error: unknown) =>
                              toast.error(String(error))
                            );
                        }}
                        size="sm"
                        tone="neutral"
                        type="button"
                      >
                        Proses
                      </Button>
                    </Show>
                    <Show when={isCancelled}>
                      <div class="text-caption text-faint-foreground">
                        Dibatalkan oleh{" "}
                        {approverName(entry.order.cancelledByStaffId) ?? "—"}
                        <Show when={approver}> · Disetujui {approver}</Show>
                      </div>
                    </Show>
                    <Show when={!isCancelled && me}>
                      <>
                        <Show when={entry.order.status === "preparing"}>
                          <Button
                            data-testid={`fulfill-${entry.order.id}`}
                            disabled={fulfillingId() === entry.order.id}
                            onClick={() => {
                              void fulfill({
                                id: entry.order.id,
                                orderNumber: entry.order.orderNumber,
                              });
                            }}
                            size="sm"
                            type="button"
                          >
                            {fulfillingId() === entry.order.id
                              ? "Menyimpan…"
                              : "Selesaikan"}
                          </Button>
                        </Show>
                        <Button
                          class="ml-auto"
                          disabled={cancelling()}
                          look="ghost"
                          onClick={() =>
                            requestCancel({
                              id: entry.order.id,
                              orderNumber: entry.order.orderNumber,
                            })
                          }
                          size="sm"
                          tone="neutral"
                          type="button"
                        >
                          Batalkan
                        </Button>
                      </>
                    </Show>
                  </div>
                </FadeIn>
              );
            }}
          </For>
        </Show>
      </div>

      {/* Cancel confirmation / supervisor approval */}
      <Dialog
        onOpenChange={(open) => {
          if (!open) {
            setCancelTarget(null);
          }
        }}
        open={cancelTarget() !== null}
      >
        <DialogContent>
          <Show
            fallback={
              <>
                <DialogHeader>
                  <DialogTitle>Batalkan pesanan?</DialogTitle>
                  <DialogDescription>
                    {cancelTarget()?.orderNumber} akan ditandai dibatalkan atas
                    nama Anda.
                  </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                  <Button
                    disabled={cancelling()}
                    look="outline"
                    onClick={() => setCancelTarget(null)}
                    tone="neutral"
                    type="button"
                  >
                    Batal
                  </Button>
                  <Button
                    disabled={cancelling()}
                    onClick={confirmCancel}
                    type="button"
                  >
                    {cancelling() ? "Memproses…" : "Ya, Batalkan"}
                  </Button>
                </DialogFooter>
              </>
            }
            when={cancelPolicy() === "needs-approval"}
          >
            <DialogHeader>
              <DialogTitle>Butuh persetujuan supervisor</DialogTitle>
              <DialogDescription>
                {cancelTarget()?.orderNumber} — masukkan PIN supervisor atau
                owner untuk menyetujui pembatalan.
              </DialogDescription>
            </DialogHeader>
            <div class="flex flex-col items-center gap-3">
              <PinDots
                hasError={!!approvalError()}
                length={approvalPin().length}
              />
              <div
                class={`min-h-4 text-center text-caption-sm ${
                  approvalError() ? "text-danger" : "text-transparent"
                }`}
                role="alert"
              >
                {approvalError() || "—"}
              </div>
              <Numpad
                disabled={cancelling()}
                onBackspace={approvalRemoveDigit}
                onDigit={approvalAddDigit}
              />
            </div>
            <DialogFooter>
              <Button
                disabled={cancelling()}
                look="outline"
                onClick={() => setCancelTarget(null)}
                tone="neutral"
                type="button"
              >
                Batal
              </Button>
              <Button
                disabled={cancelling() || approvalPin().length < 6}
                onClick={confirmCancel}
                type="button"
              >
                Setujui & Batalkan
              </Button>
            </DialogFooter>
          </Show>
        </DialogContent>
      </Dialog>
    </div>
  );
}
