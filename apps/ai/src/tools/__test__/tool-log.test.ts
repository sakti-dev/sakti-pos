import { describe, expect, test, vi } from "vitest";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import type { ClassifierPort } from "../loop";
import { runLoop } from "../loop";
import { createEmptyBusinessTables } from "./fixture";

const T = { type: "boolean", probability: 0.95 } as const;
const F = { type: "boolean", probability: 0.05 } as const;
const TODAY = { type: "choice", choice: "today" } as const;

describe("tool logging (4.7)", () => {
  test("logs [AI:CHAT:TOOL] with tool name, duration, ids — no message text", async () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    const client = createClient({ url: ":memory:" });
    await createEmptyBusinessTables(client);
    const db = drizzle(client, { schema: {} as never }) as never;
    const classifier: ClassifierPort = {
      async decide() {
        return {
          answers: {
            need_sales_summary: T,
            need_low_stock: T,
            need_top_products: F,
            need_shift_cash: F,
            need_wallets: F,
            need_sales_trend: { type: "boolean", probability: 0.05 },
            need_category_sales: { type: "boolean", probability: 0.05 },
            need_expenses: { type: "boolean", probability: 0.05 },
            need_recipes: { type: "boolean", probability: 0.05 },
    need_product_sales: { type: "boolean", probability: 0.05 },
            period: TODAY,
            sufficient: T,
            clear_intent: T,
          },
          minConfidence: 0.95,
        };
      },
    };
    await runLoop(
      db,
      { merchantId: "m-9", outletId: "o-9", role: "owner" },
      classifier,
      "secret question words"
    );

    const toolLines = spy.mock.calls
      .map((c) => String(c[0]))
      .filter((l) => l.includes("[AI:CHAT:TOOL]"));
    expect(toolLines).toHaveLength(2);
    const parsed = toolLines.map(
      (l) => JSON.parse(l) as Record<string, unknown>
    );
    expect(parsed.map((p) => p.tool).sort()).toEqual([
      "low_stock",
      "sales_summary",
    ]);
    expect(parsed[0]?.merchant_id).toBe("m-9");
    expect(parsed[0]?.outlet_id).toBe("o-9");
    expect(typeof parsed[0]?.duration_ms).toBe("number");
    const all = toolLines.join("\n").toLowerCase();
    expect(all).not.toContain("secret question words");
    spy.mockRestore();
  });
});
