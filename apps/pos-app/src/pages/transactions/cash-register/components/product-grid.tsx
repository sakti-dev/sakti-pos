import {
  createEffect,
  createMemo,
  createSignal,
  For,
  type JSX,
  onCleanup,
  Show,
} from "solid-js";
import { PlusIcon } from "~/assets";
import { ProductThumb, resolveAssetUrl } from "~/lib/assets/resolve";
import type { Product } from "~/lib/sales/types";
import { createLogger, formatRupiah } from "~/lib/utils";
import { createVirtualList } from "~/lib/utils/create-virtual-list";
import {
  deriveColumns,
  type GridItem,
  toGridItems,
} from "~/lib/utils/product-grid-items";

const gridLogger = createLogger({ domain: "UI", module: "product_grid" });

interface ProductGridProps {
  readonly onAdd: (id: string) => void;
  readonly products: readonly Product[];
}

/**
 * Virtualized product grid (same hand-rolled engine as the assistant
 * thread): windowed rows, alphabetical letter sections, and a floating
 * letter badge — fast flings stay smooth and the current alphabet
 * section is always visible while hunting a product.
 *
 * The SCROLLER is the ancestor TabsContent (marked data-grid-scroller);
 * this component only renders positioned rows into a sized container.
 */
export const ProductGrid = (props: ProductGridProps): JSX.Element => {
  const [viewportWidth, setViewportWidth] = createSignal(
    typeof window === "undefined" ? 360 : window.innerWidth
  );
  const [scrollerWidth, setScrollerWidth] = createSignal(360);
  const [scrollY, setScrollY] = createSignal(0);

  const columns = (): number => deriveColumns(viewportWidth());

  // contentWidth == clientWidth EXACTLY: the scroller has no horizontal
  // padding, so the estimate matches the rendered height and the
  // ResizeObserver never shifts the layout mid-scroll (no parallax).
  const gridItems = createMemo<GridItem[]>(() =>
    toGridItems(props.products, columns(), scrollerWidth())
  );

  const virtual = createVirtualList<GridItem>({
    estimateSize: (item) => item.size,
    getItemKey: (item) =>
      item.kind === "header"
        ? `h:${item.letter}`
        : `r:${item.letter}:${item.start}:${item.products[0]?.id ?? ""}`,
    items: gridItems,
    overscan: 4,
  });

  const itemAt = (entry: { index: number }): GridItem | undefined =>
    gridItems()[entry.index];

  // Warm the thumbnail URL cache for everything currently mounted —
  // newly-visible rows then render images on their first frame instead
  // of popping in after an async resolve.
  createEffect(() => {
    for (const item of gridItems()) {
      if (item.kind !== "row") {
        continue;
      }
      for (const product of item.products) {
        if (product.imageAssetId) {
          void resolveAssetUrl(product.imageAssetId).catch(() => undefined);
        }
      }
    }
  });

  // Strategic probe: which layer is zero when the grid goes blank?
  createEffect(() => {
    gridLogger.info("grid_state", {
      sticky: stickyLetter() ?? null,
      products: props.products.length,
      items: gridItems().length,
      total_height: Math.round(virtual.state().totalHeight),
      viewport: virtual.scrollElement()?.clientHeight ?? -1,
      scroller_attached: virtual.scrollElement() != null,
      scroller_w: scrollerWidth(),
      scroll_y: Math.round(scrollY()),
      visible: virtual.state().items.length,
    });
  });

  // Responsive columns follow the viewport (same breakpoints the CSS
  // grid classes used: base/sm/lg/xl).
  const onViewportResize = (): void => {
    setViewportWidth(window.innerWidth);
  };
  window.addEventListener("resize", onViewportResize);
  onCleanup(() => window.removeEventListener("resize", onViewportResize));

  // Letter offsets mirror the virtual layout's size math, so the badge
  // can resolve the current section even when its header scrolled out of
  // the rendered window.
  const letterOffsets = createMemo<{ letter: string; start: number }[]>(() => {
    virtual.measureVersion();
    return gridItems()
      .filter(
        (item): item is Extract<GridItem, { kind: "header" }> =>
          item.kind === "header"
      )
      .map(({ letter, start }) => ({ letter, start }));
  });

  /**
   * Virtual-list sticky header: the overlay pins the CURRENT section's
   * letter to the top and translates up as the NEXT section approaches —
   * the classic push-away, done in JS because in-flow sticky can't work
   * inside absolutely-positioned virtual rows. Hidden at the very top,
   * where the in-flow header is already visible.
   */
  /**
   * Sticky letter marker: a pure position INDICATOR, pinned solid at the
   * top — it covers the topmost cards and swaps letters the moment a
   * section boundary crosses the top edge. No push-away: the marker
   * never moves, so it never rides into the search bar and the cards
   * always stay covered (user-approved over iOS-style push-away).
   */
  const stickyLetter = createMemo<string | null>(() => {
    if (props.products.length === 0) {
      return null;
    }
    // Active from the VERY TOP: at rest the overlay covers the in-flow
    // first header exactly, so there is no late-appear jump on scroll.
    const y = scrollY();
    // REAL starts from the virtual layout's visible slice — estimated
    // offsets drift against measured row heights.
    const resolved = resolveStickyLetter(
      virtual.state().items.map((entry, index) => ({
        entry,
        item: gridItems()[index] ?? gridItems()[entry.index],
      })),
      letterOffsets(),
      y
    );
    return resolved?.letter ?? null;
  });

  // Sticky probe: logs letter changes only.
  let lastStickyLetter: string | null = null;
  createEffect(() => {
    const letter = stickyLetter();
    if (letter === lastStickyLetter) {
      return;
    }
    const from = lastStickyLetter;
    lastStickyLetter = letter;
    gridLogger.info("sticky_letter_changed", {
      from,
      to: letter,
      scroll_y: Math.round(scrollY()),
    });
  });

  return (
    <div class="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Sticky letter header — pinned while scrolling its section */}
      <Show when={stickyLetter()}>
        {(letter) => (
          <div
            class="pointer-events-none absolute inset-x-0 top-0 z-10 bg-background px-3"
            data-testid="grid-letter"
          >
            <div class="flex h-10 items-center gap-2">
              <span class="font-bold text-caption-sm text-primary">
                {letter()}
              </span>
              <span class="h-px flex-1 bg-border" />
            </div>
          </div>
        )}
      </Show>

      <Show
        fallback={
          <div class="py-16 text-center font-medium text-body-sm text-muted-foreground">
            Tidak ada menu ditemukan
          </div>
        }
        when={props.products.length > 0}
      >
        <div
          class="scrollbar-none min-h-0 flex-1 overflow-y-auto"
          ref={(el: HTMLDivElement) => {
            // Own scroller: the ref fires per instance, so HMR remounts
            // re-attach cleanly (closest-based capture went stale).
            // overflow-anchor off: Chrome's scroll anchoring fights the
            // virtual layout's size corrections — scroll_y oscillated
            // ±40px at section boundaries without it.
            el.style.overflowAnchor = "none";
            virtual.setScrollElement(el);
            setScrollerWidth(el.clientWidth);
            const observer = new ResizeObserver(() =>
              setScrollerWidth(el.clientWidth)
            );
            observer.observe(el);
            const onScroll = (): void => {
              setScrollY(el.scrollTop);
            };
            el.addEventListener("scroll", onScroll, { passive: true });
            // RO fires once on observe — bump so the viewport-based
            // window recomputes now that a real clientHeight exists.
            requestAnimationFrame(() => virtual.bumpMeasure());
            onCleanup(() => {
              observer.disconnect();
              el.removeEventListener("scroll", onScroll);
            });
          }}
        >
          <div
            ref={(el: HTMLDivElement) => {
              // Measure the CONTAINER's real fractional width — clientWidth
              // rounds to integers and the ~0.7px difference made row
              // estimates drift, which triggered scroll-anchoring jumps.
              setScrollerWidth(el.clientWidth);
              const observer = new ResizeObserver(() =>
                setScrollerWidth(el.clientWidth)
              );
              observer.observe(el);
              onCleanup(() => observer.disconnect());
            }}
            style={{
              height: `${virtual.state().totalHeight}px`,
              position: "relative",
              width: "100%",
            }}
          >
            <For each={virtual.state().items}>
              {(entry) => {
                const item = (): GridItem | undefined => itemAt(entry);
                const rowProducts = (): readonly Product[] => {
                  const it = item();
                  return it?.kind === "row" ? it.products : [];
                };
                const isHeader = (): boolean => item()?.kind === "header";
                const letter = (): string => {
                  const it = item();
                  return it?.kind === "header" ? it.letter : "";
                };
                return (
                  <div
                    ref={(el: HTMLDivElement) => {
                      onCleanup(virtual.observeItem(el, entry.index));
                    }}
                    style={{
                      contain: "content",
                      left: 0,
                      position: "absolute",
                      top: 0,
                      transform: `translateY(${entry.start}px)`,
                      "will-change": "transform",
                      width: "100%",
                    }}
                  >
                    <Show
                      fallback={
                        <ProductRow
                          columns={columns()}
                          onAdd={props.onAdd}
                          products={rowProducts()}
                        />
                      }
                      when={isHeader()}
                    >
                      <div class="flex h-10 items-center gap-2">
                        <span class="font-bold text-caption-sm text-muted-foreground">
                          {letter()}
                        </span>
                        <span class="h-px flex-1 bg-border" />
                      </div>
                    </Show>
                  </div>
                );
              }}
            </For>
          </div>
        </div>
      </Show>
    </div>
  );
};

/** Find the section letter at scroll offset y and where the next
 *  section starts — from the rendered window first (real measured
 *  starts), estimated offsets as fallback. */
function resolveStickyLetter(
  visible: readonly { entry: { start: number }; item: GridItem | undefined }[],
  letterOffsets: readonly { letter: string; start: number }[],
  y: number
): { letter: string; nextHeaderStart: number | undefined } | null {
  let letter: string | null = null;
  let nextHeaderStart: number | undefined;
  for (const { entry, item } of visible) {
    if (!item || item.kind !== "header") {
      continue;
    }
    if (entry.start <= y + 4) {
      letter = item.letter;
    } else {
      nextHeaderStart = entry.start;
      break;
    }
  }
  if (letter === null) {
    // Slice starts past the section header — estimated fallback.
    let prev: string | null = null;
    for (const offset of letterOffsets) {
      if (offset.start <= y + 4) {
        prev = offset.letter;
      } else {
        break;
      }
    }
    letter = prev;
  }
  return letter === null ? null : { letter, nextHeaderStart };
}

function ProductRow(props: {
  columns: number;
  onAdd: (id: string) => void;
  products: readonly Product[];
}): JSX.Element {
  return (
    <div
      class="grid content-start items-start"
      style={{
        "column-gap": "14px",
        "grid-template-columns": `repeat(${props.columns}, minmax(0, 1fr))`,
      }}
    >
      <For each={props.products}>
        {(p) => <ProductCard onAdd={props.onAdd} product={p} />}
      </For>
    </div>
  );
}

function ProductCard(props: {
  onAdd: (id: string) => void;
  product: Product;
}): JSX.Element {
  return (
    <button
      aria-label={`${props.product.name} ${props.product.priceDisplay ?? formatRupiah(props.product.price)}`}
      class="group relative aspect-square cursor-pointer overflow-hidden rounded-2xl bg-muted transition duration-200 hover:-translate-y-0.5 hover:shadow-card-hover active:scale-[0.97]"
      onClick={() => props.onAdd(props.product.id)}
      type="button"
    >
      <div class="absolute inset-0">
        <ProductThumb
          assetId={props.product.imageAssetId}
          name={props.product.name}
        />
      </div>

      {/* Gradient overlay */}
      <div class="absolute inset-0 z-10 bg-[linear-gradient(to_top,rgba(0,0,0,1)_0%,rgba(0,0,0,1)_15%,rgba(0,0,0,0.90)_35%,rgba(0,0,0,0.70)_50%,rgba(0,0,0,0.50)_65%,rgba(0,0,0,0.30)_78%,rgba(0,0,0,0.15)_88%,transparent_100%)]" />

      {/* Text */}
      <div class="absolute inset-x-0 bottom-0 z-20 flex flex-col gap-1.5 p-4">
        <div class="line-clamp-2 font-bold text-body text-white leading-[1.35] [text-shadow:0_1px_4px_rgba(0,0,0,0.5)]">
          {props.product.name}
        </div>
        <div class="font-semibold text-body-sm text-white/90 tabular-nums tracking-snug [text-shadow:0_1px_3px_rgba(0,0,0,0.4)]">
          {props.product.priceDisplay ?? formatRupiah(props.product.price)}
        </div>
      </div>

      {/* Add badge (hover) */}
      <div class="absolute top-3 right-3 z-30 grid size-8 translate-y-1 place-items-center rounded-full bg-white/95 text-foreground opacity-0 shadow-card backdrop-blur transition duration-200 group-hover:translate-y-0 group-hover:opacity-100">
        <PlusIcon class="size-4" />
      </div>
    </button>
  );
}
