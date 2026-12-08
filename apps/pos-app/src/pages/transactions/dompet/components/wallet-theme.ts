import type { WalletType } from "~/db/wallets";

interface WalletCardVisual {
  readonly cardClass: string;
  readonly circleClass: string;
}

const WALLET_CARD_VISUALS: Record<WalletType, WalletCardVisual> = {
  cash: {
    cardClass:
      "bg-gradient-to-br from-primary-hover to-primary text-primary-foreground",
    circleClass: "bg-accent/20",
  },
  bank: {
    cardClass:
      "bg-gradient-to-br from-status-info to-status-info/80 text-status-info-foreground",
    circleClass: "bg-white/15",
  },
  qris: {
    cardClass:
      "bg-gradient-to-br from-banner-from to-banner-to text-primary-foreground",
    circleClass: "bg-white/15",
  },
};

export function walletCardVisual(type: WalletType): WalletCardVisual {
  return WALLET_CARD_VISUALS[type] ?? WALLET_CARD_VISUALS.cash;
}
