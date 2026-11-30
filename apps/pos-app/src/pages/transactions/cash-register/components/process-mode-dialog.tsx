import type { JSX } from "solid-js";
import { WalletIcon } from "~/assets";
import {
  AdaptiveDialog,
  AdaptiveDialogContent,
} from "~/components/ui/adaptive-dialog";

interface ProcessModeDialogProps {
  onClose: () => void;
  /** "Tahan Pesanan" — hand off to the hold subpage (table picker +
      optional name/note there). */
  onHold: () => void;
  /** "Bayar Sekarang" — hand off to the payment screen. */
  onPayNow: () => void;
  open: boolean;
}

/**
 * The two checkout modes. Bayar Sekarang keeps the pay-first flow the app
 * was built around; Tahan Pesanan now routes to a full subpage (the hold
 * form outgrew a dialog: it carries the table picker round-trip).
 */
export function ProcessModeDialog(props: ProcessModeDialogProps): JSX.Element {
  return (
    <AdaptiveDialog
      onOpenChange={(open) => {
        if (!open) {
          props.onClose();
        }
      }}
      open={props.open}
    >
      <AdaptiveDialogContent class="max-h-[85vh]">
        <div class="flex flex-col gap-1">
          <h2 class="font-bold font-display text-foreground text-h4">
            Proses Pesanan
          </h2>
          <p class="text-caption text-muted-foreground">
            Pilih cara pembayarannya
          </p>
        </div>

        <div class="flex flex-col gap-3 py-2">
          <button
            class="flex flex-col gap-1 rounded-2xl border border-border bg-card p-4 text-left transition-colors duration-150 hover:border-primary/30 hover:bg-primary/5"
            data-testid="mode-pay-now"
            onClick={() => {
              props.onPayNow();
              props.onClose();
            }}
            type="button"
          >
            <span class="font-semibold text-body-sm text-foreground">
              Bayar Sekarang
            </span>
            <span class="text-caption text-muted-foreground">
              Langsung ke pembayaran — uang masuk dan tercatat sebagai
              penjualan.
            </span>
          </button>

          <button
            class="flex flex-col gap-1 rounded-2xl border border-border bg-card p-4 text-left transition-colors duration-150 hover:border-primary/30 hover:bg-primary/5"
            data-testid="mode-hold"
            onClick={() => {
              props.onHold();
              props.onClose();
            }}
            type="button"
          >
            <span class="flex items-center gap-2 font-semibold text-body-sm text-foreground">
              <WalletIcon class="size-4" />
              Tahan Pesanan
            </span>
            <span class="text-caption text-muted-foreground">
              Catat dulu, bayar belakangan — masuk daftar "Ditahan" biar gak
              lupa. Belum masuk pendapatan.
            </span>
          </button>
        </div>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}
