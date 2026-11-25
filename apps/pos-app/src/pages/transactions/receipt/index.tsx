import { useLocation, useNavigate } from "@solidjs/router";
import { createResource, createSignal, For, Show } from "solid-js";
import { toast } from "solid-sonner";
import {
  BanknoteIcon,
  CheckCircleIcon,
  HomeIcon,
  PrinterIcon,
  QrCodeIcon,
  ShareIcon,
} from "~/assets";
import { SafeAreaShell } from "~/components/layout/safe-area-shell";
import { Button } from "~/components/ui/button";
import { getOutletReceiptHeader } from "~/db/outlets";
import { currentUser } from "~/lib/auth/session";
import { getSavedPrinters, printReceipt } from "~/lib/hardware/printer";
import { formatReceiptText } from "~/lib/hardware/receipt-print";
import { getReceiptSettings } from "~/lib/hardware/receipt-settings";
import { orderRepository } from "~/lib/sales/order-repository";
import * as sale from "~/lib/sales/sale-session";
import type { CompletedOrder } from "~/lib/sales/types";
import { cn, createLogger, formatRupiah } from "~/lib/utils";

const BARCODE_PATTERN = [
  2, 1, 3, 1, 2, 3, 1, 1, 2, 1, 3, 2, 1, 1, 3, 2, 1, 2, 1, 3, 1, 2, 1, 1, 3, 2,
  1, 1, 2, 3, 1, 2, 1, 3, 1, 2, 1, 1, 3, 1, 2, 3, 1, 2, 1, 3, 1,
] as const;

const METHOD_META: Record<
  string,
  { Icon: typeof BanknoteIcon; label: string }
> = {
  cash: { Icon: BanknoteIcon, label: "Tunai" },
  qris_static: { Icon: QrCodeIcon, label: "QRIS Statis" },
  qris_dynamic: { Icon: QrCodeIcon, label: "QRIS Dinamis" },
};

/* ── formatting helpers ── */

const DAYS = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
] as const;
const MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

const formatReceiptDate = (d: Date) =>
  `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
const formatReceiptTime = (d: Date) =>
  `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

const secondaryActionClass =
  "h-[52px] rounded-md border-2 border-border bg-card font-semibold text-body text-foreground tracking-wide hover:border-primary/20 hover:bg-primary/5";

/* ── component ───────────────────────────────────────────────── */

export default function Receipt() {
  const navigate = useNavigate();
  const loc = useLocation();

  const navState = loc.state as { orderId?: string } | undefined;

  // Prefer the session's last commit; fall back to the order id passed from
  // payment (direct navigation / reprint) via the repository.
  const [repoOrder] = createResource(
    () => navState?.orderId ?? null,
    (id) => orderRepository.get(id)
  );
  const order: CompletedOrder | undefined =
    sale.lastCommittedOrder() ?? repoOrder();

  const items = order?.lines ?? [];
  const method = order?.payment.method ?? "cash";
  const subtotal = order?.subtotal ?? 0;
  const tax = order?.tax ?? 0;
  const total = order?.total ?? 0;
  const serviceCharge = order?.serviceCharge ?? 0;
  const serviceChargeRate = order?.serviceChargeRate ?? 0;
  const taxRate = order?.taxRate ?? 0;
  const paid = order?.paid ?? total;
  const change = order ? order.change : paid - total;
  const txNum =
    order?.id ?? `TX-${String(Math.floor(Math.random() * 900_000) + 100_000)}`;
  const placedAt = order ? new Date(order.createdAt) : new Date();
  const dateStr = formatReceiptDate(placedAt);
  const timeStr = formatReceiptTime(placedAt);

  const meta = METHOD_META[method] ?? METHOD_META.cash;

  // Live identity — same sources the printed struk uses.
  const [header] = createResource(() => getOutletReceiptHeader());
  const cashier = () => currentUser()?.name ?? "—";
  const footerLines = () =>
    (getReceiptSettings().footerText.trim() || "Terima kasih!").split("\n");

  const [printing, setPrinting] = createSignal(false);
  const printLogger = createLogger({
    domain: "PRINTER",
    module: "receipt-page",
  });
  const onPrint = async () => {
    if (!order) {
      toast.error("Tidak ada data struk");
      return;
    }
    const printer = getSavedPrinters().receipt;
    if (!printer) {
      toast.error("Belum ada printer struk — atur di Pengaturan → Perangkat");
      return;
    }
    setPrinting(true);
    try {
      const header = await getOutletReceiptHeader();
      await printReceipt(
        printer.address,
        formatReceiptText(order, undefined, header)
      );
      printLogger.info("receipt_printed", { order_id: order.id });
      toast.success("Struk tercetak");
    } catch (error) {
      printLogger.warn("receipt_print_failed", {
        error: String(error),
        order_id: order.id,
      });
      toast.error("Gagal mencetak — pastikan printer menyala");
    } finally {
      setPrinting(false);
    }
  };
  return (
    <SafeAreaShell
      class="bg-muted"
      data-ssgoi-transition="/transactions/receipt"
    >
      {/* Scrollable receipt content */}
      <div class="scrollbar-none flex flex-1 flex-col items-center overflow-y-auto overflow-x-hidden px-4 pt-5 pb-48 sm:px-5 sm:pt-8 sm:pb-44">
        {/* Success banner */}
        <div class="mb-7 flex animate-[fadeDown_0.5s_cubic-bezier(0.34,1.56,0.64,1)] flex-col items-center gap-3">
          <div class="relative grid h-[72px] w-[72px] place-items-center rounded-full bg-accent-soft text-primary">
            <CheckCircleIcon class="h-9 w-9" />
            <div class="absolute inset-[-6px] rounded-full border-2 border-primary/10" />
          </div>
          <div class="font-display font-extrabold text-foreground text-heading-sm">
            Pembayaran Berhasil!
          </div>
          <div class="text-body-sm text-muted-foreground tracking-wide">
            {dateStr} · {timeStr}
          </div>
        </div>

        {/* Receipt card */}
        <div class="relative w-full max-w-[480px] animate-[fadeUp_0.6s_cubic-bezier(0.34,1.56,0.64,1)_0.15s_both] rounded-lg border border-border/50 bg-card">
          <div class="pointer-events-none absolute -top-10 -right-10 hidden h-40 w-40 rounded-full bg-accent-soft opacity-25 blur-[50px] sm:block" />

          {/* Header */}
          <div class="flex items-center justify-between gap-6 border-border border-b border-dashed px-4 pt-5 pb-4 sm:px-6 sm:pt-6 sm:pb-5">
            <div class="flex items-center gap-3">
              <div class="grid h-10 w-10 place-items-center overflow-hidden rounded-md bg-primary/5">
                <img
                  alt="UMKM Smart"
                  class="h-full w-full object-contain"
                  height={40}
                  src="/logo.png"
                  width={40}
                />
              </div>
              <div>
                <div class="font-bold font-display text-body-lg text-foreground">
                  {header()?.name ?? ""}
                </div>
                <div class="mt-0.5 line-clamp-2 text-caption text-muted-foreground tracking-wide">
                  {header()?.address ?? ""}
                </div>
              </div>
            </div>
            <div class="shrink-0 rounded-full bg-muted px-2.5 py-1 font-semibold text-caption-sm text-muted-foreground uppercase whitespace-nowrap tracking-wider">
              {txNum}
            </div>
          </div>

          {/* Meta */}
          <div class="flex justify-between border-border/50 border-b px-4 py-3 sm:px-6 sm:py-4">
            <div class="flex flex-col gap-0.5">
              <span class="font-medium text-caption-sm text-muted-foreground uppercase tracking-wider">
                Tanggal
              </span>
              <span class="font-medium whitespace-nowrap text-body-sm text-foreground">
                {dateStr}
              </span>
            </div>
            <div class="flex flex-col gap-0.5">
              <span class="font-medium text-caption-sm text-muted-foreground uppercase tracking-wider">
                Waktu
              </span>
              <span class="font-medium text-body-sm text-foreground">
                {timeStr}
              </span>
            </div>
            <div class="flex flex-col gap-0.5">
              <span class="font-medium text-caption-sm text-muted-foreground uppercase tracking-wider">
                Kasir
              </span>
              <span class="font-medium text-body-sm text-foreground">
                {cashier()}
              </span>
            </div>
          </div>

          {/* Items */}
          <div class="px-4 py-3 sm:px-6 sm:py-4">
            <For each={[...items]}>
              {(item, i) => (
                <div
                  class={cn(
                    "flex justify-between py-2",
                    i() < items.length - 1 && "border-border/50 border-b"
                  )}
                >
                  <div class="min-w-0 flex-1">
                    <div class="font-semibold text-body-sm text-foreground">
                      {item.name}
                    </div>
                    {(item.modifiers?.length ?? 0) > 0 && (
                      <div class="truncate text-caption-sm text-muted-foreground">
                        {item.modifiers!.map((m) => m.label).join(" · ")}
                      </div>
                    )}
                    <div class="mt-0.5 text-caption text-muted-foreground tracking-wide">
                      {item.category}
                    </div>
                  </div>
                  <div class="ml-4 shrink-0 text-right">
                    <div class="font-semibold text-body-sm text-foreground tabular-nums tracking-snug">
                      {formatRupiah(item.price * item.qty)}
                    </div>
                    <div class="mt-px text-caption-sm text-muted-foreground">
                      {item.qty} × {formatRupiah(item.price)}
                    </div>
                  </div>
                </div>
              )}
            </For>
          </div>

          {/* Totals */}
          <div class="border-border border-t border-dashed px-4 pt-4 pb-5 sm:px-6">
            <div class="flex justify-between py-1">
              <span class="text-body-sm text-muted-foreground tracking-wide">
                Subtotal
              </span>
              <span class="font-medium text-body-sm text-foreground tabular-nums">
                {formatRupiah(subtotal)}
              </span>
            </div>
            {serviceCharge > 0 && (
              <div class="flex justify-between py-1">
                <span class="text-body-sm text-muted-foreground tracking-wide">
                  Biaya Layanan ({Math.round(serviceChargeRate * 100)}%)
                </span>
                <span class="font-medium text-body-sm text-foreground tabular-nums">
                  {formatRupiah(serviceCharge)}
                </span>
              </div>
            )}
            {tax > 0 && (
              <div class="flex justify-between py-1">
                <span class="text-body-sm text-muted-foreground tracking-wide">
                  Pajak ({Math.round(taxRate * 100)}%)
                </span>
                <span class="font-medium text-body-sm text-foreground tabular-nums">
                  {formatRupiah(tax)}
                </span>
              </div>
            )}
            <div class="my-2.5 h-px bg-border" />
            <div class="flex items-baseline justify-between">
              <span class="font-bold text-body text-foreground">Total</span>
              <span class="font-extrabold text-heading-sm text-primary tabular-nums tracking-tight dark:text-accent">
                {formatRupiah(total)}
              </span>
            </div>
          </div>

          {/* Payment method */}
          <div class="flex justify-between border-border border-t border-dashed px-4 pt-4 pb-5 sm:px-6">
            <span class="text-body-sm text-muted-foreground tracking-wide">
              Metode
            </span>
            <span class="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 font-semibold text-caption text-primary tracking-wide">
              <meta.Icon class="h-3.5 w-3.5" />
              {meta.label}
            </span>
          </div>

          {/* Paid section */}
          <div class="px-4 pb-4 sm:px-6">
            <div class="w-full">
              <Show
                fallback={
                  <div class="flex w-full justify-between py-1">
                    <span class="text-body-sm text-muted-foreground tracking-wide">
                      Dibayar
                    </span>
                    <span class="font-semibold text-body-sm text-foreground tabular-nums">
                      {formatRupiah(total)}
                    </span>
                  </div>
                }
                when={method === "cash"}
              >
                <div class="flex w-full justify-between py-1">
                  <span class="text-body-sm text-muted-foreground tracking-wide">
                    Dibayar
                  </span>
                  <span class="font-semibold text-body-sm text-foreground tabular-nums">
                    {formatRupiah(paid)}
                  </span>
                </div>
                <div class="flex w-full justify-between py-1">
                  <span class="text-body-sm text-muted-foreground tracking-wide">
                    Kembalian
                  </span>
                  <span class="font-semibold text-body-sm text-status-success tabular-nums">
                    {formatRupiah(Math.max(0, change))}
                  </span>
                </div>
              </Show>
            </div>
          </div>

          {/* Footer — same text the printed struk uses */}
          <div class="border-border border-t border-dashed px-4 pt-4 pb-5 text-center sm:px-6">
            <div class="whitespace-pre-line text-caption text-muted-foreground leading-relaxed tracking-wide">
              {footerLines().join("\n")}
            </div>
            {/* Barcode */}
            <div class="mx-auto mt-3 flex w-fit justify-center gap-0.5">
              <For each={[...BARCODE_PATTERN]}>
                {(w) => (
                  <div
                    class={cn(
                      "h-8 rounded-sm bg-foreground dark:bg-foreground dark:opacity-50",
                      w > 1 ? "w-[2px]" : "w-px"
                    )}
                  />
                )}
              </For>
            </div>
          </div>
        </div>
      </div>

      {/* Fixed bottom action bar */}
      <div class="fixed inset-x-0 bottom-0 z-60 mx-auto flex max-w-[520px] animate-[fadeUp_0.5s_cubic-bezier(0.34,1.56,0.64,1)_0.4s_both] flex-col gap-2.5 border-border border-t bg-muted p-4 sm:flex-row sm:gap-2.5 sm:p-3">
        <div class="grid grid-cols-2 gap-2.5 sm:flex">
          <Button
            class={secondaryActionClass}
            disabled={printing()}
            look="outline"
            onClick={() => {
              void onPrint();
            }}
            tone="neutral"
            type="button"
          >
            <PrinterIcon class="size-5" />
            {printing() ? "Mencetak…" : "Cetak"}
          </Button>
          <Button
            class={secondaryActionClass}
            look="outline"
            onClick={() => toast.info("Membagikan struk\u2026")}
            tone="neutral"
            type="button"
          >
            <ShareIcon class="size-5" />
            Bagikan
          </Button>
        </div>
        <Button
          class="h-[52px] w-full flex-1 rounded-md font-bold text-body tracking-wide shadow-card"
          onClick={() => navigate("/", { replace: true })}
          type="button"
        >
          <HomeIcon class="size-5" />
          Beranda
        </Button>
      </div>
    </SafeAreaShell>
  );
}
