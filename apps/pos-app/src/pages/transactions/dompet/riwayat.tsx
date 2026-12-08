import { useSearchParams } from "@solidjs/router";
import dayjs from "dayjs";
import { FiMinus, FiPlus, FiRepeat } from "solid-icons/fi";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { SubPageShell } from "~/components/layout/sub-page-shell/sub-page-shell";
import {
  customPeriod,
  type Period,
  rollingPeriod,
  todayPeriod,
} from "~/components/period-select/period";
import {
  CustomRangeRow,
  PeriodSelect,
} from "~/components/period-select/period-select";
import { Button } from "~/components/ui/button";
import { TabButton } from "~/components/ui/tabs";
import {
  getTransferCounterparties,
  getWalletLedger,
  getWalletLedgerSummary,
  getWalletsWithBalance,
  type WalletLedgerCursor,
  type WalletLedgerEntry,
} from "~/db/wallets";
import { useDrizzleQuery } from "~/lib/api/use-drizzle-query";
import { cn, formatRupiahMinor } from "~/lib/utils";
import { MovementSheet } from "./components/movement-sheet";
import { TransferSheet } from "./components/transfer-sheet";
import { WALLET_TYPE_META } from "./components/wallet-picker";
import { walletCardVisual } from "./components/wallet-theme";

const TYPE_LABEL: Record<WalletLedgerEntry["type"], string> = {
  cash_in: "Masuk",
  cash_out: "Keluar",
  reconciliation: "Opname",
  sale: "Penjualan",
  transfer_in: "Transfer Masuk",
  transfer_out: "Transfer Keluar",
};

const DAY_LABEL = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
});
const TIME_FMT = new Intl.DateTimeFormat("id-ID", {
  hour: "2-digit",
  minute: "2-digit",
});

function dayLabel(isoDate: string): string {
  const today = dayjs().format("YYYY-MM-DD");
  if (isoDate === today) {
    return "Hari ini";
  }
  if (isoDate === dayjs().subtract(1, "day").format("YYYY-MM-DD")) {
    return "Kemarin";
  }
  return DAY_LABEL.format(dayjs(isoDate).toDate());
}

interface DayGroup {
  readonly entries: WalletLedgerEntry[];
  readonly key: string;
  readonly label: string;
}

function groupByDay(entries: readonly WalletLedgerEntry[]): DayGroup[] {
  const map = new Map<string, WalletLedgerEntry[]>();
  for (const entry of entries) {
    const key = entry.createdAt.slice(0, 10);
    const bucket = map.get(key);
    if (bucket) {
      bucket.push(entry);
    } else {
      map.set(key, [entry]);
    }
  }
  return [...map.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, items]) => ({
      entries: [...items].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      ),
      key,
      label: dayLabel(key),
    }));
}

function entryDirection(entry: WalletLedgerEntry): "in" | "out" {
  if (entry.type === "reconciliation") {
    return entry.amountMinorUnits < 0 ? "out" : "in";
  }
  const inflow = ["cash_in", "sale", "transfer_in"].includes(entry.type);
  return inflow ? "in" : "out";
}

export default function WalletRiwayatPage() {
  const [params] = useSearchParams();
  const walletParam = () =>
    typeof params.wallet === "string" && params.wallet ? params.wallet : null;
  const isDetail = () => walletParam() !== null;

  const [arusKasWalletId, setArusKasWalletId] = createSignal<string | null>(
    null
  );
  const activeWalletId = () => walletParam() ?? arusKasWalletId();

  const [period, setPeriod] = createSignal<Period>(todayPeriod());
  const [customEdit, setCustomEdit] = createSignal(false);

  const [movementOpen, setMovementOpen] = createSignal(false);
  const [transferOpen, setTransferOpen] = createSignal(false);

  const walletsQuery = useDrizzleQuery(["drizzle", "wallets", "list"], () =>
    getWalletsWithBalance()
  );
  const wallets = () => walletsQuery.data() ?? [];
  const selectedWallet = createMemo(() => {
    const id = walletParam();
    if (!id) {
      return null;
    }
    return wallets().find((w) => w.id === id) ?? null;
  });

  const summaryQuery = useDrizzleQuery(
    [
      "drizzle",
      "wallets",
      "summary",
      activeWalletId,
      () => period().from,
      () => period().to,
    ],
    () =>
      getWalletLedgerSummary({
        walletId: activeWalletId() ?? undefined,
        from: period().from,
        to: period().to,
      })
  );

  const [entries, setEntries] = createSignal<WalletLedgerEntry[]>([]);
  const [cursor, setCursor] = createSignal<WalletLedgerCursor | null>(null);
  const [loading, setLoading] = createSignal(false);

  const fetchPage = async (
    walletId: string | null,
    p: Period,
    after: WalletLedgerCursor | null
  ) =>
    await getWalletLedger({
      cursor: after ?? undefined,
      from: p.from,
      to: p.to,
      walletId: walletId ?? undefined,
    });

  const loadFirstPage = async (
    filter: string | null,
    p: Period
  ): Promise<void> => {
    setLoading(true);
    try {
      const page = await fetchPage(filter, p, null);
      setEntries(page.entries);
      setCursor(page.nextCursor);
    } finally {
      setLoading(false);
    }
  };

  /* Initial + filter/period-change load. */
  createEffect(() => {
    const filter = activeWalletId();
    const p = period();
    loadFirstPage(filter, p).catch(() => {});
  });

  const refreshData = () => {
    loadFirstPage(activeWalletId(), period()).catch(() => {});
  };

  const loadMore = async () => {
    const next = cursor();
    if (!next || loading()) {
      return;
    }
    setLoading(true);
    try {
      const page = await fetchPage(activeWalletId(), period(), next);
      setEntries((prev) => [...prev, ...page.entries]);
      setCursor(page.nextCursor);
    } finally {
      setLoading(false);
    }
  };

  /* Transfer counterparties for the loaded entries. */
  const counterpartiesQuery = useDrizzleQuery(
    ["drizzle", "wallets", "counterparties", () => entries().length],
    () =>
      getTransferCounterparties(
        entries()
          .filter((e) => e.referenceId && e.type.startsWith("transfer"))
          .map((e) => ({ referenceId: e.referenceId!, walletId: e.walletId }))
      )
  );

  const groups = createMemo(() => groupByDay(entries()));

  const renderPeriodControl = () => (
    <Show
      fallback={
        <PeriodSelect
          label="Periode riwayat"
          onPickCustom={() => setCustomEdit(true)}
          onSelectPreset={(kind) => {
            setCustomEdit(false);
            if (kind === "today") {
              setPeriod(todayPeriod());
            } else if (kind === "7d") {
              setPeriod(rollingPeriod(7));
            } else {
              setPeriod(rollingPeriod(30));
            }
          }}
          period={period()}
        />
      }
      when={customEdit()}
    >
      <CustomRangeRow
        from={period().from}
        onApply={(from, to) => setPeriod(customPeriod(from, to))}
        onReset={() => {
          setCustomEdit(false);
          setPeriod(todayPeriod());
        }}
        to={period().to}
      />
    </Show>
  );

  const renderEntryRow = (entry: WalletLedgerEntry) => {
    const dir = entryDirection(entry);
    const counterparty = entry.referenceId
      ? counterpartiesQuery.data()?.get(entry.referenceId)
      : undefined;
    return (
      <div class="flex items-center justify-between gap-3 border-border border-b px-3.5 py-3 last:border-b-0">
        <div class="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            class={cn(
              "grid size-8 shrink-0 place-items-center rounded-lg",
              dir === "in"
                ? "bg-accent/45 text-primary"
                : "bg-danger/10 text-danger"
            )}
          >
            {dir === "in" ? (
              <FiPlus class="size-4" />
            ) : (
              <FiMinus class="size-4" />
            )}
          </span>
          <div class="min-w-0">
            <p class="truncate font-semibold text-body-sm text-foreground">
              {TYPE_LABEL[entry.type]}
              <Show when={counterparty}>
                {" "}
                {entry.type === "transfer_out" ? "→" : "←"} {counterparty}
              </Show>
            </p>
            <p class="truncate text-caption-sm text-faint-foreground">
              <Show when={!isDetail()}>{entry.walletName} · </Show>
              {TIME_FMT.format(dayjs(entry.createdAt).toDate())}
              <Show when={entry.category}> · {entry.category}</Show>
              <Show when={entry.notes}> · {entry.notes}</Show>
            </p>
          </div>
        </div>
        <span
          class={cn(
            "shrink-0 font-semibold text-body-sm tabular-nums",
            dir === "in" ? "text-success" : "text-danger"
          )}
        >
          {dir === "in" ? "+" : "−"}
          {formatRupiahMinor(Math.abs(entry.amountMinorUnits))}
        </span>
      </div>
    );
  };

  return (
    <SubPageShell
      backHref="/transactions/dompet"
      backTo="/transactions/dompet"
      data-ssgoi-transition="/transactions/dompet/riwayat"
      title={
        isDetail() ? (selectedWallet()?.name ?? "Detail Dompet") : "Arus Kas"
      }
    >
      <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div class="scrollbar-none flex-1 overflow-y-auto px-4 py-4 lg:px-6">
          <div class="mx-auto flex max-w-2xl flex-col gap-4">
            <Show
              fallback={
                <>
                  {/* Arus Kas: PeriodSelect hugs the right like Laporan */}
                  <div class="flex justify-end">{renderPeriodControl()}</div>

                  {/* Arus Kas: Summary */}
                  <div class="grid grid-cols-3 gap-2">
                    <div class="rounded-xl border border-border bg-card p-3">
                      <p class="text-caption-sm text-muted-foreground">Masuk</p>
                      <p class="mt-0.5 font-bold font-display text-body-sm text-success tabular-nums">
                        +
                        {formatRupiahMinor(
                          summaryQuery.data()?.inMinorUnits ?? 0
                        )}
                      </p>
                    </div>
                    <div class="rounded-xl border border-border bg-card p-3">
                      <p class="text-caption-sm text-muted-foreground">
                        Keluar
                      </p>
                      <p class="mt-0.5 font-bold font-display text-body-sm text-danger tabular-nums">
                        −
                        {formatRupiahMinor(
                          summaryQuery.data()?.outMinorUnits ?? 0
                        )}
                      </p>
                    </div>
                    <div class="rounded-xl border border-border bg-card p-3">
                      <p class="text-caption-sm text-muted-foreground">
                        Bersih
                      </p>
                      <p
                        class={cn(
                          "mt-0.5 font-bold font-display text-body-sm tabular-nums",
                          (summaryQuery.data()?.netMinorUnits ?? 0) >= 0
                            ? "text-foreground"
                            : "text-danger"
                        )}
                      >
                        {(summaryQuery.data()?.netMinorUnits ?? 0) >= 0
                          ? "+"
                          : "−"}
                        {formatRupiahMinor(
                          Math.abs(summaryQuery.data()?.netMinorUnits ?? 0)
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Arus Kas: Wallet filter pills */}
                  <div class="scrollbar-none flex gap-2 overflow-x-auto">
                    <TabButton
                      active={arusKasWalletId() === null}
                      onClick={() => setArusKasWalletId(null)}
                      shape="pill"
                      tone="accent"
                    >
                      Semua
                    </TabButton>
                    <For each={wallets()}>
                      {(wallet) => (
                        <TabButton
                          active={arusKasWalletId() === wallet.id}
                          onClick={() => setArusKasWalletId(wallet.id)}
                          shape="pill"
                          tone="accent"
                        >
                          {WALLET_TYPE_META[wallet.type].emoji} {wallet.name}
                        </TabButton>
                      )}
                    </For>
                  </div>
                </>
              }
              when={isDetail()}
            >
              {/* Detail Dompet: Hero Banner */}
              <Show when={selectedWallet()}>
                {(wallet) => {
                  const visual = walletCardVisual(wallet().type);
                  return (
                    <div
                      class={cn(
                        "relative overflow-hidden rounded-2xl p-4 shadow-card",
                        visual.cardClass
                      )}
                    >
                      <span
                        aria-hidden="true"
                        class={cn(
                          "pointer-events-none absolute -right-5 -bottom-7 size-24 rounded-full",
                          visual.circleClass
                        )}
                      />
                      <div class="relative z-10 flex items-center justify-between gap-2">
                        <span class="text-caption opacity-85">
                          {wallet().name}
                        </span>
                        <span class="rounded-full bg-white/18 px-2.5 py-0.5 font-semibold text-caption-sm">
                          {WALLET_TYPE_META[wallet().type].label}
                        </span>
                      </div>
                      <p class="relative z-10 mt-1 font-bold font-display text-heading-sm tabular-nums">
                        {formatRupiahMinor(wallet().currentBalanceMinorUnits)}
                      </p>
                    </div>
                  );
                }}
              </Show>

              {/* Detail Dompet: Riwayat header + PeriodSelect on the right */}
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 class="font-bold font-display text-body text-foreground">
                  Riwayat
                </h2>
                {renderPeriodControl()}
              </div>
            </Show>

            {/* Ledger list */}
            <Show
              fallback={
                <div class="rounded-2xl border border-border bg-background p-10 text-center text-body-sm text-muted-foreground">
                  {loading()
                    ? "Memuat…"
                    : "Belum ada aktivitas pada periode ini"}
                </div>
              }
              when={groups().length > 0}
            >
              <For each={groups()}>
                {(group) => (
                  <div class="flex flex-col gap-1.5">
                    <p class="px-1 font-semibold text-caption-sm text-muted-foreground">
                      {group.label}
                    </p>
                    <div class="overflow-hidden rounded-2xl border border-border bg-background">
                      <For each={group.entries}>
                        {(entry) => renderEntryRow(entry)}
                      </For>
                    </div>
                  </div>
                )}
              </For>
              <Show when={cursor()}>
                <div class="pb-2 text-center">
                  <button
                    class="font-medium text-body-sm text-primary underline underline-offset-4"
                    disabled={loading()}
                    onClick={() => loadMore()}
                    type="button"
                  >
                    {loading() ? "Memuat…" : "Muat lagi"}
                  </button>
                </div>
              </Show>
            </Show>
          </div>
        </div>

        {/* Pinned footer only in Detail Dompet */}
        <Show when={isDetail()}>
          <div class="shrink-0 border-border border-t bg-card px-4 py-3 lg:px-6">
            <div class="mx-auto flex max-w-2xl gap-2.5">
              <Button
                look="outline"
                onClick={() => setTransferOpen(true)}
                tone="neutral"
                type="button"
              >
                <FiRepeat class="h-4 w-4" />
                Transfer
              </Button>
              <Button
                class="flex-1"
                onClick={() => setMovementOpen(true)}
                type="button"
              >
                <FiPlus class="h-4 w-4" />
                Tambah Transaksi
              </Button>
            </div>
          </div>

          <MovementSheet
            allowModeSwitch
            defaultWalletId={walletParam() ?? undefined}
            mode="cash_in"
            onClose={() => setMovementOpen(false)}
            onSaved={refreshData}
            open={movementOpen()}
          />
          <TransferSheet
            defaultFromId={walletParam() ?? undefined}
            onClose={() => setTransferOpen(false)}
            onSaved={refreshData}
            open={transferOpen()}
          />
        </Show>
      </div>
    </SubPageShell>
  );
}
