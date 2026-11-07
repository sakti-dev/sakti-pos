import { describe, expect, test } from "bun:test";
import type { LoopState } from "../../tools/loop";
import { buildAnnotatedPrompt, stateToolPayloads } from "../annotated-prompt";
import {
  extractUserText,
  findMatchingHistoryBlock,
  formatToolDataBlock,
  formatToolDataRef,
  formatUserMessage,
  parseToolDataBlocks,
  parseToolDataRefs,
  type ToolDataBlock,
} from "../tool-data";

const BLOCK_JSON = '{"salesSummary":{"orderCount":12}}';

function block(over: Partial<ToolDataBlock> = {}): ToolDataBlock {
  return {
    tool: "sales_summary",
    period: "today",
    fetchedAt: "2026-10-31T10:00:00+07:00",
    json: BLOCK_JSON,
    ...over,
  };
}

describe("tool-data format roundtrip", () => {
  test("block serializes and parses back", () => {
    const text = formatToolDataBlock(
      "sales_summary",
      "today",
      "2026-10-31T10:00:00+07:00",
      {
        salesSummary: { orderCount: 12 },
      }
    );
    const blocks = parseToolDataBlocks(text);
    expect(blocks.length).toBe(1);
    expect(blocks[0].tool).toBe("sales_summary");
    expect(blocks[0].period).toBe("today");
    expect(blocks[0].json).toBe(BLOCK_JSON);
  });

  test("ref serializes and parses back", () => {
    const refs = parseToolDataRefs(
      formatToolDataRef("top_products", "this_week")
    );
    expect(refs).toEqual([{ tool: "top_products", period: "this_week" }]);
  });

  test("multiple blocks in one message all parse", () => {
    const text = [
      formatToolDataBlock("sales_summary", "today", "x", { a: 1 }),
      formatToolDataBlock("top_products", "today", "y", { b: 2 }),
      formatToolDataRef("low_stock", "all_time"),
      "<user>berapa?</user>",
    ].join("\n");
    expect(parseToolDataBlocks(text).length).toBe(2);
    expect(parseToolDataRefs(text).length).toBe(1);
  });

  test("extractUserText returns only the user question", () => {
    const text = formatUserMessage({
      blocks: [
        {
          tool: "sales_summary",
          period: "today",
          fetchedAt: "x",
          data: { a: 1 },
        },
      ],
      refs: [],
      question: "berapa penjualan?",
    });
    expect(extractUserText(text)).toBe("berapa penjualan?");
  });
});

describe("findMatchingHistoryBlock", () => {
  const history = [
    '<tool-data tool="sales_summary" period="today" fetchedAt="x">' +
      BLOCK_JSON +
      "</tool-data>\n<user>penjualan?</user>",
  ];

  test("identical data matches (attrs ignored)", () => {
    const m = findMatchingHistoryBlock(history, "sales_summary", "today", {
      salesSummary: { orderCount: 12 },
    });
    expect(m?.fetchedAt).toBe("x");
  });

  test("different data does not match", () => {
    const m = findMatchingHistoryBlock(history, "sales_summary", "today", {
      salesSummary: { orderCount: 13 },
    });
    expect(m).toBeNull();
  });

  test("different period does not match", () => {
    const m = findMatchingHistoryBlock(history, "sales_summary", "this_week", {
      salesSummary: { orderCount: 12 },
    });
    expect(m).toBeNull();
  });

  test("empty history → null", () => {
    expect(
      findMatchingHistoryBlock([], "sales_summary", "today", { a: 1 })
    ).toBeNull();
  });
});

describe("stateToolPayloads", () => {
  test("maps only present tools with the state period", () => {
    const state = {
      period: "this_week",
      salesSummary: { orderCount: 1 },
      lowStock: [],
    } as unknown as LoopState;
    const payloads = stateToolPayloads(state);
    expect(payloads).toEqual([
      { tool: "sales_summary", period: "this_week", data: { orderCount: 1 } },
      { tool: "low_stock", period: "all_time", data: [] },
    ]);
  });
});

describe("buildAnnotatedPrompt", () => {
  test("identical result becomes a ref, new result becomes a block", () => {
    const history = {
      messages: [
        {
          role: "user",
          text:
            '<tool-data tool="sales_summary" period="today" fetchedAt="x">' +
            '{"orderCount":12}' +
            "</tool-data>\n<user>penjualan?</user>",
        },
      ],
    };
    const state = {
      period: "today",
      salesSummary: { orderCount: 12 },
      topProducts: [{ productName: "Kopi", quantitySold: 2, revenue: 30_000 }],
    } as unknown as LoopState;
    const prompt = buildAnnotatedPrompt({
      question: "rinciannya gimana?",
      state,
      history,
      now: new Date("2026-10-31T15:04:00+07:00"),
    });
    expect(prompt).toContain(
      '<tool-data-ref tool="sales_summary" period="today"/>'
    );
    expect(prompt).toContain('<tool-data tool="top_products"');
    expect(prompt).toContain("<user>rinciannya gimana?</user>");
    // The duplicate JSON must NOT be re-sent.
    expect(prompt).not.toContain(BLOCK_JSON);
  });

  test("no history → everything embeds as blocks", () => {
    const state = {
      period: "today",
      salesSummary: { orderCount: 12 },
    } as unknown as LoopState;
    const prompt = buildAnnotatedPrompt({
      question: "totalnya?",
      state,
      history: { messages: [] },
    });
    expect(prompt).toContain('<tool-data tool="sales_summary" period="today"');
    expect(prompt).not.toContain("tool-data-ref");
  });
});
