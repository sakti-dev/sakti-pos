import { useNavigate, useSearchParams } from "@solidjs/router";
import { createResource, createSignal, type JSX, Show } from "solid-js";
import { SubPageShell } from "~/components/layout/sub-page-shell/sub-page-shell";
import { Button } from "~/components/ui/button";
import {
  TextField,
  TextFieldInput,
  TextFieldLabel,
} from "~/components/ui/text-field";
import { listDiningTables } from "~/db/dining";
import * as sale from "~/lib/sales/sale-session";

/** Hold subpage — replaces the old ProcessModeDialog hold form. The cart
    is untouched (it lives in the sale session); all fields are optional
    and the confirm button is NEVER disabled: a hold exists so the order
    is never forgotten, not to fill forms. */
export function HoldTabPage(): JSX.Element {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [tables] = createResource(listDiningTables);
  // Table arrives from the picker round-trip (?table=<id>), or from the
  // continued tab's stored seat.
  const [pickedTableId] = createSignal<string | null>(
    (searchParams.table as string | undefined) ?? sale.activeDraftTableId()
  );
  const [customerName, setCustomerName] = createSignal(
    sale.activeDraftCustomer() ?? ""
  );
  const [note, setNote] = createSignal(sale.activeDraftNote() ?? "");
  const [holding, setHolding] = createSignal(false);

  const pickedTable = () =>
    tables()?.find((t) => t.id === pickedTableId()) ?? null;

  const confirmHold = async () => {
    setHolding(true);
    try {
      await sale.holdDraft({
        customerName: customerName().trim() || undefined,
        note: note().trim() || undefined,
        tableId: pickedTableId() ?? undefined,
      });
      // Replace: the register sits behind an emptied cart — hardware back
      // from Transaksi must not reopen it (same rule as the old dialog).
      navigate("/transactions", { replace: true });
    } finally {
      setHolding(false);
    }
  };

  const confirmLabel = (): string => {
    if (holding()) {
      return "Menahan…";
    }
    const table = pickedTable();
    return table ? `Tahan di ${table.label}` : "Tahan Pesanan";
  };

  return (
    <SubPageShell backHref="/transactions/cash-register" title="Tahan Pesanan">
      <div class="flex flex-col gap-5 p-4">
        <Show
          fallback={
            <p class="text-caption text-muted-foreground">
              Belum ada meja terdaftar — tab tetap bisa ditahan dengan nama
              saja.
            </p>
          }
          when={(tables()?.length ?? 0) > 0}
        >
          <div>
            <p class="mb-1.5 font-semibold text-caption text-muted-foreground">
              Meja <span class="text-faint-foreground">(opsional)</span>
            </p>
            <button
              class="flex w-full items-center gap-3 rounded-xl border border-border bg-card px-3.5 py-3 text-left transition-colors hover:border-primary/30"
              onClick={() => navigate("/transactions/cash-register/hold/pick")}
              type="button"
            >
              <span class="flex-1 font-semibold text-body-sm text-foreground">
                {pickedTable()
                  ? `${pickedTable()!.label} · ${pickedTable()!.seats} kursi`
                  : "Belum pilih meja"}
              </span>
              <span class="font-semibold text-caption text-primary">
                Pilih meja →
              </span>
            </button>
          </div>
        </Show>

        <TextField onChange={setCustomerName} value={customerName()}>
          <TextFieldLabel>
            Nama customer <span class="text-faint-foreground">(opsional)</span>
          </TextFieldLabel>
          <TextFieldInput
            data-testid="hold-name"
            onKeyDown={(e: KeyboardEvent) => {
              if (e.key === "Enter") {
                confirmHold().catch(() => undefined);
              }
            }}
            placeholder='Misal: "Ibu Sari"'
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
                confirmHold().catch(() => undefined);
              }
            }}
            placeholder="Misal: nasi nya porsi besar"
          />
        </TextField>

        <Button
          class="rounded-2xl"
          data-testid="hold-confirm"
          disabled={holding()}
          onClick={() => {
            confirmHold().catch(() => undefined);
          }}
          size="lg"
          type="button"
        >
          {confirmLabel()}
        </Button>
      </div>
    </SubPageShell>
  );
}

export default HoldTabPage;
