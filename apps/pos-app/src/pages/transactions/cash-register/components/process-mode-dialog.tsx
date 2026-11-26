import { createSignal, Show } from "solid-js";
import { WalletIcon } from "~/assets";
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

interface ProcessModeDialogProps {
  onClose: () => void;
  /** "Tahan Pesanan" — hold as an unpaid draft tab. */
  onHold: (customerName: string | null, note: string | null) => void;
  /** "Bayar Sekarang" — hand off to the payment screen. */
  onPayNow: () => void;
  open: boolean;
  /** Active draft's stored values — the edit form prefills from them. */
  prefill?: () => { customerName: string | null; note: string | null };
}

/**
 * The two checkout modes. Bayar Sekarang keeps the pay-first flow the app
 * was built around; Tahan Pesanan records an unpaid tab (synced, listed
 * under "Ditahan") so an open order is never forgotten — capturing the
 * customer's name and note like the payment screen does.
 */
export function ProcessModeDialog(props: ProcessModeDialogProps) {
  const [holding, setHolding] = createSignal(false);
  const [customerName, setCustomerName] = createSignal("");
  const [note, setNote] = createSignal("");

  const reset = () => {
    setHolding(false);
    setCustomerName("");
    setNote("");
  };

  const close = () => {
    reset();
    props.onClose();
  };

  const payNow = () => {
    reset();
    props.onPayNow();
    props.onClose();
  };

  const startHold = () => {
    const pre = props.prefill?.() ?? { customerName: null, note: null };
    setCustomerName(pre.customerName ?? "");
    setNote(pre.note ?? "");
    setHolding(true);
  };

  const confirmHold = () => {
    props.onHold(customerName().trim() || null, note().trim() || null);
    reset();
    props.onClose();
  };

  return (
    <AdaptiveDialog
      onOpenChange={(open) => {
        if (!open) {
          close();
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
          <Show
            fallback={
              <>
                <button
                  class="flex flex-col gap-1 rounded-2xl border border-border bg-card p-4 text-left transition-colors duration-150 hover:border-primary/30 hover:bg-primary/5"
                  data-testid="mode-pay-now"
                  onClick={payNow}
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
                  onClick={startHold}
                  type="button"
                >
                  <span class="flex items-center gap-2 font-semibold text-body-sm text-foreground">
                    <WalletIcon class="size-4" />
                    Tahan Pesanan
                  </span>
                  <span class="text-caption text-muted-foreground">
                    Catat dulu, bayar belakangan — masuk daftar "Ditahan" biar
                    gak lupa. Belum masuk pendapatan.
                  </span>
                </button>
              </>
            }
            when={holding()}
          >
            <TextField onChange={setCustomerName} value={customerName()}>
              <TextFieldLabel>
                Nama Customer{" "}
                <span class="text-faint-foreground">(opsional)</span>
              </TextFieldLabel>
              <TextFieldInput
                data-testid="hold-name"
                onKeyDown={(e: KeyboardEvent) => {
                  if (e.key === "Enter") {
                    confirmHold();
                  }
                }}
                placeholder="Misal: Budi — meja 3"
              />
            </TextField>
            <TextField onChange={setNote} value={note()}>
              <TextFieldLabel>
                Catatan <span class="text-faint-foreground">(opsional)</span>
              </TextFieldLabel>
              <TextFieldInput
                data-testid="hold-note"
                onKeyDown={(e: KeyboardEvent) => {
                  if (e.key === "Enter") {
                    confirmHold();
                  }
                }}
                placeholder="Misal: nasi nya porsi besar"
              />
            </TextField>
            <div class="flex gap-2">
              <Button
                class="flex-1 rounded-2xl"
                look="outline"
                onClick={() => setHolding(false)}
                size="lg"
                tone="neutral"
                type="button"
              >
                Kembali
              </Button>
              <Button
                class="flex-1 rounded-2xl"
                data-testid="hold-confirm"
                onClick={confirmHold}
                size="lg"
                type="button"
              >
                Tahan Pesanan
              </Button>
            </div>
          </Show>
        </div>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}
