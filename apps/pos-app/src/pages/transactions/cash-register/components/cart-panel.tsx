import { outletChargeConfig } from "~/lib/auth/session";
import type { CartLine } from "~/lib/sales/types";
import { computeTotals } from "~/lib/sales/types";
import { CartList } from "./cart-list";
import { CartTotals } from "./cart-totals";

interface CartPanelProps {
  readonly lines: readonly CartLine[];
  readonly onCustom: () => void;
  readonly onDecrement: (lineId: string) => void;
  readonly onIncrement: (lineId: string) => void;
  readonly onPay: () => void;
  readonly onProcess: () => void;
}

export const CartPanel = (props: CartPanelProps) => {
  const totalItems = () => props.lines.reduce((s, l) => s + l.qty, 0);
  const totals = () => {
    const config = outletChargeConfig();
    return computeTotals(props.lines, {
      taxPercent: config.useTax ? config.taxPercentage : 0,
      servicePercent: config.useServiceCharge
        ? config.serviceChargePercentage
        : 0,
    });
  };

  return (
    <>
      <div class="flex h-header shrink-0 items-center justify-between border-border border-b px-5">
        <span class="font-bold font-display text-foreground text-lg tracking-snug">
          Keranjang
        </span>
        <span class="rounded-full bg-muted px-2.5 py-[2px] font-semibold text-caption text-muted-foreground tracking-wide">
          {totalItems()} item
        </span>
      </div>

      <div class="scrollbar-none flex flex-1 flex-col overflow-y-auto px-5 py-3">
        <CartList
          lines={props.lines}
          onDecrement={props.onDecrement}
          onIncrement={props.onIncrement}
        />
      </div>

      <CartTotals
        disabled={props.lines.length === 0}
        onCustom={props.onCustom}
        onPay={props.onPay}
        onProcess={props.onProcess}
        totals={totals()}
      />
    </>
  );
};
