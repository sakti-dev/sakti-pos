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
import {
  type CategoryRow,
  getCategories,
  getProducts,
  softDeleteCategory,
  updateCategory,
} from "~/db/catalog";
import { createLogger } from "~/lib/utils";

const logger = createLogger({ domain: "POS", module: "category-tab" });

export function CategoryTab() {
  const [search, setSearch] = createSignal("");
  const [categories, { refetch: refetchCategories }] =
    createResource(getCategories);
  const [products, { refetch: refetchProducts }] = createResource(() =>
    getProducts()
  );
  const [openMenuId, setOpenMenuId] = createSignal<string | null>(null);
  const [deleteTarget, setDeleteTarget] = createSignal<CategoryRow | null>(
    null
  );
  const [busy, setBusy] = createSignal(false);

  createEffect(() => {
    if (!openMenuId()) {
      return;
    }
    const handleOutsideClick = () => setOpenMenuId(null);
    document.addEventListener("click", handleOutsideClick);
    onCleanup(() => document.removeEventListener("click", handleOutsideClick));
  });

  const rows = () => categories() ?? [];
  const filtered = createMemo(() => {
    const q = search().toLowerCase();
    return rows().filter((c) => c.name.toLowerCase().includes(q));
  });

  const productCountByCategory = createMemo(() => {
    const map = new Map<string, number>();
    for (const pr of products() ?? []) {
      if (pr.categoryId) {
        map.set(pr.categoryId, (map.get(pr.categoryId) ?? 0) + 1);
      }
    }
    return map;
  });

  const handleToggleActive = async (cat: CategoryRow) => {
    setOpenMenuId(null);
    setBusy(true);
    try {
      const nextActive = !cat.isActive;
      await updateCategory(cat.id, { isActive: nextActive });
      await refetchCategories();
      logger.info("CATEGORY_TOGGLE", {
        categoryId: cat.id,
        isActive: nextActive,
      });
      toast.success(
        nextActive ? "Kategori diaktifkan" : "Kategori dinonaktifkan"
      );
    } catch (error) {
      logger.error("CATEGORY_TOGGLE_FAILED", {
        categoryId: cat.id,
        error: String(error),
      });
      toast.error("Gagal mengubah status kategori");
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
      await softDeleteCategory(target.id);
      setDeleteTarget(null);
      await Promise.all([refetchCategories(), refetchProducts()]);
      logger.info("CATEGORY_DELETED", { categoryId: target.id });
      toast.success("Kategori dihapus");
    } catch (error) {
      logger.error("CATEGORY_DELETE_FAILED", {
        categoryId: target.id,
        error: String(error),
      });
      toast.error("Gagal menghapus kategori");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="flex flex-1 flex-col overflow-hidden">
      {/* Search + add */}
      <div class="flex shrink-0 items-center gap-2.5 px-4 pt-3 pb-3 lg:px-6">
        <SearchBar
          class="flex-1"
          onInput={setSearch}
          placeholder="Cari kategori..."
          value={search()}
        />
        <Button
          as={A}
          class="hidden sm:inline-flex"
          href="/catalog/category/new"
          size="sm"
        >
          <PlusIcon class="h-4 w-4" />
          Tambah Kategori
        </Button>
      </div>

      {/* Category list */}
      <div class="scrollbar-none flex-1 overflow-y-auto px-4 pb-28 lg:px-6 lg:pb-6">
        <Show
          fallback={
            <EmptyState
              message="Belum ada kategori"
              subtitle="Tambah kategori untuk mengelompokkan produk"
            />
          }
          when={filtered().length > 0}
        >
          <div class="flex flex-col gap-2.5">
            <For each={filtered()}>
              {(cat, i) => (
                <FadeIn delay={0.1 + i() * 0.03} duration={0.35} y={12}>
                  <CategoryItem
                    category={cat}
                    menuOpen={openMenuId() === cat.id}
                    onRequestDelete={() => {
                      setOpenMenuId(null);
                      setDeleteTarget(cat);
                    }}
                    onToggleActive={() => handleToggleActive(cat)}
                    onToggleMenu={() =>
                      setOpenMenuId((prev) => (prev === cat.id ? null : cat.id))
                    }
                    productCount={productCountByCategory().get(cat.id) ?? 0}
                  />
                </FadeIn>
              )}
            </For>
          </div>
        </Show>
      </div>

      <Show when={deleteTarget()}>
        {(target) => {
          const affected = () => productCountByCategory().get(target().id) ?? 0;
          return (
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
                  Hapus kategori "{target().name}"?
                </h2>
                <p class="mt-2 text-body-sm text-muted-foreground">
                  <Show
                    fallback="Kategori ini akan dihapus dari katalog."
                    when={affected() > 0}
                  >
                    {affected()} produk di kategori ini tidak akan terhapus dan
                    akan dipindahkan ke <b>Tanpa Kategori</b>.
                  </Show>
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
                    Hapus Kategori
                  </Button>
                </div>
              </AdaptiveDialogContent>
            </AdaptiveDialog>
          );
        }}
      </Show>
    </div>
  );
}

function CategoryItem(props: {
  category: CategoryRow;
  menuOpen: boolean;
  onRequestDelete: () => void;
  onToggleActive: () => void;
  onToggleMenu: () => void;
  productCount: number;
}) {
  const count = () => props.productCount;
  return (
    <div
      class="relative flex items-center gap-2 rounded-2xl border border-border bg-card p-3 transition-colors hover:border-primary/20 lg:gap-4 lg:p-4"
      classList={{ "opacity-75": !props.category.isActive }}
    >
      <A
        aria-label={`Edit ${props.category.name}`}
        class="flex min-w-0 flex-1 items-center gap-3 no-underline"
        href={`/catalog/category/${props.category.id}`}
      >
        <div class="min-w-0 flex-1">
          <h3 class="truncate font-semibold text-body-sm text-foreground">
            {props.category.name}
          </h3>
          <p class="text-caption text-muted-foreground">{count()} produk</p>
        </div>
        <Show when={!props.category.isActive}>
          <span class="shrink-0 rounded-md bg-muted px-2 py-0.5 text-caption-sm text-faint-foreground">
            Nonaktif
          </span>
        </Show>
      </A>

      <button
        aria-expanded={props.menuOpen}
        aria-haspopup="menu"
        aria-label={`Aksi untuk ${props.category.name}`}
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
            href={`/catalog/category/${props.category.id}`}
            role="menuitem"
          >
            Edit Kategori
          </A>
          <button
            class="w-full rounded-lg px-3 py-2 text-left text-body-sm text-foreground hover:bg-muted"
            onClick={props.onToggleActive}
            role="menuitem"
            type="button"
          >
            {props.category.isActive ? "Nonaktifkan" : "Aktifkan"}
          </button>
          <div class="my-1 h-px bg-border" />
          <button
            class="w-full rounded-lg px-3 py-2 text-left text-body-sm text-destructive hover:bg-destructive/10"
            onClick={props.onRequestDelete}
            role="menuitem"
            type="button"
          >
            Hapus Kategori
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
