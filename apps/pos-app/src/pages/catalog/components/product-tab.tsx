import { A } from "@solidjs/router";
import { FiMoreVertical } from "solid-icons/fi";
import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  For,
  onCleanup,
  Show,
} from "solid-js";
import { toast } from "solid-sonner";
import { PlusIcon } from "~/assets";
import { SearchBar } from "~/components/search-bar";
import {
  AdaptiveDialog,
  AdaptiveDialogContent,
} from "~/components/ui/adaptive-dialog";
import { Button } from "~/components/ui/button";
import { FadeIn } from "~/components/ui/fade-in";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import {
  getCategories,
  getProducts,
  type ProductRow,
  softDeleteProduct,
  updateProduct,
} from "~/db/catalog";
import {
  getVariantPriceRanges,
  type VariantPriceRange,
} from "~/db/product-variants";
import { createLogger, formatRupiah } from "~/lib/utils";

const logger = createLogger({ domain: "POS", module: "product-tab" });

export function ProductTab() {
  const [search, setSearch] = createSignal("");
  const [activeCat, setActiveCat] = createSignal("all");

  const [categories] = createResource(getCategories);
  const [products, { refetch: refetchProducts }] = createResource(() =>
    getProducts()
  );
  const [variantRanges] = createResource(getVariantPriceRanges);
  const [openMenuId, setOpenMenuId] = createSignal<string | null>(null);
  const [deleteTarget, setDeleteTarget] = createSignal<ProductRow | null>(null);
  const [busy, setBusy] = createSignal(false);

  createEffect(() => {
    if (!openMenuId()) {
      return;
    }
    const handleOutsideClick = () => setOpenMenuId(null);
    document.addEventListener("click", handleOutsideClick);
    onCleanup(() => document.removeEventListener("click", handleOutsideClick));
  });

  const handleToggleActive = async (product: ProductRow) => {
    setOpenMenuId(null);
    setBusy(true);
    try {
      const nextActive = !product.isActive;
      await updateProduct(product.id, { isActive: nextActive });
      await refetchProducts();
      logger.info("PRODUCT_TOGGLE", {
        isActive: nextActive,
        productId: product.id,
      });
      toast.success(nextActive ? "Produk diaktifkan" : "Produk dinonaktifkan");
    } catch (error) {
      logger.error("PRODUCT_TOGGLE_FAILED", {
        error: String(error),
        productId: product.id,
      });
      toast.error("Gagal mengubah status produk");
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    const target = deleteTarget();
    if (!target) {
      return;
    }
    setBusy(true);
    try {
      await softDeleteProduct(target.id);
      setDeleteTarget(null);
      await refetchProducts();
      logger.info("PRODUCT_DELETED", {
        productId: target.id,
      });
      toast.success("Produk dihapus");
    } catch (error) {
      logger.error("PRODUCT_DELETE_FAILED", {
        error: String(error),
        productId: target.id,
      });
      toast.error("Gagal menghapus produk");
    } finally {
      setBusy(false);
    }
  };

  const categoryById = createMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories() ?? []) {
      map.set(c.id, c.name);
    }
    return map;
  });

  const isUncategorized = (p: ProductRow) =>
    !(p.categoryId && categoryById().has(p.categoryId));

  const uncategorizedCount = createMemo(
    () => (products() ?? []).filter(isUncategorized).length
  );

  const filtered = createMemo(() => {
    const q = search().toLowerCase();
    const cat = activeCat();
    return (products() ?? []).filter((p) => {
      const matchCat =
        cat === "all" ||
        (cat === "uncategorized" ? isUncategorized(p) : p.categoryId === cat);
      const matchQ = !q || p.name.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  });

  return (
    <div class="flex flex-1 flex-col overflow-hidden">
      {/* Search + add */}
      <div class="flex shrink-0 items-center gap-2.5 px-4 pt-3 pb-2 lg:px-6">
        <SearchBar
          class="flex-1"
          onInput={setSearch}
          placeholder="Cari produk..."
          value={search()}
        />
        <Button
          as={A}
          class="hidden sm:inline-flex"
          href="/catalog/product/new"
          size="sm"
        >
          <PlusIcon class="h-4 w-4" />
          Tambah Produk
        </Button>
      </div>

      {/* Category filter pills */}
      <div class="scrollbar-none flex shrink-0 gap-2 overflow-x-auto px-4 pb-3 lg:px-6">
        <Tabs
          class="scrollbar-none overflow-x-auto"
          onChange={setActiveCat}
          value={activeCat()}
        >
          <TabsList class="flex gap-2">
            <TabsTrigger shape="pill" tone="accent" value="all" variant="pill">
              Semua
              <span class="text-caption-sm opacity-70">
                ({(products() ?? []).length})
              </span>
            </TabsTrigger>
            <For each={categories() ?? []}>
              {(cat) => (
                <TabsTrigger
                  shape="pill"
                  tone="accent"
                  value={cat.id}
                  variant="pill"
                >
                  {cat.name}
                  <span class="text-caption-sm opacity-70">
                    (
                    {
                      (products() ?? []).filter((p) => p.categoryId === cat.id)
                        .length
                    }
                    )
                  </span>
                </TabsTrigger>
              )}
            </For>
            <Show when={uncategorizedCount() > 0}>
              <TabsTrigger
                shape="pill"
                tone="accent"
                value="uncategorized"
                variant="pill"
              >
                Tanpa Kategori
                <span class="text-caption-sm opacity-70">
                  ({uncategorizedCount()})
                </span>
              </TabsTrigger>
            </Show>
          </TabsList>
        </Tabs>
      </div>

      {/* Product list */}
      <div class="@container scrollbar-none flex-1 overflow-y-auto px-4 pb-28 lg:px-6 lg:pb-6">
        <Show keyed when={activeCat()}>
          <Show
            fallback={
              <EmptyState
                message="Produk tidak ditemukan"
                subtitle="Coba ubah filter atau kata kunci"
              />
            }
            when={filtered().length > 0}
          >
            <div class="grid @2xl:grid-cols-2 grid-cols-1 gap-2">
              <For each={filtered()}>
                {(product, i) => (
                  <FadeIn delay={0.1 + i() * 0.03} duration={0.35} y={12}>
                    <ProductListRow
                      categoryName={
                        product.categoryId
                          ? (categoryById().get(product.categoryId) ??
                            "Tanpa kategori")
                          : "Tanpa kategori"
                      }
                      menuOpen={openMenuId() === product.id}
                      onRequestDelete={() => {
                        setOpenMenuId(null);
                        setDeleteTarget(product);
                      }}
                      onToggleActive={() => handleToggleActive(product)}
                      onToggleMenu={() =>
                        setOpenMenuId((prev) =>
                          prev === product.id ? null : product.id
                        )
                      }
                      product={product}
                      variantRange={variantRanges()?.get(product.id)}
                    />
                  </FadeIn>
                )}
              </For>
            </div>
          </Show>
        </Show>
      </div>

      <Show when={deleteTarget()}>
        {(target) => (
          <AdaptiveDialog
            onOpenChange={(open) => {
              if (!open) {
                setDeleteTarget(null);
              }
            }}
            open
          >
            <AdaptiveDialogContent class="max-w-md">
              <h2 class="font-bold font-display text-foreground text-h4">
                Hapus produk "{target().name}"?
              </h2>
              <p class="mt-2 text-body-sm text-muted-foreground">
                Produk ini akan dihapus dari katalog dan tidak muncul lagi di
                kasir.
              </p>
              <p class="mt-1.5 text-caption-sm text-faint-foreground">
                Riwayat penjualan yang sudah terjadi tidak berubah.
              </p>
              <div class="mt-4 flex gap-2">
                <Button
                  class="flex-1"
                  disabled={busy()}
                  look="outline"
                  onClick={() => setDeleteTarget(null)}
                  type="button"
                >
                  Batal
                </Button>
                <Button
                  class="flex-1"
                  disabled={busy()}
                  onClick={handleConfirmDelete}
                  tone="danger"
                  type="button"
                >
                  Hapus Produk
                </Button>
              </div>
            </AdaptiveDialogContent>
          </AdaptiveDialog>
        )}
      </Show>
    </div>
  );
}

/** Price line for a listing row: variant products keep 0 on the parent
    row — render the variant price range instead (one price when all
    variants share it, a span otherwise). */
function productPriceLine(
  product: ProductRow,
  range?: VariantPriceRange
): string {
  if (product.priceMinorUnits === 0 && range && range.count > 0) {
    const min = formatRupiah(range.min / 100);
    if (range.min === range.max) {
      return min;
    }
    return `${min} - ${formatRupiah(range.max / 100)}`;
  }
  return formatRupiah(product.priceMinorUnits / 100);
}

function ProductListRow(props: {
  categoryName: string;
  menuOpen: boolean;
  onRequestDelete: () => void;
  onToggleActive: () => void;
  onToggleMenu: () => void;
  product: ProductRow;
  variantRange?: VariantPriceRange;
}) {
  return (
    <div
      class="relative flex items-center gap-2 rounded-xl border border-border bg-card p-3 transition-colors hover:border-primary/20 lg:gap-3"
      classList={{ "opacity-75": !props.product.isActive }}
    >
      <A
        aria-label={`Edit ${props.product.name}`}
        class="flex min-w-0 flex-1 items-center gap-3 no-underline"
        href={`/catalog/product/${props.product.id}`}
      >
        <div class="min-w-0 flex-1">
          <h3 class="truncate font-semibold text-body-sm text-foreground">
            {props.product.name}
          </h3>
          <p class="mt-0.5 truncate text-caption-sm text-faint-foreground">
            {props.categoryName} ·{" "}
            {productPriceLine(props.product, props.variantRange)}
          </p>
        </div>
        <Show when={!props.product.isActive}>
          <span class="shrink-0 rounded-md bg-muted px-2 py-0.5 text-caption-sm text-faint-foreground">
            Nonaktif
          </span>
        </Show>
      </A>

      <button
        aria-expanded={props.menuOpen}
        aria-haspopup="menu"
        aria-label={`Aksi untuk ${props.product.name}`}
        class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        onClick={(e) => {
          e.stopPropagation();
          props.onToggleMenu();
        }}
        type="button"
      >
        <FiMoreVertical class="h-4 w-4" />
      </button>

      <Show when={props.menuOpen}>
        <div
          class="absolute top-12 right-2 z-20 min-w-[168px] rounded-xl border border-border bg-popover p-1.5 shadow-lg"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              props.onToggleMenu();
            }
          }}
          role="menu"
          tabIndex={-1}
        >
          <A
            class="block rounded-lg px-3 py-2 text-body-sm text-foreground no-underline hover:bg-muted"
            href={`/catalog/product/${props.product.id}`}
            role="menuitem"
          >
            Edit Produk
          </A>
          <button
            class="w-full rounded-lg px-3 py-2 text-left text-body-sm text-foreground hover:bg-muted"
            onClick={props.onToggleActive}
            role="menuitem"
            type="button"
          >
            {props.product.isActive ? "Nonaktifkan" : "Aktifkan"}
          </button>
          <div class="my-1 h-px bg-border" />
          <button
            class="w-full rounded-lg px-3 py-2 text-left text-body-sm text-destructive hover:bg-destructive/10"
            onClick={props.onRequestDelete}
            role="menuitem"
            type="button"
          >
            Hapus Produk
          </button>
        </div>
      </Show>
    </div>
  );
}

function EmptyState(props: { message: string; subtitle: string }) {
  return (
    <div class="flex flex-col items-center justify-center gap-1 py-20 text-center">
      <p class="text-body-sm text-muted-foreground">{props.message}</p>
      <p class="text-caption text-faint-foreground">{props.subtitle}</p>
    </div>
  );
}
