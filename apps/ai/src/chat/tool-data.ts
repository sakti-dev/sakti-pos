/**
 * Tool-data block format (message-history data contract).
 *
 * The stored user message doubles as GLM's data source AND the client's
 * render source, so every part is marked:
 *
 *   <tool-data tool="sales_summary" period="today" fetchedAt="...">JSON</tool-data>
 *   <tool-data-ref tool="sales_summary" period="today"/>
 *   <user>kalau rinciannya per metode pembayaran gimana?</user>
 *
 * - <tool-data> = fresh result, embedded this turn.
 * - <tool-data-ref> = the tool ran, but the result is byte-identical to
 *   a block already in raw history — GLM reuses that copy, we skip the
 *   duplicate JSON (prompt tokens + context rot win).
 * - <user> = only what the client renders in the chat bubble.
 * - Old messages without markers parse as "no blocks" → always embed
 *   fresh. Parse failures degrade to normal fetches. Never wrong data.
 */

/** One tool's data extracted from (or built for) a stored message. */
export interface ToolDataBlock {
  fetchedAt: string;
  /** The JSON payload (compact string form). */
  json: string;
  period: string;
  tool: string;
}

export interface ToolDataRef {
  period: string;
  tool: string;
}

const BLOCK_RE =
  /<tool-data tool="([^"]+)" period="([^"]+)" fetchedAt="([^"]+)">([\s\S]*?)<\/tool-data>/g;
const REF_RE = /<tool-data-ref tool="([^"]+)" period="([^"]+)"\/>/g;

/** Scan text for embedded tool-data blocks. Malformed tags are ignored. */
export function parseToolDataBlocks(text: string): ToolDataBlock[] {
  const blocks: ToolDataBlock[] = [];
  for (const m of text.matchAll(BLOCK_RE)) {
    blocks.push({
      tool: m[1],
      period: m[2],
      fetchedAt: m[3],
      json: m[4].trim(),
    });
  }
  return blocks;
}

/** Scan text for tool-data references (skip markers). */
export function parseToolDataRefs(text: string): ToolDataRef[] {
  const refs: ToolDataRef[] = [];
  for (const m of text.matchAll(REF_RE)) {
    refs.push({ tool: m[1], period: m[2] });
  }
  return refs;
}

/** Extract only the user-visible text (UI render contract). */
export function extractUserText(text: string): string {
  const m = /<user>([\s\S]*?)<\/user>/.exec(text);
  return m ? m[1].trim() : text;
}

/** Serialize one fresh result as an embedded block. */
export function formatToolDataBlock(
  tool: string,
  period: string,
  fetchedAt: string,
  data: unknown
): string {
  const json = JSON.stringify(data);
  return `<tool-data tool="${tool}" period="${period}" fetchedAt="${fetchedAt}">${json}</tool-data>`;
}

/** Serialize a skip marker. */
export function formatToolDataRef(tool: string, period: string): string {
  return `<tool-data-ref tool="${tool}" period="${period}"/>`;
}

/** Full annotated user message: data parts first, question last. */
export function formatUserMessage(parts: {
  blocks: Array<{
    tool: string;
    period: string;
    fetchedAt: string;
    data: unknown;
  }>;
  refs: Array<{ tool: string; period: string }>;
  question: string;
}): string {
  const out: string[] = [];
  for (const b of parts.blocks) {
    out.push(formatToolDataBlock(b.tool, b.period, b.fetchedAt, b.data));
  }
  for (const r of parts.refs) {
    out.push(formatToolDataRef(r.tool, r.period));
  }
  out.push(`<user>${parts.question}</user>`);
  return out.join("\n");
}

/**
 * Compare a fresh result against history's last block for the same
 * tool+period. Exact data equality (JSON bytes) — metadata attrs like
 * fetchedAt don't participate. History miss → null.
 */
export function findMatchingHistoryBlock(
  history: string[],
  tool: string,
  period: string,
  freshData: unknown
): ToolDataBlock | null {
  const freshJson = JSON.stringify(freshData);
  // Most recent message first; within a message, last block wins.
  for (const text of history) {
    const blocks = parseToolDataBlocks(text);
    for (let i = blocks.length - 1; i >= 0; i--) {
      const b = blocks[i];
      if (b.tool === tool && b.period === period && b.json === freshJson) {
        return b;
      }
    }
  }
  return null;
}
