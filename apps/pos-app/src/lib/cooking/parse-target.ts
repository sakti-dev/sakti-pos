/**
 * Free-unit target parsing for the batch cook timer: bare numbers are
 * minutes, `s`/`m`/`h` suffixes override the unit, compound values
 * accumulate ("1h30m"). Returns milliseconds, or null when the input is
 * not recognizable — the formisch validator surfaces that as
 * "Format salah. Contoh: 9, 50s, 1h30m".
 */
const UNIT_MS: Record<string, number> = {
  s: 1000,
  m: 60_000,
  h: 3_600_000,
};

const BARE_NUMBER_RE = /^\d+$/;
const UNIT_PAIRS_RE = /^(?:\d+\s*[smh]\s*)+$/;
const UNIT_TOKEN_RE = /(\d+)\s*([smh])/g;

export function parseTargetMs(input: string): number | null {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) {
    return null;
  }
  // Bare number defaults to minutes (the original UX: "9" = 9 minutes).
  if (BARE_NUMBER_RE.test(trimmed)) {
    return toMillis(Number(trimmed), "m");
  }
  // Otherwise: one or more number+unit pairs, e.g. "1h30m", "2h15s".
  if (!UNIT_PAIRS_RE.test(trimmed)) {
    return null;
  }
  let total = 0;
  for (const [, rawCount, unit] of trimmed.matchAll(UNIT_TOKEN_RE)) {
    total += Number(rawCount) * (UNIT_MS[unit] ?? 0);
  }
  return total > 0 ? total : null;
}

function toMillis(count: number, unit: string): number | null {
  if (!Number.isFinite(count) || count <= 0) {
    return null;
  }
  const millis = count * (UNIT_MS[unit] ?? 0);
  return millis > 0 ? millis : null;
}
