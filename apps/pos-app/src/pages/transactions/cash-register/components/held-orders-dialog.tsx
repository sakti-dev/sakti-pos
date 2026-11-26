import { For, Show } from "solid-js";
import { toast } from "solid-sonner";
import { Button } from "~/components/ui/button";
import type { DraftOrder } from "~/lib/sales/order-repository";
import { formatRupiah } from "~/lib/utils";

interface HeldOrdersDialogProps {
  drafts: readonly DraftOrder[];
  onAbandon: (orderId: string) => void;
  onClose: () => void;
  onContinue: (orderId: string) => void;
  onPay: (orderId: string) => void;
  open: boolean;
}

/** Age in a compact human form — held tabs are about "since when". */
function age(createdAt: number): string {
  const minutes = Math.max(0, Math.round((Date.now() - createdAt) / 60_000));
  if (minutes < 60) {
    return `${minutes} menit`;
  }
  return `${Math.floor(minutes / 60)} jam ${minutes % 60} mnt`;
}

/** First line name + "…+N lainnya" as the tab summary. */
function summary(draft: DraftOrder): string {
  const first = draft.lines[0];
  if (!first) {
    return "(kosong)";
  }
  const rest = draft.lines.reduce((s, l) => s + l.qty, 0) - first.qty;
  return rest > 0 ? `${first.name} +${rest} lainnya` : first.name;
}

export function HeldOrdersDialog(props: HeldOrdersDialogProps) {
  return (
    <Show when={props.open}>
      <div
        class="fixed inset-0 z-50 flex items-end justify-center bg-black/40 lg:items-center"
        onClick={props.onClose}
        role="presentation"
      >
        <div
          class="flex max-h-[80vh] w-full max-w-md flex-col gap-3 rounded-t-3xl bg-card p-5 shadow-card lg:rounded-3xl"
          onClick={(e) => e.stopPropagation()}
          role="presentation"
        >
          <div class="flex items-center justify-between">
            <h2 class="font-bold font-display text-foreground text-h4">
              Pesanan Ditahan
            </h2>
            <Button
              look="outline"
              onClick={props.onClose}
              size="sm"
              tone="neutral"
              type="button"
            >
              Tutup
            </Button>
          </div>

          <Show
            fallback={
              <p class="py-8 text-center text-body-sm text-muted-foreground">
                Tidak ada pesanan yang ditahan.
              </p>
            }
            when={props.drafts.length > 0}
          >
            <div class="scrollbar-none flex flex-col gap-2.5 overflow-y-auto">
              <For each={props.drafts}>
                {(draft) => (
                  <div
                    class="flex flex-col gap-2 rounded-2xl border border-border bg-background p-3.5"
                    data-testid={`held-${draft.id}`}
                  >
                    <div class="flex items-baseline justify-between gap-2">
                      <span class="font-semibold text-body-sm text-foreground">
                        {draft.customerName ?? "Tanpa nama"}
                      </span>
                      <span class="font-bold text-body-sm text-primary tabular-nums dark:text-accent">
                        {formatRupiah(draft.total)}
                      </span>
                    </div>
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-caption text-muted-foreground">
                        {summary(draft)} · {age(draft.createdAt)}
                        <Show when={draft.note}>
                          {" · "}
                          <span class="italic">{draft.note}</span>
                        </Show>
                      </span>
                      <span class="text-caption text-faint-foreground">
                        #{draft.orderNumber}
                      </span>
                    </div>
                    <div class="flex gap-2">
                      <Button
                        look="outline"
                        onClick={() => props.onContinue(draft.id)}
                        size="sm"
                        tone="neutral"
                        type="button"
                      >
                        Lanjutkan
                      </Button>
                      <Button
                        onClick={() => props.onPay(draft.id)}
                        size="sm"
                        type="button"
                      >
                        Bayar
                      </Button>
                      <Button
                        look="outline"
                        onClick={() => {
                          props.onAbandon(draft.id);
                          toast.success("Pesanan dibatalkan");
                        }}
                        size="sm"
                        tone="danger"
                        type="button"
                      >
                        Batal
                      </Button>
                    </div>
                  </div>
                )}
              </For>
            </div>
          </Show>
        </div>
      </div>
    </Show>
  );
}
