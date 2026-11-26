import { createSignal, Show } from "solid-js";
import { toast } from "solid-sonner";
import {
  AdaptiveDialog,
  AdaptiveDialogContent,
} from "~/components/ui/adaptive-dialog";
import { Button } from "~/components/ui/button";
import { NumberField, NumberFieldInput } from "~/components/ui/number-field";
import {
  TextField,
  TextFieldInput,
  TextFieldLabel,
} from "~/components/ui/text-field";

interface CustomItemDialogProps {
  onClose: () => void;
  /** Commits the line: receives the trimmed name and the whole-Rupiah price. */
  onConfirm: (name: string, price: number) => void;
  open: boolean;
}

/**
 * "Item Bebas" — a free-form order line typed at the register for
 * something the catalog doesn't cover (custom portions, ad-hoc orders).
 * Lands in the cart like any product line and flows through the normal
 * payment, receipt, and reporting paths.
 */
export function CustomItemDialog(props: CustomItemDialogProps) {
  const [name, setName] = createSignal("");
  const [price, setPrice] = createSignal(0);

  const valid = () => name().trim().length > 0 && price() > 0;

  const confirm = () => {
    if (!valid()) {
      toast.error("Isi nama dan harga dulu");
      return;
    }
    props.onConfirm(name().trim(), price());
    setName("");
    setPrice(0);
    props.onClose();
  };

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
            Item Bebas
          </h2>
          <p class="text-caption text-muted-foreground">
            Pesanan di luar katalog — ketik nama dan harganya
          </p>
        </div>

        <div class="flex flex-col gap-4 py-2">
          <TextField onChange={setName} value={name()}>
            <TextFieldLabel>Nama Item</TextFieldLabel>
            <TextFieldInput
              data-testid="custom-item-name"
              onKeyDown={(e: KeyboardEvent) => {
                if (e.key === "Enter" && valid()) {
                  confirm();
                }
              }}
              placeholder="Misal: Nasi Porsi Besar"
            />
          </TextField>
          <NumberField>
            <span class="font-medium text-body-sm text-foreground">Harga</span>
            <NumberFieldInput
              ariaLabel="Harga"
              data-testid="custom-item-price"
              onChange={setPrice}
              placeholder="0"
              value={price()}
            />
          </NumberField>
        </div>

        <Show when={valid()}>
          <Button class="rounded-2xl" onClick={confirm} size="lg" type="button">
            Tambahkan ke Keranjang
          </Button>
        </Show>
      </AdaptiveDialogContent>
    </AdaptiveDialog>
  );
}
