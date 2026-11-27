import { A, useLocation, useParams, useSearchParams } from "@solidjs/router";
import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  For,
  onMount,
  Show,
} from "solid-js";
import { createStore } from "solid-js/store";
import { toast } from "solid-sonner";
import { UploadIcon, XCloseIcon } from "~/assets";
import { SubPageShell } from "~/components/layout/sub-page-shell/sub-page-shell";
import { PickerField } from "~/components/picker-field";
import {
  AdaptiveDialog,
  AdaptiveDialogContent,
} from "~/components/ui/adaptive-dialog";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import {
  NumberField,
  NumberFieldInput,
  NumberFieldLabel,
} from "~/components/ui/number-field";
import { RadioGroup, RadioOption } from "~/components/ui/radio-group";
import {
  TextField,
  TextFieldInput,
  TextFieldLabel,
} from "~/components/ui/text-field";
import {
  createCategory,
  createProduct,
  getCategories,
  getProduct,
  updateProduct,
} from "~/db/catalog";
import { getIngredients } from "~/db/ingredients";
import {
  getProductStock,
  getTrackedOptionQty,
  seedProductStock,
  setLowStockThreshold,
  startTrackingWithOptions,
  stopTracking,
} from "~/db/inventory";
import {
  addOptionToGroup,
  createGroupWithOption,
  getModifierGroups,
  setProductModifierGroups,
} from "~/db/modifier-groups";
import { getProductIngredients, setProductIngredients } from "~/db/recipes";
import { useDrizzleQuery } from "~/lib/api/use-drizzle-query";
import { pickProductImage } from "~/lib/assets/product-image";
import { resolveImageUrl } from "~/lib/assets/resolve";
import { goBackTo } from "~/lib/nav/history-stack";
import { createLogger } from "~/lib/utils";
import { RecipeField, type RecipeRowState } from "./components/recipe-field";
import { resolveStockSteps, type StockMode } from "./stock-steps";

const logger = createLogger({ domain: "POS", module: "product-form" });
let renderSeq = 0;

const labelClass =
  "font-medium text-body-sm text-foreground leading-none tracking-normal";

interface StagedPhoto {
  readonly assetId: string | null;
  readonly url: string;
}

export default function ProductFormPage() {
  const params = useParams();
  renderSeq += 1;
  logger.info("form_render_enter", {
    productId: params.id ?? "new",
    renderSeq,
  });

  const isEditing = () => Boolean(params.id) && params.id !== "new";

  const [searchParams] = useSearchParams();
  const [stokHighlight, setStokHighlight] = createSignal(
    searchParams.highlight === "stok"
  );
  let stokCardRef: HTMLDivElement | undefined;

  // Deep-link from the inventory list ("Mulai Pantau"): bring the Stok
  // card into view so the merchant discovers the Terbatas radio.
  onMount(() => {
    if (!stokHighlight()) {
      return;
    }
    requestAnimationFrame(() => {
      stokCardRef?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  });

  const [product] = createResource(
    () => (isEditing() ? params.id : undefined),
    (id) => getProduct(id!)
  );
  const [categoriesList, { refetch: refetchCategories }] =
    createResource(getCategories);

  const existing = () => product();

  const [name, setName] = createSignal("");
  const [category, setCategory] = createSignal<string>("");
  const [price, setPrice] = createSignal("");
  const [stockMode, setStockMode] = createSignal<StockMode>("unlimited");
  const [initialQty, setInitialQty] = createSignal("");
  const [threshold, setThreshold] = createSignal("");
  const [wasTracked, setWasTracked] = createSignal(false);
  const [trackedOnHand, setTrackedOnHand] = createSignal<number | null>(null);
  const [photo, setPhoto] = createSignal<StagedPhoto | null>(null);
  const [saving, setSaving] = createSignal(false);

  const groupsQuery = useDrizzleQuery(
    ["drizzle", "modifier-groups", "list"],
    () => getModifierGroups()
  );
  const [attachedGroups, setAttachedGroups] = createStore<
    Record<string, boolean>
  >({});
  const [groupsHydrated, setGroupsHydrated] = createSignal(false);

  const bahanQuery = useDrizzleQuery(["drizzle", "ingredients", "list"], () =>
    getIngredients()
  );
  const [recipeRows, setRecipeRows] = createStore<RecipeRowState[]>([]);
  const [recipeHydrated, setRecipeHydrated] = createSignal(false);

  // Edit mode: pre-check groups currently linked to this product.
  createEffect(() => {
    logger.info("hydrate_groups_effect", { renderSeq });
    if (!isEditing() || groupsHydrated() || !product()) {
      return;
    }
    const productId = product()!.id;
    const next: Record<string, boolean> = {};
    for (const group of groupsQuery.data() ?? []) {
      next[group.id] = group.products.some((p) => p.id === productId);
    }
    setAttachedGroups(next);
    setGroupsHydrated(true);
  });

  const selectedGroupIds = () =>
    (groupsQuery.data() ?? [])
      .filter((g) => attachedGroups[g.id])
      .map((g) => g.id);

  // Tracked modifier-option balances for the adaptive stock card.
  const variantQtyQuery = useDrizzleQuery(
    ["drizzle", "inventory", "option-qty-form"],
    () => getTrackedOptionQty()
  );
  const optionQtyMap = () =>
    variantQtyQuery.data() ?? new Map<string, number>();

  // ── Inline search-or-create (grup + opsi) ──
  const [variantDialogOpen, setVariantDialogOpen] = createSignal(false);
  const [groupQuery, setGroupQuery] = createSignal("");
  const [creatingGroup, setCreatingGroup] = createSignal(false);
  const [firstOption, setFirstOption] = createSignal("");
  const [optionDraft, setOptionDraft] = createStore<Record<string, string>>({});

  // Inputs BEFORE the memos that read them — a memo created above its own
  // dependencies hits a TDZ ReferenceError on eager evaluation and silently
  // kills the whole page render.
  const q = () => groupQuery().toLowerCase().trim();
  const allGroups = () => groupsQuery.data() ?? [];

  const attachedGroupNames = createMemo(() => {
    logger.info("memo_attached_group_names", { renderSeq });
    return selectedGroupIds().map(
      (id) => allGroups().find((g) => g.id === id)?.name ?? id
    );
  });

  const dialogGroups = createMemo(() => {
    logger.info("memo_dialog_groups", { renderSeq });
    if (!q()) {
      return allGroups();
    }
    return groupMatches();
  });

  const groupMatches = createMemo(() => {
    logger.info("memo_group_matches", { renderSeq });
    if (!q()) {
      return [];
    }
    return allGroups().filter((g) => g.name.toLowerCase().includes(q()));
  });
  const hasExactGroup = createMemo(() => {
    logger.info("memo_has_exact_group", { renderSeq });
    return allGroups().some((g) => g.name.toLowerCase() === q());
  });

  const createGroupInline = async () => {
    const groupName = groupQuery().trim();
    const optionLabel = firstOption().trim();
    if (!(groupName && optionLabel)) {
      toast.error("Isi nama grup dan opsi pertamanya dulu");
      return;
    }
    setCreatingGroup(false);
    try {
      await createGroupWithOption({
        name: groupName,
        optionLabel,
        productIds: [],
      });
      await groupsQuery.refetch();
      setGroupQuery("");
      setFirstOption("");
      toast.success(`Grup "${groupName}" dibuat dan ditempel`);
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : "Gagal membuat grup varian"
      );
    }
  };

  const createOptionInline = async (groupId: string, label: string) => {
    try {
      await addOptionToGroup(groupId, label);
      setOptionDraft(groupId, "");
      await groupsQuery.refetch();
      await variantQtyQuery.refetch();
      toast.success(`Opsi "${label.trim()}" ditambahkan`);
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : "Gagal menambah opsi"
      );
    }
  };
  const [startingOption, setStartingOption] = createStore<
    Record<string, { qty: string; min: string }>
  >({});

  const beginStartOption = (optionId: string) => {
    setStartingOption(optionId, { qty: "", min: "5" });
  };
  const cancelStartOption = (optionId: string) => {
    setStartingOption(optionId, undefined as never);
  };
  const saveStartOption = (optionId: string, label: string) => {
    const entry = startingOption[optionId];
    if (!entry) {
      return;
    }
    startTrackingWithOptions("modifier_option", optionId, {
      lowStockThreshold: Math.max(0, Math.round(Number(entry.min) || 0)),
      onHandQty: Math.max(0, Math.round(Number(entry.qty) || 0)),
    })
      .then(() => {
        toast.success(`Mulai pantau stok ${label}`);
        setStartingOption(optionId, undefined as never);
        void variantQtyQuery.refetch();
      })
      .catch((error: unknown) => {
        toast.error(
          error instanceof Error ? error.message : "Gagal memantau varian"
        );
      });
  };

  // Recipe items: active bahan plus any linked-but-deactivated ones so
  // the warning state can render (spec: never silently drop).
  const [linkedInactive, setLinkedInactive] = createStore<
    { id: string; isActive: false; title: string; unit: string }[]
  >([]);
  const recipeItems = () => {
    const active = (bahanQuery.data() ?? []).map((i) => ({
      id: i.id,
      isActive: true,
      title: i.name,
      unit: i.unit,
    }));
    const activeIds = new Set(active.map((i) => i.id));
    return [...active, ...linkedInactive.filter((i) => !activeIds.has(i.id))];
  };

  // Edit mode: pre-load this product's recipe rows.
  createEffect(() => {
    if (!isEditing() || recipeHydrated() || !product()) {
      return;
    }
    const productId = product()!.id;
    getProductIngredients(productId)
      .then((rows) => {
        setRecipeRows(
          rows.map((r) => ({
            ingredientId: r.ingredientId,
            qtyPerUnit: r.qtyPerUnit,
          }))
        );
        setLinkedInactive(
          rows
            .filter((r) => !r.isActive)
            .map((r) => ({
              id: r.ingredientId,
              isActive: false as const,
              title: r.ingredientName,
              unit: r.unit,
            }))
        );
      })
      .catch(() => undefined);
    setRecipeHydrated(true);
  });

  createResource(
    () => existing()?.imageAssetId ?? null,
    async (assetId) => {
      const resolved = await resolveImageUrl(assetId);
      if (resolved) {
        setPhoto(resolved);
      }
    }
  );

  createResource(
    () => existing()?.id ?? null,
    (id) => {
      if (!id) {
        return;
      }
      getProductStock(id)
        .then((stock) => {
          setWasTracked(stock?.tracked ?? false);
          setStockMode(stock?.tracked ? "limited" : "unlimited");
          setTrackedOnHand(stock?.onHandQty ?? null);
          setThreshold(stock?.tracked ? String(stock.lowStockThreshold) : "");
        })
        .catch(() => undefined);
      const row = existing();
      setName(row?.name ?? "");
      setCategory(row?.categoryId ?? "");
      setPrice(row ? String(row.priceMinorUnits / 100) : "");
    }
  );

  const handlePhotoPick = async () => {
    const picked = await pickProductImage();
    if (picked) {
      setPhoto({ assetId: picked.assetId, url: picked.previewUrl });
    } else {
      toast.error("Gagal memilih foto");
    }
  };

  const saveLabel = () => {
    if (saving()) {
      return "Menyimpan…";
    }
    return isEditing() ? "Simpan Perubahan" : "Simpan Produk";
  };

  /**
   * Stock steps decided by mode × tracked-state (see stock-steps.ts).
   * Failures don't block the product save — the product row is already
   * persisted, so we log and move on.
   */
  const applyStockSteps = async (productId: string) => {
    const steps = resolveStockSteps({
      mode: stockMode(),
      wasTracked: wasTracked(),
      initialQty: Number.parseFloat(initialQty().replace(",", ".")) || 0,
      threshold: Number.parseFloat(threshold().replace(",", ".")) || 0,
    });
    for (const step of steps) {
      if (step.kind === "seed") {
        await seedProductStock("product", productId, step.qty);
      } else if (step.kind === "threshold") {
        await setLowStockThreshold("product", productId, step.value);
      } else {
        await stopTracking("product", productId);
      }
    }
  };

  const runStockSteps = async (productId: string) => {
    try {
      await applyStockSteps(productId);
    } catch (error) {
      logger.warn("stock_step_failed", { error: String(error) });
    }
  };

  const validate = (): { name: string; price: number } | null => {
    const trimmedName = name().trim();
    if (!trimmedName) {
      toast.error("Nama produk wajib diisi");
      return null;
    }
    if (!category()) {
      toast.error("Pilih kategori");
      return null;
    }
    const priceNum = Number.parseInt(price(), 10);
    if (!priceNum || priceNum <= 0) {
      toast.error("Harga wajib diisi");
      return null;
    }
    return { name: trimmedName, price: priceNum };
  };

  const handleSave = async () => {
    const valid = validate();
    if (!valid) {
      return;
    }

    setSaving(true);
    try {
      let productId: string;
      if (isEditing() && existing()) {
        await updateProduct(existing()!.id, {
          categoryId: category(),
          ...(photo()?.assetId ? { imageAssetId: photo()!.assetId } : {}),
          name: valid.name,
          price: valid.price,
        });
        productId = existing()!.id;
        toast.success("Produk diperbarui");
      } else {
        const created = await createProduct({
          categoryId: category(),
          ...(photo()?.assetId ? { imageAssetId: photo()!.assetId } : {}),
          name: valid.name,
          price: valid.price,
        });
        productId = created.id;
        toast.success(
          photo()?.assetId
            ? "Produk ditambahkan — foto akan diproses di background"
            : "Produk ditambahkan"
        );
      }
      await setProductModifierGroups(productId, selectedGroupIds());
      await runStockSteps(productId);
      await setProductIngredients(productId, [...recipeRows]);
      goBackTo("/catalog?tab=produk");
    } catch (error) {
      logger.error("PRODUCT_SAVE_FAILED", { error: String(error) });
      toast.error("Gagal menyimpan produk");
      setSaving(false);
    }
  };

  logger.info("form_render_exit", { renderSeq });
  return (
    <SubPageShell
      backHref="/catalog"
      backTo="/catalog"
      data-ssgoi-transition={useLocation().pathname}
      title={isEditing() ? "Edit Produk" : "Tambah Produk"}
    >
      <div class="scrollbar-none flex-1 overflow-y-auto px-5 py-6 pb-28">
        <div class="mx-auto flex w-full max-w-2xl flex-col gap-3">
          {/* ── Detail Produk ── */}
          <Card>
            <CardHeader class="p-5 pb-2">
              <CardTitle>Detail Produk</CardTitle>
            </CardHeader>
            <CardContent class="flex flex-col gap-4 p-5 pt-3">
              <div class="flex flex-col gap-5 sm:flex-row">
                <div class="flex flex-col gap-1.5">
                  <span class={labelClass}>Foto Produk</span>
                  <button
                    class="group relative grid aspect-square size-[120px] shrink-0 cursor-pointer place-items-center overflow-hidden rounded-lg border-2 border-input border-dashed bg-background sm:size-[132px]"
                    onClick={handlePhotoPick}
                    type="button"
                  >
                    <Show when={photo()}>
                      <img
                        alt="Preview"
                        class="absolute inset-0 h-full w-full object-cover"
                        src={photo()!.url}
                      />
                    </Show>
                    <Show when={!photo()}>
                      <div class="flex flex-col items-center gap-1.5 text-muted-foreground transition-colors group-hover:text-foreground">
                        <UploadIcon class="h-6 w-6" />
                        <span class="font-medium text-caption-sm">Upload</span>
                      </div>
                    </Show>
                  </button>
                  <Show when={photo()}>
                    <button
                      class="inline-flex items-center justify-center gap-1 font-medium text-caption-sm text-danger transition-colors hover:text-danger/80"
                      onClick={() => setPhoto(null)}
                      type="button"
                    >
                      <XCloseIcon class="h-3 w-3" />
                      Hapus Foto
                    </button>
                  </Show>
                </div>

                <div class="flex min-w-0 flex-1 flex-col gap-4">
                  <TextField class="gap-1.5" onChange={setName} value={name()}>
                    <TextFieldLabel>Nama Produk</TextFieldLabel>
                    <TextFieldInput placeholder="e.g. Es Kopi Susu" />
                  </TextField>
                </div>
              </div>

              <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div class="flex flex-col gap-1.5">
                  <span class={labelClass}>Kategori</span>
                  <PickerField
                    onChange={setCategory}
                    onCreate={async (query) => {
                      const created = await createCategory({ name: query });
                      await refetchCategories();
                      return created.id;
                    }}
                    options={(categoriesList() ?? []).map((c) => ({
                      value: c.id,
                      label: c.name,
                    }))}
                    placeholder="Pilih kategori"
                    title="Pilih Kategori"
                    value={category()}
                  />
                </div>

                <NumberField class="gap-1.5">
                  <NumberFieldLabel>Harga (Rp)</NumberFieldLabel>
                  <NumberFieldInput
                    onChange={(v) => setPrice(String(v))}
                    placeholder="25000"
                    value={Number.parseInt(price(), 10) || undefined}
                  />
                </NumberField>
              </div>
            </CardContent>
          </Card>

          {/* ── Varian ── */}
          <Card>
            <CardHeader class="p-5 pb-2">
              <CardTitle>Varian</CardTitle>
            </CardHeader>
            <CardContent class="p-5 pt-3">
              <div
                class="flex cursor-pointer items-center justify-between rounded-lg border border-border bg-background px-3 py-2.5"
                onClick={() => setVariantDialogOpen(true)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    setVariantDialogOpen(true);
                  }
                }}
                role="button"
                tabindex={0}
              >
                <span
                  classList={{
                    "text-body-sm": true,
                    "text-muted-foreground": attachedGroupNames().length === 0,
                  }}
                >
                  {attachedGroupNames().length > 0
                    ? attachedGroupNames().join(", ")
                    : "Tambah Varian"}
                </span>
                <span class="text-muted-foreground">›</span>
              </div>
              <Show when={attachedGroupNames().length > 0}>
                <div class="mt-2 flex flex-wrap gap-1.5">
                  <For each={attachedGroupNames()}>
                    {(name) => (
                      <span class="rounded-full border border-border bg-muted/50 px-2.5 py-0.5 text-caption">
                        {name}
                      </span>
                    )}
                  </For>
                </div>
              </Show>
            </CardContent>
          </Card>

          {/* Mount only while open: a closed corvu Drawer still keeps its
              sheet layers mounted and swallows every tap on the page. */}
          <Show when={variantDialogOpen()}>
          <AdaptiveDialog
            onOpenChange={(open) => setVariantDialogOpen(open)}
            open
          >
            <AdaptiveDialogContent class="flex max-h-[80vh] flex-col">
              <div class="flex items-center justify-between">
                <h2 class="font-bold font-display text-foreground text-h4">
                  Pilih / Buat Varian
                </h2>
                <button
                  aria-label="Tutup"
                  class="rounded-full p-1.5 text-muted-foreground hover:bg-muted"
                  onClick={() => setVariantDialogOpen(false)}
                  type="button"
                >
                  ✕
                </button>
              </div>
              <TextField class="mt-3 gap-1.5">
                <TextFieldInput
                  onInput={(e) => setGroupQuery(e.currentTarget.value)}
                  placeholder="🔍 cari grup varian..."
                  value={groupQuery()}
                />
              </TextField>
              <div class="mt-2 flex-1 overflow-y-auto">
                <Show
                  fallback={
                    <p class="px-1 py-4 text-caption-sm text-faint-foreground">
                      Belum ada grup varian — ketik nama untuk membuat.
                    </p>
                  }
                  when={dialogGroups().length > 0}
                >
                  <For each={dialogGroups()}>
                    {(g) => (
                      <button
                        class="flex w-full items-center justify-between gap-2 border-border border-b px-1 py-2.5 text-left"
                        onClick={() => setAttachedGroups(g.id, (on) => !on)}
                        type="button"
                      >
                        <span class="flex-1 truncate text-body-sm">
                          {g.name}
                          <span class="ml-1.5 text-caption-sm text-faint-foreground">
                            · {g.options.length} opsi
                          </span>
                        </span>
                        <Show
                          fallback={
                            <span class="font-semibold text-accent text-caption-sm">
                              + Tempel
                            </span>
                          }
                          when={attachedGroups[g.id]}
                        >
                          <span class="font-semibold text-caption-sm text-primary">
                            ✓ Nempel
                          </span>
                        </Show>
                      </button>
                    )}
                  </For>
                </Show>
                <Show when={q().length > 0 && !hasExactGroup()}>
                  <Show
                    fallback={
                      <button
                        class="mt-2 flex w-full items-center gap-2 rounded-lg border border-accent border-dashed px-3 py-2.5 text-left font-semibold text-accent text-caption-sm"
                        onClick={() => setCreatingGroup(true)}
                        type="button"
                      >
                        + Buat grup "{groupQuery().trim()}" (pilih satu · wajib)
                      </button>
                    }
                    when={creatingGroup()}
                  >
                    <div class="mt-2 flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2.5">
                      <span class="shrink-0 text-caption-sm text-muted-foreground">
                        Opsi pertama:
                      </span>
                      <input
                        class="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-1 text-caption-sm"
                        onInput={(e) => setFirstOption(e.currentTarget.value)}
                        placeholder="mis. Jeruk"
                        type="text"
                        value={firstOption()}
                      />
                      <button
                        class="shrink-0 rounded-lg bg-primary px-3 py-1.5 font-semibold text-caption-sm text-primary-foreground"
                        onClick={() => void createGroupInline()}
                        type="button"
                      >
                        Simpan
                      </button>
                      <button
                        class="text-caption-sm text-muted-foreground"
                        onClick={() => setCreatingGroup(false)}
                        type="button"
                      >
                        Batal
                      </button>
                    </div>
                  </Show>
                </Show>
              </div>
            </AdaptiveDialogContent>
          </AdaptiveDialog>
          </Show>

          {/* ── Stok ── */}
          <div
            class={
              stokHighlight()
                ? "rounded-xl ring-2 ring-primary ring-offset-2 ring-offset-background"
                : undefined
            }
            ref={(el) => {
              stokCardRef = el;
            }}
          >
            <Card>
              <CardHeader class="p-5 pb-2">
                <CardTitle>Stok</CardTitle>
              </CardHeader>
              <CardContent class="p-5 pt-3">
                <Show when={selectedGroupIds().length > 0}>
                  <div class="flex flex-col gap-3">
                    <p class="text-caption-sm text-muted-foreground">
                      Produk ini bervarian — stok dipantau per varian. Kosong =
                      belum dipantau; koreksi lewat Stock Opname Varian.
                    </p>
                    <For each={selectedGroupIds()}>
                      {(groupId) => {
                        const group = (groupsQuery.data() ?? []).find(
                          (g) => g.id === groupId
                        );
                        if (!group) {
                          return null;
                        }
                        return (
                          <div>
                            <div class="mb-1 font-semibold text-caption-sm text-muted-foreground">
                              {group.name}
                            </div>
                            <For each={group.options}>
                              {(option) => {
                                const qtyEntry = () =>
                                  startingOption[option.id];
                                const trackedQty = () =>
                                  optionQtyMap().get(option.id);
                                return (
                                  <div class="py-1.5">
                                    <div class="flex items-center justify-between gap-2">
                                      <span class="flex-1 truncate text-body-sm">
                                        {option.label}
                                      </span>
                                      <Show
                                        fallback={
                                          <button
                                            class="rounded-lg border border-border px-2.5 py-1 font-semibold text-accent text-caption-sm"
                                            onClick={() =>
                                              beginStartOption(option.id)
                                            }
                                            type="button"
                                          >
                                            Mulai Pantau
                                          </button>
                                        }
                                        when={trackedQty() != null}
                                      >
                                        <span class="rounded-full border border-border px-2 py-0.5 text-caption-sm text-muted-foreground">
                                          {trackedQty()} tersimpan
                                        </span>
                                      </Show>
                                    </div>
                                    <Show when={qtyEntry()}>
                                      {(entry) => (
                                        <div class="mt-1.5 flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-2">
                                          <label class="flex items-center gap-1.5 text-caption text-muted-foreground">
                                            Stok
                                            <input
                                              class="w-14 rounded-md border border-input bg-background px-2 py-1 text-right font-semibold text-foreground tabular-nums"
                                              onInput={(e) =>
                                                setStartingOption(
                                                  option.id,
                                                  "qty",
                                                  e.currentTarget.value
                                                )
                                              }
                                              placeholder="0"
                                              type="number"
                                              value={entry().qty}
                                            />
                                          </label>
                                          <label class="flex items-center gap-1.5 text-caption text-muted-foreground">
                                            Min
                                            <input
                                              class="w-12 rounded-md border border-input bg-background px-2 py-1 text-right text-foreground tabular-nums"
                                              onInput={(e) =>
                                                setStartingOption(
                                                  option.id,
                                                  "min",
                                                  e.currentTarget.value
                                                )
                                              }
                                              type="number"
                                              value={Number(entry().min) || 0}
                                            />
                                          </label>
                                          <button
                                            class="ml-auto rounded-lg bg-primary px-3 py-1 font-semibold text-caption-sm text-primary-foreground"
                                            onClick={() =>
                                              saveStartOption(
                                                option.id,
                                                option.label
                                              )
                                            }
                                            type="button"
                                          >
                                            Simpan
                                          </button>
                                          <button
                                            class="text-caption-sm text-muted-foreground hover:text-foreground"
                                            onClick={() =>
                                              cancelStartOption(option.id)
                                            }
                                            type="button"
                                          >
                                            Batal
                                          </button>
                                        </div>
                                      )}
                                    </Show>
                                  </div>
                                );
                              }}
                            </For>
                            <div class="mt-1.5 flex items-center gap-2">
                              <input
                                class="min-w-0 flex-1 rounded-md border border-accent/60 border-dashed bg-background px-2 py-1.5 text-caption-sm text-foreground placeholder:text-faint-foreground"
                                onInput={(e) =>
                                  setOptionDraft(
                                    group.id,
                                    e.currentTarget.value
                                  )
                                }
                                placeholder="+ buat opsi — ketik nama..."
                                type="text"
                                value={optionDraft[group.id] ?? ""}
                              />
                            </div>
                            <Show
                              when={
                                (optionDraft[group.id] ?? "").trim().length >
                                  0 &&
                                !group.options.some(
                                  (o) =>
                                    o.label.toLowerCase() ===
                                    (optionDraft[group.id] ?? "")
                                      .trim()
                                      .toLowerCase()
                                )
                              }
                            >
                              <button
                                class="mt-1.5 w-full rounded-md border border-accent border-dashed px-2 py-1 font-semibold text-accent text-caption-sm"
                                onClick={() =>
                                  void createOptionInline(
                                    group.id,
                                    optionDraft[group.id] ?? ""
                                  )
                                }
                                type="button"
                              >
                                + Buat opsi "
                                {(optionDraft[group.id] ?? "").trim()}"
                              </button>
                            </Show>
                          </div>
                        );
                      }}
                    </For>
                  </div>
                </Show>
                <Show when={selectedGroupIds().length === 0}>
                  <RadioGroup
                    onChange={(v) => {
                      setStockMode(v as StockMode);
                      setStokHighlight(false);
                    }}
                    value={stockMode()}
                  >
                    <RadioOption
                      description="Stok tidak dipantau — produk selalu bisa dijual"
                      label="Tidak terbatas"
                      value="unlimited"
                    />
                    <RadioOption
                      description="Pantau stok — kelola via Stok & Opname"
                      label="Terbatas"
                      value="limited"
                    />
                  </RadioGroup>

                  <Show when={stockMode() === "limited"}>
                    <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <Show
                        fallback={
                          <NumberField class="gap-1.5">
                            <NumberFieldLabel>Stok Saat Ini</NumberFieldLabel>
                            <NumberFieldInput
                              onChange={(v) => setInitialQty(String(v))}
                              placeholder="0"
                              value={
                                Number.parseInt(initialQty(), 10) || undefined
                              }
                            />
                          </NumberField>
                        }
                        when={isEditing() && wasTracked()}
                      >
                        <div class="flex flex-col gap-1.5">
                          <span class={labelClass}>Stok Saat Ini</span>
                          <div class="flex h-10 items-center justify-between gap-2 rounded-md border border-border/50 bg-muted/40 px-3">
                            <span class="font-sans text-body-sm text-foreground">
                              {trackedOnHand()}
                            </span>
                            <A
                              class="font-medium text-caption-sm text-primary"
                              href="/inventory/stocktake/new"
                            >
                              Atur via Opname
                            </A>
                          </div>
                        </div>
                      </Show>

                      <NumberField class="gap-1.5">
                        <NumberFieldLabel>
                          Stok Minimum (opsional)
                        </NumberFieldLabel>
                        <NumberFieldInput
                          onChange={(v) => setThreshold(String(v))}
                          placeholder="5"
                          value={Number.parseInt(threshold(), 10) || undefined}
                        />
                      </NumberField>
                    </div>
                  </Show>

                  <Show when={wasTracked() && stockMode() === "unlimited"}>
                    <p class="mt-3 text-caption-sm text-faint-foreground">
                      Riwayat stok tetap tersimpan di Riwayat Stok.
                    </p>
                  </Show>
                </Show>
              </CardContent>
            </Card>
          </div>

          {/* ── Resep ── */}
          <Card>
            <CardHeader class="p-5 pb-2">
              <CardTitle>Resep</CardTitle>
            </CardHeader>
            <CardContent class="p-5 pt-3">
              <RecipeField
                addLabel="Tambah Bahan"
                emptyMessage="Belum ada bahan — penjualan tidak mengurangi stok bahan baku"
                items={recipeItems()}
                onQty={(ingredientId, qty) =>
                  setRecipeRows((rows) =>
                    rows.map((r) =>
                      r.ingredientId === ingredientId
                        ? { ...r, qtyPerUnit: qty }
                        : r
                    )
                  )
                }
                onRemove={(ingredientId) =>
                  setRecipeRows((rows) =>
                    rows.filter((r) => r.ingredientId !== ingredientId)
                  )
                }
                onSelect={(ingredientId) =>
                  setRecipeRows((rows) => {
                    if (rows.some((r) => r.ingredientId === ingredientId)) {
                      return rows.filter(
                        (r) => r.ingredientId !== ingredientId
                      );
                    }
                    return [...rows, { ingredientId, qtyPerUnit: 1 }];
                  })
                }
                rows={recipeRows}
                sheetTitle="Pilih Bahan Baku"
              />
              <p class="mt-1.5 text-caption-sm text-faint-foreground">
                Penjualan produk ini otomatis mengurangi stok bahan sesuai
                jumlah per porsi.
              </p>
            </CardContent>
          </Card>

          {/* ── Actions ── */}
          <div class="mt-2 flex items-center justify-end gap-3">
            <Button
              look="outline"
              onClick={() => goBackTo("/catalog?tab=produk")}
              tone="neutral"
              type="button"
            >
              Batal
            </Button>
            <Button
              disabled={saving() || product.loading}
              onClick={handleSave}
              type="button"
            >
              {saveLabel()}
            </Button>
          </div>
        </div>
      </div>
    </SubPageShell>
  );
}
