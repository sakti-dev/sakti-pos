import { useLocation, useParams } from "@solidjs/router";
import { createMemo, createResource, createSignal, Show } from "solid-js";
import { toast } from "solid-sonner";
import { SubPageShell } from "~/components/layout/sub-page-shell/sub-page-shell";
import {
  AdaptiveDialog,
  AdaptiveDialogContent,
} from "~/components/ui/adaptive-dialog";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import {
  TextField,
  TextFieldInput,
  TextFieldLabel,
} from "~/components/ui/text-field";
import {
  createCategory,
  getCategories,
  getProducts,
  softDeleteCategory,
  updateCategory,
} from "~/db/catalog";
import { goBackTo } from "~/lib/nav/history-stack";
import { createLogger } from "~/lib/utils";

const logger = createLogger({ domain: "POS", module: "category-form" });

export default function CategoryFormPage() {
  const params = useParams();

  const isEditing = () => Boolean(params.id) && params.id !== "new";

  const [categoriesList, { refetch }] = createResource(getCategories);
  const [productsList] = createResource(() =>
    isEditing() ? getProducts(params.id) : Promise.resolve([])
  );
  const existing = () =>
    isEditing() ? categoriesList()?.find((c) => c.id === params.id) : undefined;
  const affectedProductsCount = createMemo(() => productsList()?.length ?? 0);

  const [name, setName] = createSignal("");
  const [isActive, setIsActive] = createSignal(true);
  const [hydrated, setHydrated] = createSignal(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = createSignal(false);
  const [saving, setSaving] = createSignal(false);

  createResource(
    () => existing()?.id ?? null,
    (id) => {
      if (id && !hydrated()) {
        setName(existing()?.name ?? "");
        setIsActive(existing()?.isActive ?? true);
        setHydrated(true);
      }
    }
  );

  const saveLabel = () => {
    if (saving()) {
      return "Menyimpan…";
    }
    return isEditing() ? "Simpan Perubahan" : "Simpan Kategori";
  };

  const handleSave = async () => {
    const trimmed = name().trim();
    if (!trimmed) {
      toast.error("Nama kategori wajib diisi");
      return;
    }
    setSaving(true);
    try {
      if (isEditing() && existing()) {
        await updateCategory(existing()!.id, {
          isActive: isActive(),
          name: trimmed,
        });
        toast.success("Kategori diperbarui");
      } else {
        await createCategory({ name: trimmed });
        toast.success("Kategori ditambahkan");
      }
      await refetch();
      goBackTo("/catalog?tab=kategori");
    } catch {
      toast.error("Gagal menyimpan kategori");
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    const current = existing();
    if (!current) {
      return;
    }
    setSaving(true);
    try {
      await softDeleteCategory(current.id);
      setConfirmDeleteOpen(false);
      logger.info("CATEGORY_DELETED", { categoryId: current.id });
      toast.success("Kategori dihapus");
      goBackTo("/catalog?tab=kategori");
    } catch (error) {
      logger.error("CATEGORY_DELETE_FAILED", {
        categoryId: current.id,
        error: String(error),
      });
      toast.error("Gagal menghapus kategori");
      setSaving(false);
    }
  };

  return (
    <SubPageShell
      backHref="/catalog"
      data-ssgoi-transition={useLocation().pathname}
      title={isEditing() ? "Edit Kategori" : "Tambah Kategori"}
    >
      <div class="scrollbar-none flex-1 overflow-y-auto px-5 py-6 pb-28">
        <div class="mx-auto flex w-full max-w-2xl flex-col gap-4">
          <div class="sm:rounded-lg sm:border sm:border-border sm:bg-card sm:p-6">
            <TextField class="gap-1.5" onChange={setName} value={name()}>
              <TextFieldLabel>Nama Kategori</TextFieldLabel>
              <TextFieldInput autofocus placeholder="e.g. Minuman" />
            </TextField>
          </div>

          <Show when={isEditing()}>
            <Card>
              <CardHeader class="flex flex-row items-center justify-between gap-3 p-5">
                <div class="min-w-0">
                  <CardTitle>Kategori Aktif</CardTitle>
                  <p class="mt-1 text-caption-sm text-faint-foreground">
                    Jika nonaktif, kategori dan produknya disembunyikan dari
                    kasir.
                  </p>
                </div>
                <label class="relative inline-flex h-6 w-11 shrink-0 items-center">
                  <input
                    checked={isActive()}
                    class="peer sr-only"
                    onChange={(e) => setIsActive(e.currentTarget.checked)}
                    type="checkbox"
                  />
                  <span
                    aria-hidden
                    class="block h-6 w-11 rounded-full bg-border transition-colors duration-250 before:absolute before:bottom-[3px] before:left-[3px] before:size-5 before:rounded-full before:bg-white before:shadow-card before:transition-transform before:duration-250 before:content-[''] peer-checked:bg-primary peer-checked:before:translate-x-5 dark:peer-checked:bg-accent"
                    role="presentation"
                  />
                </label>
              </CardHeader>
            </Card>

            <Card class="border-destructive/30 bg-destructive/5">
              <CardHeader class="p-5 pb-2">
                <CardTitle>Hapus Kategori</CardTitle>
              </CardHeader>
              <CardContent class="flex flex-col gap-3 p-5 pt-1 sm:flex-row sm:items-center sm:justify-between">
                <p class="text-caption-sm text-muted-foreground">
                  Produk di kategori ini tidak ikut terhapus dan akan
                  dipindahkan ke Tanpa Kategori.
                </p>
                <Button
                  class="shrink-0"
                  disabled={saving()}
                  look="outline"
                  onClick={() => setConfirmDeleteOpen(true)}
                  tone="danger"
                  type="button"
                >
                  Hapus Kategori
                </Button>
              </CardContent>
            </Card>

            <Show when={confirmDeleteOpen()}>
              <AdaptiveDialog onOpenChange={setConfirmDeleteOpen} open>
                <AdaptiveDialogContent class="max-w-md">
                  <h2 class="font-bold font-display text-foreground text-h4">
                    Hapus kategori "{name() || existing()?.name}"?
                  </h2>
                  <p class="mt-2 text-body-sm text-muted-foreground">
                    <Show
                      fallback="Kategori ini akan dihapus dari katalog."
                      when={affectedProductsCount() > 0}
                    >
                      {affectedProductsCount()} produk di kategori ini tidak
                      akan terhapus dan akan dipindahkan ke{" "}
                      <b>Tanpa Kategori</b>.
                    </Show>
                  </p>
                  <p class="mt-1.5 text-caption-sm text-faint-foreground">
                    Riwayat penjualan yang sudah terjadi tidak berubah.
                  </p>
                  <div class="mt-4 flex gap-2">
                    <Button
                      class="flex-1"
                      disabled={saving()}
                      look="outline"
                      onClick={() => setConfirmDeleteOpen(false)}
                      type="button"
                    >
                      Batal
                    </Button>
                    <Button
                      class="flex-1"
                      disabled={saving()}
                      onClick={handleDelete}
                      tone="danger"
                      type="button"
                    >
                      Hapus Kategori
                    </Button>
                  </div>
                </AdaptiveDialogContent>
              </AdaptiveDialog>
            </Show>
          </Show>

          <div class="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
            <Button
              look="outline"
              onClick={() => goBackTo("/catalog?tab=kategori")}
              tone="neutral"
              type="button"
            >
              Batal
            </Button>
            <Button disabled={saving()} onClick={handleSave} type="button">
              {saveLabel()}
            </Button>
          </div>
        </div>
      </div>
    </SubPageShell>
  );
}
