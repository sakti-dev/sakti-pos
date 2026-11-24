import { invoke } from "@tauri-apps/api/core";

/** A Bluetooth-paired thermal printer as reported by the native plugin. */
export interface PairedPrinter {
  readonly address: string;
  readonly name: string;
}

/** Printer roles — struk pembayaran vs tiket dapur, each its own device. */
export type PrinterRole = "receipt" | "kitchen";

export interface SavedPrinters {
  readonly kitchen: PairedPrinter | null;
  readonly receipt: PairedPrinter | null;
}

const STORAGE_KEY = "umkm:thermal-printers";
/** Pre-roles single-printer key; migrated into the receipt slot once. */
const LEGACY_KEY = "umkm:thermal-printer";

const readSaved = (): SavedPrinters => {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<SavedPrinters>;
      return {
        kitchen:
          parsed.kitchen && typeof parsed.kitchen.address === "string"
            ? parsed.kitchen
            : null,
        receipt:
          parsed.receipt && typeof parsed.receipt.address === "string"
            ? parsed.receipt
            : null,
      };
    } catch {
      /* fall through to legacy */
    }
  }
  // One-time migration: the pre-roles assignment becomes the receipt slot.
  const legacy = localStorage.getItem(LEGACY_KEY);
  if (legacy) {
    try {
      const parsed = JSON.parse(legacy) as Partial<PairedPrinter>;
      if (typeof parsed.address === "string") {
        const migrated: SavedPrinters = {
          kitchen: null,
          receipt: { address: parsed.address, name: parsed.name ?? "" },
        };
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        localStorage.removeItem(LEGACY_KEY);
        return migrated;
      }
    } catch {
      /* ignore corrupt legacy value */
    }
  }
  return { kitchen: null, receipt: null };
};

/** The device's printer assignments — hardware is per-device, so they live
    in localStorage (never synced). */
export const getSavedPrinters = (): SavedPrinters => readSaved();

export const savePrinterForRole = (
  role: PrinterRole,
  printer: PairedPrinter
): void => {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ ...readSaved(), [role]: printer })
  );
};

export const clearPrinterRole = (role: PrinterRole): void => {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({ ...readSaved(), [role]: null })
  );
};

/** Paired Bluetooth printers — requires the BT permissions on Android 12+. */
export const listPairedPrinters = (): Promise<PairedPrinter[]> =>
  invoke<PairedPrinter[]>("list_paired_thermal_printers");

export const requestBluetoothPermission = (): Promise<void> =>
  invoke<void>("request_bluetooth_permission");

/** Connect + print a test page to the given address. */
export const testPrinter = (address: string): Promise<void> =>
  invoke<void>("test_thermal_printer", { address });

/** Print ESC/POS-formatted text (plain + [C]/<b> markup) to the address. */
export const printReceipt = (
  address: string,
  formattedText: string
): Promise<void> =>
  invoke<void>("print_thermal_receipt", { address, formattedText });
