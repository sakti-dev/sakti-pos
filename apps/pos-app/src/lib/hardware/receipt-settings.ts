/** Receipt content settings — header/footer text + print toggles.
    Device-local (localStorage): the receipt is printed by THIS device's
    printer, so the settings that shape it live here too. */

export interface ReceiptSettings {
  /** Auto-print the struk when a payment is approved. */
  readonly autoPrint: boolean;
  /** Printed under the brand, before the items. Empty = omitted. */
  readonly footerText: string;
  readonly headerText: string;
  /** Print the tax rows (skipped when the warung has no tax anyway). */
  readonly showTax: boolean;
}

const DEFAULTS: ReceiptSettings = {
  autoPrint: true,
  footerText: "Terima kasih!",
  headerText: "",
  showTax: true,
};

const STORAGE_KEY = "umkm:receipt-settings";

export const getReceiptSettings = (): ReceiptSettings => {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    return DEFAULTS;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<ReceiptSettings>;
    return {
      autoPrint: parsed.autoPrint ?? DEFAULTS.autoPrint,
      footerText: parsed.footerText ?? DEFAULTS.footerText,
      headerText: parsed.headerText ?? DEFAULTS.headerText,
      showTax: parsed.showTax ?? DEFAULTS.showTax,
    };
  } catch {
    return DEFAULTS;
  }
};

export const saveReceiptSettings = (settings: ReceiptSettings): void => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
};
