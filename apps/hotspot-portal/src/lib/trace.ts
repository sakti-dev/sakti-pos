const KEY = "umkm-trace";
const MAX_ENTRIES = 50;

export interface TraceEntry {
  name: string;
  /** epoch ms */
  t: number;
  [key: string]: unknown;
}

/** Append one timing event to the persistent trace (localStorage).
 * Never throws — tracing must not break the flow it measures. */
export const traceEvent = (
  name: string,
  data?: Record<string, unknown>
): void => {
  try {
    const entry: TraceEntry = { name, t: Date.now(), ...data };
    const raw = localStorage.getItem(KEY);
    const list: TraceEntry[] = raw ? JSON.parse(raw) : [];
    list.push(entry);
    localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX_ENTRIES)));
  } catch {
    /* storage full/blocked — tracing is best-effort */
  }
};

/** Oldest-first entries. */
export const traceEntries = (): TraceEntry[] => {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as TraceEntry[]) : [];
  } catch {
    return [];
  }
};

export const traceClear = (): void => {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
};

/** ms between consecutive entries (entry[i+1].t - entry[i].t). */
export const traceGaps = (entries: TraceEntry[]): number[] =>
  entries.slice(1).map((entry, i) => entry.t - entries[i].t);
