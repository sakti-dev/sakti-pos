import { A } from "@solidjs/router";
import { FiArrowRight, FiRepeat } from "solid-icons/fi";
import { createSignal, For } from "solid-js";
import { SubPageShell } from "~/components/layout/sub-page-shell/sub-page-shell";
import { Button } from "~/components/ui/button";
import { getWalletsWithBalance, type WalletRow } from "~/db/wallets";
import { useDrizzleQuery } from "~/lib/api/use-drizzle-query";
import { cn, formatRupiahMinor } from "~/lib/utils";
import { TransferSheet } from "./components/transfer-sheet";
import { WALLET_TYPE_META } from "./components/wallet-picker";
import { walletCardVisual } from "./components/wallet-theme";

export default function DompetPage() {
  const walletsQuery = useDrizzleQuery(["drizzle", "wallets", "list"], () =>
    getWalletsWithBalance()
  );
  const wallets = (): WalletRow[] => walletsQuery.data() ?? [];
  const total = () =>
    wallets().reduce((sum, w) => sum + w.currentBalanceMinorUnits, 0);

  const [transferOpen, setTransferOpen] = createSignal(false);

  return (
    <SubPageShell
      backHref="/"
      backTo="/"
      data-ssgoi-transition="/transactions/dompet"
      right={
        <Button
          as={A}
          class="shrink-0 rounded-full"
          href="/transactions/dompet/riwayat"
          look="soft"
          size="sm"
          tone="neutral"
        >
          Arus Kas
          <FiArrowRight class="h-3.5 w-3.5" />
        </Button>
      }
      title="Dompet"
    >
      <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div class="scrollbar-none flex flex-1 flex-col gap-3.5 overflow-y-auto px-4 py-4 pb-8 lg:px-6">
          {/* Total */}
          <div class="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-4">
            <div class="min-w-0">
              <p class="text-caption text-muted-foreground">Total Saldo</p>
              <p class="mt-0.5 font-bold font-display text-foreground text-heading-sm tabular-nums">
                {formatRupiahMinor(total())}
              </p>
            </div>
            <Button
              class="shrink-0"
              look="outline"
              onClick={() => setTransferOpen(true)}
              size="sm"
              tone="neutral"
              type="button"
            >
              <FiRepeat class="h-4 w-4" />
              Transfer
            </Button>
          </div>

          {/* Color-coded Wallet Cards */}
          <div class="flex flex-col gap-3">
            <For
              each={wallets()}
              fallback={
                <div class="rounded-2xl border border-border bg-card p-6 text-center text-body-sm text-muted-foreground">
                  {walletsQuery.loading()
                    ? "Memuat dompet…"
                    : "Belum ada dompet — pastikan perangkat tersinkron"}
                </div>
              }
            >
              {(wallet) => {
                const visual = walletCardVisual(wallet.type);
                return (
                  <A
                    class={cn(
                      "relative flex flex-col gap-4 overflow-hidden rounded-2xl p-4 no-underline shadow-card transition-transform active:scale-[0.99]",
                      visual.cardClass
                    )}
                    href={`/transactions/dompet/riwayat?wallet=${wallet.id}`}
                  >
                    <span
                      aria-hidden="true"
                      class={cn(
                        "pointer-events-none absolute -right-5 -bottom-7 size-28 rounded-full",
                        visual.circleClass
                      )}
                    />
                    <div class="relative z-10 flex items-center justify-between gap-2">
                      <span class="truncate font-bold font-display text-body">
                        {wallet.name}
                      </span>
                      <span class="shrink-0 rounded-full bg-white/18 px-2.5 py-0.5 font-semibold text-caption-sm">
                        {WALLET_TYPE_META[wallet.type].label}
                      </span>
                    </div>
                    <div class="relative z-10 flex items-end justify-between gap-2">
                      <div>
                        <p class="text-caption-sm opacity-80">Saldo Anda</p>
                        <p class="mt-0.5 font-bold font-display text-heading-sm tabular-nums">
                          {formatRupiahMinor(wallet.currentBalanceMinorUnits)}
                        </p>
                      </div>
                      <span class="inline-flex items-center gap-1 font-semibold text-caption opacity-95">
                        Lihat Selengkapnya
                        <FiArrowRight class="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </A>
                );
              }}
            </For>
          </div>
        </div>
      </div>

      <TransferSheet
        onClose={() => setTransferOpen(false)}
        open={transferOpen()}
      />
    </SubPageShell>
  );
}
