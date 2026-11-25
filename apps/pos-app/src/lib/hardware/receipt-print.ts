import { getOutletReceiptHeader } from "~/db/outlets";
import type { CompletedOrder } from "~/lib/sales/types";
import { createLogger } from "~/lib/utils";
import { getSavedPrinters, printReceipt } from "./printer";
import { getReceiptSettings, type ReceiptSettings } from "./receipt-settings";

const log = createLogger({ domain: "PRINTER", module: "receipt-print" });
const BRAND = "UMKM Smart";

/** 58 mm thermal paper ≈ 32 monospace columns. */
const WIDTH = 32;

const rupiah = (value: number): string =>
  Math.round(value).toLocaleString("id-ID");

const row = (left: string, right: string): string => {
  const pad = Math.max(1, WIDTH - left.length - right.length);
  return left + " ".repeat(pad) + right;
};

const divider = "-".repeat(WIDTH);

/** Multiline free text (header/footer) → one centered ESC/POS line per
    source line, blank lines included so spacing survives printing. */
const centeredLines = (text: string): readonly string[] =>
  text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => `[C]${line.trimEnd()}`);

const METHOD_LABELS: Record<string, string> = {
  cash: "Tunai",
  qris: "QRIS",
  qris_static: "QRIS Statis",
  qris_dynamic: "QRIS Dinamis",
};

const stamp = (order: CompletedOrder): string => {
  const when = new Date(order.createdAt);
  const date = when.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const time = when.toLocaleTimeString("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return `${date} ${time}`;
};

/** ESC/POS-markup text for the customer receipt (58 mm). Header = the
    outlet (nama toko/cabang + alamat); footer = receipt footer text +
    the UMKM Smart brand line. */
export function formatReceiptText(
  order: CompletedOrder,
  settings: ReceiptSettings = getReceiptSettings(),
  header: { address?: string | null; name?: string | null } = {}
): string {
  const lines: string[] = [];
  if (header.name?.trim()) {
    lines.push(`[C]<b>${header.name.trim()}</b>`);
  }
  if (header.address?.trim()) {
    // Wrap long addresses into centered 32-column lines.
    const words = header.address.trim().split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (candidate.length > WIDTH) {
        lines.push(`[C]${current}`);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) {
      lines.push(`[C]${current}`);
    }
  }
  lines.push(`[C]${stamp(order)}`);
  if (settings.headerText.trim()) {
    lines.push(...centeredLines(settings.headerText));
  }
  lines.push(`No: ${order.id}`, divider);
  for (const line of order.lines) {
    lines.push(row(`${line.qty}x ${line.name}`, rupiah(line.qty * line.price)));
  }
  lines.push(divider);
  lines.push(row("Subtotal", rupiah(order.subtotal)));
  if (settings.showTax && order.serviceCharge > 0) {
    lines.push(
      row(
        `Servis ${Math.round(order.serviceChargeRate * 100)}%`,
        rupiah(order.serviceCharge)
      )
    );
  }
  if (settings.showTax && order.tax > 0) {
    lines.push(
      row(`Pajak ${Math.round(order.taxRate * 100)}%`, rupiah(order.tax))
    );
  }
  lines.push(row("<b>TOTAL</b>", `<b>${rupiah(order.total)}</b>`));
  lines.push(
    row(METHOD_LABELS[order.payment.method] ?? "Tunai", rupiah(order.paid))
  );
  if (order.change > 0) {
    lines.push(row("Kembali", rupiah(order.change)));
  }
  lines.push("");
  lines.push(
    ...(settings.footerText.trim()
      ? centeredLines(settings.footerText)
      : ["[C]Terima kasih!"])
  );
  lines.push(`[C]${BRAND}`);
  // Bottom feed — the bridge trims blank lines, so end with a single
  // dot row to force real paper feed below the brand line.
  lines.push("", "[C].");
  return lines.join("\n");
}

/** Kitchen ticket: items and quantities only — no prices, no charges. */
export function formatKitchenTicketText(order: CompletedOrder): string {
  const lines: string[] = [
    "[C]<b>DAPUR</b>",
    `No: ${order.id}`,
    `[C]${stamp(order)}`,
    divider,
  ];
  for (const line of order.lines) {
    lines.push(`${line.qty}x ${line.name}`);
  }
  const totalQty = order.lines.reduce((sum, line) => sum + line.qty, 0);
  lines.push(divider);
  lines.push(`[C]Total item: ${totalQty}`);
  return lines.join("\n");
}

export type AutoPrintResult = "disabled" | "failed" | "no-printer" | "printed";

/** Fire-and-forget safe: never throws, never blocks the payment flow.
    Respects the Cetak Otomatis receipt setting. */
export async function autoPrintReceipt(
  order: CompletedOrder
): Promise<AutoPrintResult> {
  if (!getReceiptSettings().autoPrint) {
    return "disabled";
  }
  const printer = getSavedPrinters().receipt;
  if (!printer) {
    return "no-printer";
  }
  try {
    const header = await getOutletReceiptHeader();
    await printReceipt(
      printer.address,
      formatReceiptText(order, undefined, header)
    );
    log.info("receipt_auto_printed", { order_id: order.id });
    return "printed";
  } catch (error) {
    log.warn("receipt_auto_print_failed", {
      error: String(error),
      order_id: order.id,
    });
    return "failed";
  }
}

export async function autoPrintKitchenTicket(
  order: CompletedOrder
): Promise<AutoPrintResult> {
  const printer = getSavedPrinters().kitchen;
  if (!printer) {
    return "no-printer";
  }
  try {
    await printReceipt(printer.address, formatKitchenTicketText(order));
    log.info("kitchen_auto_printed", { order_id: order.id });
    return "printed";
  } catch (error) {
    log.warn("kitchen_auto_print_failed", {
      error: String(error),
      order_id: order.id,
    });
    return "failed";
  }
}
