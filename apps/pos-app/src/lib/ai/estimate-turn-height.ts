import {
  clearCache,
  layout,
  type PreparedText,
  prepare,
} from "@chenglou/pretext";
import type { AiTurn } from "./chat-store";

// Ported from sakti-code's estimate-turn-height.ts, adapted to the
// assistant's AiTurn model and its Tailwind classes. Pretext measures
// real wrapped text height via Intl.Segmenter; ResizeObserver corrects
// any drift for rendered items (estimates only matter offscreen).

// ── Font constants ──────────────────────────────────────────────────
// Tailwind text-sm: 14px / 20px line-height
const BODY_FONT =
  '14px ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const BODY_LINE_HEIGHT = 20;
// Tailwind text-sm leading-relaxed: 14px * 1.625 ≈ 22.75
const THINKING_LINE_HEIGHT = 22.75;

// ── Layout constants (px) — must match the assistant page CSS ───────
const THREAD_PADDING_X = 32; // px-4 on each virtual item wrapper
const BUBBLE_PADDING_Y = 16; // py-2 question/answer bubble
const BUBBLE_PADDING_X = 24; // px-3
const BUBBLE_BORDER = 2; // answer bubble border (border-y)
const QUESTION_MAX_WIDTH = 0.85; // max-w-[85%]
const STEP_HEADER_HEIGHT = 24; // collapsible trigger row
const THINKING_CONTENT_MAX = 200; // max-h-[200px] content box
const TOOL_ROW_HEIGHT = 28;
const PART_GAP = 8; // gap-2 between parts
const TURN_CHILD_GAP = 8; // question bubble -> steps gap
const TURN_SPACING = 16; // padding-bottom on the item wrapper (space-y-4)
const ERROR_HEIGHT = 36; // error banner single line
const WAITING_HEIGHT = 28; // "Menyusun jawaban…" line
const ANSWER_GAP = 8; // steps -> answer

// ── Pretext cache ───────────────────────────────────────────────────
const hasSegmenter = typeof Intl !== "undefined" && "Segmenter" in Intl;
const preparedCache = new Map<string, PreparedText>();

function getPrepared(text: string, font: string): PreparedText | null {
  if (!hasSegmenter) {
    return null;
  }
  const key = `${font}:${text}`;
  const cached = preparedCache.get(key);
  if (cached) {
    return cached;
  }
  const prepared = prepare(text, font, {
    letterSpacing: 0,
    whiteSpace: "pre-wrap",
  });
  preparedCache.set(key, prepared);
  return prepared;
}

function fallbackTextHeight(
  text: string,
  width: number,
  lineHeight: number
): number {
  const avgCharWidth = 7;
  const charsPerLine = Math.max(1, Math.floor(width / avgCharWidth));
  let height = 0;
  for (const paragraph of text.split("\n")) {
    const lineCount = Math.max(1, Math.ceil(paragraph.length / charsPerLine));
    height += lineCount * lineHeight;
  }
  return height;
}

function measureText(
  text: string,
  font: string,
  width: number,
  lineHeight: number
): number {
  const trimmed = text.trim();
  if (!trimmed) {
    return lineHeight;
  }
  // Pretext needs a canvas for real measurement; environments without one
  // (jsdom, constrained webviews) throw — degrade to the char-width estimate.
  try {
    const prepared = getPrepared(trimmed, font);
    if (!prepared) {
      return Math.max(
        lineHeight,
        fallbackTextHeight(trimmed, width, lineHeight)
      );
    }
    return Math.max(
      lineHeight,
      layout(prepared, Math.max(1, width), lineHeight).height
    );
  } catch {
    return Math.max(lineHeight, fallbackTextHeight(trimmed, width, lineHeight));
  }
}

// ── Per-part height ─────────────────────────────────────────────────

function estimatePartHeight(
  part: AiTurn["parts"][number],
  textWidth: number
): number {
  if (part.type === "text") {
    return (
      BUBBLE_PADDING_Y +
      BUBBLE_BORDER +
      measureText(
        part.text,
        BODY_FONT,
        textWidth - BUBBLE_PADDING_X,
        BODY_LINE_HEIGHT
      )
    );
  }
  if (part.type === "thinking") {
    // Header row + capped content box (the box scrolls internally past 200px).
    const content = Math.min(
      THINKING_CONTENT_MAX,
      measureText(
        part.text,
        BODY_FONT,
        textWidth - BUBBLE_PADDING_X,
        THINKING_LINE_HEIGHT
      )
    );
    return STEP_HEADER_HEIGHT + content;
  }
  return TOOL_ROW_HEIGHT;
}

// ── Turn height estimation ──────────────────────────────────────────

export function estimateTurnHeight(turn: AiTurn, scrollWidth: number): number {
  const contentWidth = Math.max(1, scrollWidth - THREAD_PADDING_X);
  let height = TURN_SPACING;

  // User question bubble (max-w-[85%], px-3 py-2).
  height +=
    BUBBLE_PADDING_Y +
    measureText(
      turn.question,
      BODY_FONT,
      Math.max(1, contentWidth * QUESTION_MAX_WIDTH - BUBBLE_PADDING_X),
      BODY_LINE_HEIGHT
    );
  height += TURN_CHILD_GAP;

  if (turn.status === "streaming" && turn.parts.length === 0) {
    height += WAITING_HEIGHT;
  }

  let first = true;
  for (const part of turn.parts) {
    if (!first) {
      height += PART_GAP;
    }
    first = false;
    height += estimatePartHeight(part, contentWidth);
  }

  if (turn.status === "error") {
    if (turn.parts.length > 0) {
      height += ANSWER_GAP;
    }
    height += ERROR_HEIGHT;
  }

  return Math.ceil(height);
}

export function clearPretextCache(): void {
  preparedCache.clear();
  clearCache();
}
