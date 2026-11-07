import { describe, expect, test } from "bun:test";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import type { AiDb } from "../context";
import type { ClassifierPort } from "../loop";
import { type RequestDataDeps, runRequestData } from "../request-data";
import { createEmptyBusinessTables } from "./fixture";

const T = { type: "boolean", probability: 0.95 } as const;
const F = { type: "boolean", probability: 0.05 } as const;

/** Scripted snap classifier: answers per call, records the request text. */
function scriptedClassifier(
  rounds: Array<Record<string, unknown>>
): ClassifierPort & { requests: string[] } {
  let i = 0;
  const impl = {
    requests: [] as string[],
    async decide(_state: unknown, question: string) {
      impl.requests.push(question);
      const r = rounds[Math.min(i, rounds.length - 1)];
      i++;
      const clear = (r.clear_intent as { probability: number }).probability;
      return { answers: r, minConfidence: clear } as never;
    },
  };
  return impl as never;
}

async function emptyDb(): Promise<AiDb> {
  const client = createClient({ url: ":memory:" });
  await createEmptyBusinessTables(client);
  return drizzle(client) as never;
}

function deps(
  classifier: ClassifierPort,
  history: Array<{ role: string; text: string }>,
  now = new Date("2026-10-31T15:04:00+07:00")
): RequestDataDeps {
  return {
    classifier,
    history: { messages: history },
    now,
    db: undefined as never,
    ctx: {
      merchantId: "m-1",
      outletId: "o-1",
      role: "owner",
    },
  };
}

describe("runRequestData (GLM-callable snap subagent)", () => {
  test("runs snap on the distilled request and returns tool-data blocks", async () => {
    const db = await emptyDb();
    const classifier = scriptedClassifier([
      {
        need_sales_summary: T,
        need_top_products: F,
        need_low_stock: F,
        need_shift_cash: F,
        need_wallets: F,
        period: "all_time",
        sufficient: F,
        clear_intent: T,
      },
      {
        need_sales_summary: F,
        need_top_products: F,
        need_low_stock: F,
        need_shift_cash: F,
        need_wallets: F,
        period: "all_time",
        sufficient: T,
        clear_intent: T,
      },
    ]);
    const d = deps(classifier, [], new Date("2026-10-31T15:04:00+07:00"));
    d.db = db;
    const result = await runRequestData(d, {
      request: "penjualan produk Ayam Bawang Putih semua waktu",
    });
    // Snap saw the DISTILLED request, not the raw user message.
    expect(classifier.requests[0]).toBe(
      "penjualan produk Ayam Bawang Putih semua waktu"
    );
    // Fresh data embeds as a block.
    expect(result).toContain('<tool-data tool="sales_summary"');
    expect(result).not.toContain("tool-data-ref");
  });

  test("identical data returns a ref instead of re-sending JSON", async () => {
    const client = createClient({ url: ":memory:" });
    await createEmptyBusinessTables(client);
    const db = drizzle(client) as never as AiDb;
    // Seed one completed order so sales_summary returns a stable result.
    const iso = "2026-10-31T10:00:00.000Z";
    await client.execute({
      sql: `INSERT OR IGNORE INTO orders (id, outlet_id, order_number, total_minor_units, payment_method, amount_paid_minor_units, change_amount_minor_units, tax_minor_units, service_charge_minor_units, tax_percentage, service_charge_percentage, status, sync_updated_at, created_at, updated_at)
            VALUES ('o-fix', 'o-1', 'INV-1', 4500000, 'cash', 4500000, 0, 0, 0, 0, 0, 'completed', 1, ?, ?)`,
      args: [iso, iso],
    });

    const rounds = [
      {
        need_sales_summary: T,
        need_top_products: F,
        need_low_stock: F,
        need_shift_cash: F,
        need_wallets: F,
        period: "today",
        sufficient: F,
        clear_intent: T,
      },
      {
        need_sales_summary: F,
        need_top_products: F,
        need_low_stock: F,
        need_shift_cash: F,
        need_wallets: F,
        period: "today",
        sufficient: T,
        clear_intent: T,
      },
    ];

    // Turn 1: fresh block comes back.
    const classifier1 = scriptedClassifier(rounds);
    const d1 = deps(classifier1, [], new Date("2026-10-31T15:04:00+07:00"));
    d1.db = db;
    const first = await runRequestData(d1, { request: "penjualan hari ini" });
    expect(first).toContain('<tool-data tool="sales_summary"');

    // The client persists the annotated message; turn 2's history
    // contains turn 1's assistant answer PLUS the user message with the
    // tool-data block (as the route builds it).
    const storedBlock =
      first.match(/<tool-data[\s\S]*?<\/tool-data>/)?.[0] ?? "";
    const history = [
      { role: "assistant", text: "Jawaban..." },
      {
        role: "user",
        text: `${storedBlock}\n<user>penjualan hari ini</user>`,
      },
    ];

    // Turn 2: same question, nothing changed → ref, no duplicate JSON.
    const classifier2 = scriptedClassifier(rounds);
    const d2 = deps(
      classifier2,
      history,
      new Date("2026-10-31T15:30:00+07:00")
    );
    d2.db = db;
    const second = await runRequestData(d2, { request: "penjualan hari ini" });
    expect(second).toContain('tool-data-ref tool="sales_summary"');
    expect(second).not.toContain("<tool-data tool=");
  });

  test("second call within a turn is capped", async () => {
    const db = await emptyDb();
    const rounds = [
      {
        need_sales_summary: T,
        need_top_products: F,
        need_low_stock: F,
        need_shift_cash: F,
        need_wallets: F,
        period: "today",
        sufficient: F,
        clear_intent: T,
      },
    ];
    const classifier = scriptedClassifier(rounds);
    const d = deps(classifier, [], new Date("2026-10-31T15:04:00+07:00"));
    d.db = db;
    await runRequestData(d, { request: "penjualan hari ini" });
    const second = await runRequestData(d, { request: "stock menipis?" });
    expect(second).toContain("sudah mencapai");
    expect(second).toContain("Gunakan data yang sudah ada");
  });

  test("snap fallback (unclear request) returns an honest no-data message", async () => {
    const db = await emptyDb();
    const classifier = scriptedClassifier([
      {
        need_sales_summary: F,
        need_top_products: F,
        need_low_stock: F,
        need_shift_cash: F,
        need_wallets: F,
        period: "today",
        sufficient: F,
        clear_intent: F,
      },
    ]);
    const d = deps(classifier, [], new Date("2026-10-31T15:04:00+07:00"));
    d.db = db;
    const result = await runRequestData(d, { request: "entahlah" });
    // No floor anymore: an unclear request simply ends with no data and
    // an honest message — GLM decides what to tell the user.
    expect(result.toLowerCase()).toContain("tidak ada data");
  });
});
