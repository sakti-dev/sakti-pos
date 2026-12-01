import { openUrl } from "@tauri-apps/plugin-opener";
import dayjs from "dayjs";
import { Match, Show, Switch } from "solid-js";
import { Button } from "~/components/ui/button";
import {
  APK_DOWNLOAD_URL,
  activeGate,
  currentVersion,
  SNOOZE_DAY_MS,
  SNOOZE_HOUR_MS,
  snoozeGate,
} from "~/lib/fleet";

/**
 * Fleet rollout gate (sakti-pos-fleet-deployment), three states driven by
 * the server-sent deadline: info (>7d, snooze free), warning (≤7d, 1h
 * snooze), blocked (past deadline, no bypass). Sync keeps running behind
 * the info/warning screens — this is pressure, not data protection.
 */
export function UpdateGateOverlay() {
  return (
    <Show when={activeGate()}>
      {(gate) => (
        <div
          aria-modal="true"
          class="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-background p-6 text-center"
          data-testid="update-gate"
          role="alertdialog"
        >
          <Switch>
            <Match when={gate().state === "blocked"}>
              <span
                class="self-start rounded-full bg-danger/10 px-2.5 py-0.5 font-semibold text-caption-sm text-danger"
                data-testid="gate-pill"
              >
                BATAS TERLEWAT
              </span>
              <h2 class="font-bold font-display text-foreground text-h4">
                App harus diperbarui
              </h2>
              <p class="text-body-sm text-muted-foreground">
                Dukungan versi <b class="text-foreground">{currentVersion()}</b>{" "}
                berakhir{" "}
                <b class="text-foreground">{formatDate(gate().deadline)}</b>.
                Update untuk melanjutkan sinkronisasi.
              </p>
              <div class="w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-left text-body-sm">
                <Row
                  k="Versi app"
                  v={`${currentVersion()} → perlu ${gate().minVersion}`}
                />
                <Row
                  k="Batas update"
                  v={`TERLEWAT · ${Math.abs(gate().daysLeft ?? 0)} hari lalu`}
                />
              </div>
              <div
                class="w-full rounded-lg bg-danger/10 px-3 py-2 text-caption-sm text-danger"
                data-testid="gate-sync"
              >
                ⛔ Sinkron dijeda — data menunggu di perangkat
              </div>
              <DownloadButton minVersion={gate().minVersion} />
              <div class="w-full rounded-lg bg-primary/10 px-3 py-2 text-caption-sm text-primary">
                🔒 Pesanan &amp; transaksi aman di perangkat — otomatis
                tersinkron begitu app diperbarui.
              </div>
            </Match>

            <Match when={gate().state === "warning"}>
              <span
                class="self-start rounded-full bg-amber-100 px-2.5 py-0.5 font-semibold text-amber-800 text-caption-sm dark:bg-amber-950 dark:text-amber-200"
                data-testid="gate-pill"
              >
                ⚠ {gate().daysLeft ?? 0} HARI LAGI
              </span>
              <h2 class="font-bold font-display text-foreground text-h4">
                Segera perbarui app
              </h2>
              <p class="text-body-sm text-muted-foreground">
                Setelah{" "}
                <b class="text-foreground">{formatDate(gate().deadline)}</b>,
                server berhenti menerima data dari versi app ini.
              </p>
              <div class="w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-left text-body-sm">
                <Row
                  k="Versi app"
                  v={`${currentVersion()} → perlu ${gate().minVersion}`}
                />
                <Row
                  k="Batas update"
                  v={`${formatDate(gate().deadline)} · ${gate().daysLeft ?? 0} hari lagi`}
                />
              </div>
              <div
                class="w-full rounded-lg bg-amber-100 px-3 py-2 text-amber-800 text-caption-sm dark:bg-amber-950 dark:text-amber-200"
                data-testid="gate-sync"
              >
                ⚠ Sinkron masih jalan, tapi segera update
              </div>
              <DownloadButton minVersion={gate().minVersion} />
              <Button
                data-testid="gate-snooze"
                look="outline"
                onClick={() => snoozeGate(SNOOZE_HOUR_MS)}
                size="sm"
                type="button"
              >
                Lanjut sekarang · 1 jam lagi
              </Button>
              <div class="w-full rounded-lg bg-primary/10 px-3 py-2 text-caption-sm text-primary">
                🔒 Transaksi tersimpan aman di perangkat — akan tersinkron
                setelah app diperbarui.
              </div>
            </Match>

            <Match when={gate().state === "info"}>
              <h2 class="font-bold font-display text-foreground text-h4">
                Versi baru tersedia
              </h2>
              <p class="text-body-sm text-muted-foreground">
                Versi terbaru <b class="text-foreground">{gate().minVersion}</b>{" "}
                sudah tersedia untuk perangkat kamu.
              </p>
              <Show keyed when={gate().deadline}>
                {(deadline) => (
                  <div class="w-full rounded-xl border border-border bg-card px-3.5 py-2.5 text-left text-body-sm">
                    <Row
                      k="Dukungan versi ini sampai"
                      v={formatDate(deadline)}
                    />
                    <Row k="Sisa waktu" v={`${gate().daysLeft ?? 0} hari`} />
                  </div>
                )}
              </Show>
              <div
                class="w-full rounded-lg bg-primary/10 px-3 py-2 text-caption-sm text-primary"
                data-testid="gate-sync"
              >
                ✓ Sinkronisasi berjalan normal
              </div>
              <DownloadButton minVersion={gate().minVersion} />
              <Button
                data-testid="gate-snooze"
                look="outline"
                onClick={() => snoozeGate(SNOOZE_DAY_MS)}
                size="sm"
                type="button"
              >
                Nanti
              </Button>
              <div class="w-full rounded-lg bg-primary/10 px-3 py-2 text-caption-sm text-primary">
                🔒 Semua transaksi tetap aman tersimpan di perangkat.
              </div>
            </Match>
          </Switch>
        </div>
      )}
    </Show>
  );
}

function formatDate(isoDate: string | null): string {
  if (!isoDate) {
    return "—";
  }
  return dayjs(isoDate).format("D MMM YYYY");
}

function Row(props: { k: string; v: string }) {
  return (
    <div class="flex items-center justify-between gap-2 py-0.5">
      <span class="text-muted-foreground">{props.k}</span>
      <span class="font-semibold text-foreground">{props.v}</span>
    </div>
  );
}

function DownloadButton(props: { minVersion: string }) {
  return (
    <Show
      fallback={
        <p class="text-caption text-muted-foreground">
          Hubungi pemilik toko untuk mendapatkan versi {props.minVersion}.
        </p>
      }
      when={APK_DOWNLOAD_URL}
    >
      <Button
        class="w-full"
        data-testid="update-gate-download"
        onClick={() => {
          const url = APK_DOWNLOAD_URL;
          if (url) {
            openUrl(url).catch(() => undefined);
          }
        }}
        size="lg"
        type="button"
      >
        Unduh versi {props.minVersion}
      </Button>
    </Show>
  );
}
