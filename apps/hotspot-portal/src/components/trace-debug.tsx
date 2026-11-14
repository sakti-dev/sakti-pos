import { createSignal, For } from "solid-js";

import { traceClear, traceEntries, traceGaps } from "../lib/trace";

const fmt = (ms: number) =>
  ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${ms}ms`;

const ShowEntriesEmpty = () => (
  <li class="label py-1">belum ada event tercatat</li>
);

/** Collapsible timing trace panel — debug tooling, rendered at page bottoms. */
const TraceDebug = () => {
  const [open, setOpen] = createSignal(false);
  const [copied, setCopied] = createSignal(false);
  const copy = () => {
    navigator.clipboard
      .writeText(JSON.stringify(traceEntries()))
      .then(() => setCopied(true))
      .catch(() => null);
  };

  return (
    <details
      class="mt-12 border-t pt-4"
      style={{ "border-color": "var(--color-rule)" }}
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
      }}
    >
      <summary class="label cursor-pointer">debug trace</summary>
      <ol class="mt-3 list-none p-0">
        <For each={open() ? traceEntries() : []}>
          {(entry, index) => (
            <li
              class="border-b py-1"
              style={{ "border-color": "var(--color-rule)" }}
            >
              <span class="cred">{entry.name}</span>
              {index() > 0 && (
                <span class="label ml-2">
                  +
                  {fmt(
                    traceGaps(open() ? traceEntries() : [])[index() - 1] ?? 0
                  )}
                </span>
              )}
              <span class="label ml-2">
                {Object.keys(entry)
                  .filter((key) => key !== "name" && key !== "t")
                  .map((key) => `${key}=${String(entry[key])}`)
                  .join("  ")}
              </span>
            </li>
          )}
        </For>
        <ShowEntriesEmpty />
      </ol>
      <div class="mt-3 flex gap-2">
        <button
          type="button"
          class="btn"
          onClick={() => {
            copy();
          }}
        >
          {copied() ? "Tersalin" : "Salin JSON"}
        </button>
        <button
          type="button"
          class="btn"
          onClick={() => {
            traceClear();
          }}
        >
          Hapus
        </button>
      </div>
    </details>
  );
};

export default TraceDebug;
