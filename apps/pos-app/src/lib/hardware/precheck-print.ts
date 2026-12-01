/** 58 mm thermal paper ≈ 32 monospace columns (same as receipts). */
const WIDTH = 32;

const rupiah = (value: number): string =>
  Math.round(value).toLocaleString("id-ID");

/** Item row: "2x Ayam Goreng    36.000" — the name wraps, the subtotal
 *  always stays right-aligned on the last line (customer must see it). */
function itemLine(label: string, qty: number, subtotalMinorUnits: number) {
  const price = rupiah(subtotalMinorUnits / 100);
  const head = `${qty}x ${label}`;
  if (head.length + price.length + 1 <= WIDTH) {
    const pad = Math.max(1, WIDTH - head.length - price.length);
    return `${head}${" ".repeat(pad)}${price}`;
  }
  const lines = wrap(head, WIDTH - price.length - 1);
  const last = lines.pop()!;
  const pad = Math.max(1, WIDTH - last.length - price.length);
  return [
    ...lines,
    `${last}${" ".repeat(pad)}${price}`,
  ].join("\n");
}

function wrap(text: string, maxWidth: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (candidate.length > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) {
    lines.push(line);
  }
  return lines;
}

const divider = "-".repeat(WIDTH);

export interface PrecheckItem {
  readonly label: string;
  readonly qty: number;
  readonly subtotalMinorUnits: number;
}

export interface PrecheckData {
  readonly tableName: string;
  /** Order number, if the draft already carries one. */
  readonly label?: string | null;
  readonly items: readonly PrecheckItem[];
}

/** ESC/POS-markup text for the table pre-check ("bill"): item list +
 *  total, explicitly UNPAID — the customer reviews this, then settles at
 *  the counter. No payment method lines: it is not a receipt. */
export function formatPrecheckText(data: PrecheckData): string {
  const lines: string[] = ["[C]** DAFTAR PESANAN **"];
  lines.push(`[C]Meja: ${data.tableName}`);
  if (data.label?.trim()) {
    lines.push(`[C]${data.label}`);
  }
  lines.push(divider);
  let total = 0;
  for (const item of data.items) {
    total += item.subtotalMinorUnits;
    lines.push(itemLine(item.label, item.qty, item.subtotalMinorUnits));
  }
  lines.push(divider);
  const totalText = rupiah(total / 100);
  const pad = Math.max(1, WIDTH - "TOTAL".length - totalText.length);
  lines.push(`TOTAL${" ".repeat(pad)}${totalText}`);
  lines.push("");
  lines.push("[C]* BELUM DIBAYAR *");
  lines.push("[C]Tunjukkan di kasir untuk pembayaran");
  return lines.join("\n");
}
