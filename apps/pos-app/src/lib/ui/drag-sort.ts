/**
 * Minimal pointer-based vertical list reordering — mouse AND touch, no
 * dependency (the library install re-resolved the lockfile and broke
 * unrelated packages; this is ~60 lines of pointer math).
 *
 * Usage: spread `onPointerDown` on a drag HANDLE inside the row; the row
 * must carry `data-drag-key`, its siblings (all rows) `data-drag-index`,
 * and both live in one container. Each midpoint crossing calls `onReorder`
 * with the live indexes — the list store mutates, DOM reorders, and the
 * drag continues against the new baseline.
 */
export interface RowDragSort {
  readonly onPointerDown: (event: PointerEvent) => void;
}

export function createRowDragSort(opts: {
  getRow: () => HTMLElement | undefined;
  getContainer: () => HTMLElement | undefined;
  getIndex: () => number;
  onReorder: (from: number, to: number) => void;
}): RowDragSort {
  const onPointerDown = (event: PointerEvent) => {
    const row = opts.getRow();
    const container = opts.getContainer();
    if (!row || !container) {
      return;
    }
    event.preventDefault();
    const handle = event.currentTarget as HTMLElement;
    handle.setPointerCapture(event.pointerId);
    row.style.zIndex = "10";

    let baselineY = event.clientY;
    let currentIndex = opts.getIndex();

    const rowsIn = () =>
      Array.from(container.querySelectorAll<HTMLElement>("[data-drag-index]"));

    const clearVisual = () => {
      row.style.transform = "";
      row.style.zIndex = "";
    };

    const onMove = (ev: PointerEvent) => {
      const dy = ev.clientY - baselineY;
      row.style.transform = `translateY(${dy}px)`;

      const rect = row.getBoundingClientRect();
      const center = rect.top + rect.height / 2;
      // Insertion index = how many siblings' midpoints sit above the
      // dragged row's center.
      const siblings = rowsIn().filter((r) => r !== row);
      let target = 0;
      for (const sibling of siblings) {
        const sibRect = sibling.getBoundingClientRect();
        if (center > sibRect.top + sibRect.height / 2) {
          target += 1;
        }
      }

      if (target !== currentIndex) {
        opts.onReorder(currentIndex, target);
        currentIndex = target;
        // DOM reordered: drop the offset and re-baseline to the pointer.
        clearVisual();
        baselineY = ev.clientY;
      }
    };

    const finish = () => {
      clearVisual();
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", finish);
      handle.removeEventListener("pointercancel", finish);
    };

    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", finish);
    handle.addEventListener("pointercancel", finish);
  };

  return { onPointerDown };
}
