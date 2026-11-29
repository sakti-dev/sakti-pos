import {
  A,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "@solidjs/router";
import {
  createEffect,
  createResource,
  createSignal,
  For,
  onCleanup,
  onMount,
  Show,
} from "solid-js";
import { createStore } from "solid-js/store";
import { toast } from "solid-sonner";
import { UploadIcon, XCloseIcon } from "~/assets";
import { SubPageShell } from "~/components/layout/sub-page-shell/sub-page-shell";
import {
  PickerField,
  PickerFieldContent,
  PickerFieldCreateOption,
  PickerFieldEmpty,
  PickerFieldOptions,
  PickerFieldRoot,
  PickerFieldTrigger,
} from "~/components/picker-field";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import {
  NumberField,
  NumberFieldInput,
  NumberFieldLabel,
} from "~/components/ui/number-field";
import { TabButton } from "~/components/ui/tabs";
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
import {
  saveProductFormDraft,
  takePendingAttach,
  takeProductFormDraft,
} from "./product-form-draft";
import { resolveStockSteps, type StockMode } from "./stock-steps";

const logger = createLogger({ domain: "POS", module: "product-form" });

const labelClass =
  "font-medium text-body-sm text-foreground leading-none tracking-normal";

interface StagedPhoto {
  readonly assetId: string | null;
  readonly url: string;
}

export default function ProductFormPage() {
  const params = useParams();
  const navigate = useNavigate();

  const isEditing = () => Boolean(params.id) && params.id !== "new";

  // Round-trip state: returning from the variant form restores the whole
  // draft plus attaches the freshly created group (add mode).
  const pendingGroupId = takePendingAttach();
  const incomingDraft =
    pendingGroupId && !isEditing() ? takeProductFormDraft() : null;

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
  /** Variant products only: whose stock is watched — the beng-beng case
      (Hot/Ice are serving choices) tracks the parent, SKU groups track
      per variant. */
  const [stockLevel, setStockLevel] = createSignal<"product" | "variant">(
    "variant"
  );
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

  // Restore the draft (name, price, photo, resep, attachments) — only in
  // add mode; edit mode re-hydrates everything from the DB.
  if (incomingDraft) {
    setName(incomingDraft.name);
    setCategory(incomingDraft.categoryId);
    setPrice(incomingDraft.price);
    setStockMode(incomingDraft.stockMode);
    setInitialQty(incomingDraft.initialQty);
    setThreshold(incomingDraft.threshold);
    setPhoto(incomingDraft.photo as StagedPhoto | null);
    setRecipeRows(incomingDraft.recipeRows as RecipeRowState[]);
    setRecipeHydrated(true);
    for (const [id, on] of Object.entries(incomingDraft.attachedGroups)) {
      setAttachedGroups(id, on);
    }
    setAttachedGroups(pendingGroupId as string, true);
  }

  // Snapshot the add-mode form on leave — restored when returning from the
  // variant form (gated by the pending attach, see restore above).
  onCleanup(() => {
    if (!isEditing()) {
      saveProductFormDraft({
        name: name(),
        categoryId: category(),
        price: price(),
        stockMode: stockMode(),
        initialQty: initialQty(),
        threshold: threshold(),
        photo: photo(),
        recipeRows: recipeRows as unknown[],
        attachedGroups: { ...attachedGroups },
      });
    }
  });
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
          setStockMode(
            (existing()?.stockManaged ?? false) || stock?.tracked
              ? "limited"
              : "unlimited"
          );
          setTrackedOnHand(stock?.onHandQty ?? null);
          setThreshold(stock?.tracked ? String(stock.lowStockThreshold) : "");
          /* A parent-tracked product with variants = "per produk" level
             (the beng-beng case); anything else starts at "per varian". */
          setStockLevel(stock?.tracked ? "product" : "variant");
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
    /* Variant products choose a stock level: "per varian" must not leave
       a parent row behind (double counting), "per produk" must leave no
       per-option rows — evakuasi runs here, at save, where the other
       stock steps live. */
    const hasVariants = selectedGroupIds().length > 0;
    logger.info("stock_steps_enter", {
      product_id: productId,
      has_variants: hasVariants,
      stock_level: stockLevel(),
      stock_mode: stockMode(),
      tracked_options: optionQtyMap().size,
    });
    if (hasVariants && stockLevel() === "variant") {
      await stopTracking("product", productId);
      return;
    }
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
    if (hasVariants) {
      for (const optionId of optionQtyMap().keys()) {
        await stopTracking("modifier_option", optionId);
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

    logger.info("product_save_started", {
      mode: isEditing() ? "edit" : "create",
      stock_mode: stockMode(),
      stock_level: stockLevel(),
      variant_groups: selectedGroupIds().length,
    });
    setSaving(true);
    try {
      let productId: string;
      if (isEditing() && existing()) {
        await updateProduct(existing()!.id, {
          categoryId: category(),
          ...(photo()?.assetId ? { imageAssetId: photo()!.assetId } : {}),
          name: valid.name,
          price: valid.price,
          stockManaged: stockMode() === "limited",
        });
        productId = existing()!.id;
        logger.info("product_persisted", {
          product_id: productId,
          kind: "update",
        });
        toast.success("Produk diperbarui");
      } else {
        const created = await createProduct({
          categoryId: category(),
          ...(photo()?.assetId ? { imageAssetId: photo()!.assetId } : {}),
          name: valid.name,
          price: valid.price,
          stockManaged: stockMode() === "limited",
        });
        productId = created.id;
        logger.info("product_persisted", {
          product_id: productId,
          kind: "create",
        });
        toast.success(
          photo()?.assetId
            ? "Produk ditambahkan — foto akan diproses di background"
            : "Produk ditambahkan"
        );
      }
      await setProductModifierGroups(productId, selectedGroupIds());
      logger.info("pmg_saved", {
        product_id: productId,
        groups: selectedGroupIds().length,
      });
      await runStockSteps(productId);
      logger.info("stock_steps_done", { product_id: productId });
      await setProductIngredients(productId, [...recipeRows]);
      logger.info("product_save_done", { product_id: productId });
      goBackTo("/catalog?tab=produk");
    } catch (error) {
      logger.error("PRODUCT_SAVE_FAILED", {
        error: String(error),
        message: error instanceof Error ? error.message : undefined,
      });
      toast.error("Gagal menyimpan produk");
      setSaving(false);
    }
  };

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
              <Show when={selectedGroupIds().length === 0}>
                <div class="mb-3 flex flex-col items-center gap-1 rounded-lg border border-border border-dashed py-5 text-center">
                  <p class="text-body-sm text-muted-foreground">
                    Belum ada varian
                  </p>
                  <p class="text-caption text-faint-foreground">
                    Produk dijual tanpa pilihan varian. Pilih grup di bawah
                    untuk menambah — mis. Rasa atau Ukuran.
                  </p>
                </div>
              </Show>
              <div class="flex flex-col gap-2">
                <For each={selectedGroupIds()}>
                  {(groupId) => {
                    const grp = () =>
                      (groupsQuery.data() ?? []).find((x) => x.id === groupId);
                    return (
                      <Show when={grp()}>
                        {(g) => (
                          <div class="rounded-lg border border-border bg-muted/30 p-3">
                            <div class="flex items-center justify-between gap-2">
                              <span class="font-semibold text-caption-sm">
                                {g().name}
                                <span class="ml-1.5 font-normal text-faint-foreground">
                                  {g().selectionType === "single"
                                    ? "pilih satu"
                                    : "bisa beberapa"}{" "}
                                  · {g().isRequired ? "wajib" : "opsional"}
                                </span>
                              </span>
                              <div class="flex shrink-0 items-center gap-1.5">
                                <button
                                  class="rounded-md border border-border px-2 py-0.5 text-caption-sm text-foreground hover:bg-muted"
                                  onClick={() => {
                                    setAttachedGroups(g().id, false);
                                    toast.success(
                                      `${g().name} dilepas — simpan produk untuk terapkan`
                                    );
                                  }}
                                  type="button"
                                >
                                  Lepas
                                </button>
                                <button
                                  class="rounded-md border border-border px-2 py-0.5 text-caption-sm text-foreground hover:bg-muted"
                                  onClick={() => {
                                    const suffix = isEditing()
                                      ? `?forProduct=${params.id}&return=product`
                                      : "?return=product";
                                    navigate(
                                      `/catalog/variant/${g().id}${suffix}`
                                    );
                                  }}
                                  type="button"
                                >
                                  Edit
                                </button>
                              </div>
                            </div>
                            <div class="mt-1.5 flex flex-col gap-1">
                              <For each={g().options}>
                                {(o) => (
                                  <div class="flex items-center justify-between gap-2 rounded-md bg-background px-2.5 py-1.5">
                                    <span class="truncate text-body-sm">
                                      {o.label}
                                    </span>
                                    <span class="text-caption-sm text-muted-foreground tabular-nums">
                                      {o.priceOverrideMinorUnits == null
                                        ? "ikut produk"
                                        : `Rp ${(o.priceOverrideMinorUnits / 100).toLocaleString("id-ID")}`}
                                    </span>
                                  </div>
                                )}
                              </For>
                            </div>
                            <Show when={g().products.length > 1}>
                              <p class="mt-1 text-caption text-faint-foreground">
                                dipakai {g().products.length} produk — perubahan
                                opsi muncul di semuanya
                              </p>
                            </Show>
                          </div>
                        )}
                      </Show>
                    );
                  }}
                </For>
                <div class="mt-2">
                  <PickerFieldRoot
                    multiple
                    onCreateNavigate={(query) => {
                      const forPart = isEditing()
                        ? `&forProduct=${params.id}`
                        : "";
                      const target = `/catalog/variant/new?return=product${forPart}&name=${encodeURIComponent(query)}`;
                      logger.info("form_create_navigate", {
                        target,
                        path_before: window.location.pathname,
                      });
                      navigate(target);
                      logger.info("form_create_navigated", {
                        path_after: window.location.pathname,
                      });
                      setTimeout(() => {
                        logger.info("form_create_path_settled", {
                          path_settled: window.location.pathname,
                        });
                      }, 300);
                    }}
                    onToggle={(id) => setAttachedGroups(id, (on) => !on)}
                    options={(groupsQuery.data() ?? []).map((g) => ({
                      label: g.name,
                      meta: `${g.options.length} opsi`,
                      value: g.id,
                    }))}
                    placeholder="Pilih varian"
                    selectedValues={selectedGroupIds()}
                    title="Pilih Varian"
                  >
                    <PickerFieldTrigger isSelect={false}>
                      <span class="flex w-full items-center justify-center rounded-lg border border-accent px-3 py-2 font-semibold text-accent text-caption-sm">
                        Tambah Varian
                      </span>
                    </PickerFieldTrigger>
                    <PickerFieldContent title="Pilih Varian">
                      <PickerFieldCreateOption />
                      <PickerFieldOptions />
                      <PickerFieldEmpty />
                    </PickerFieldContent>
                  </PickerFieldRoot>
                </div>
              </div>
            </CardContent>
          </Card>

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
              <CardHeader class="flex flex-row items-center justify-between gap-2 p-5 pb-2">
                <CardTitle>Stok</CardTitle>
                <label class="relative inline-flex h-6 w-11 shrink-0 items-center">
                  <input
                    checked={stockMode() === "limited"}
                    class="peer sr-only"
                    onChange={(e) => {
                      setStockMode(
                        e.currentTarget.checked ? "limited" : "unlimited"
                      );
                      setStokHighlight(false);
                    }}
                    type="checkbox"
                  />
                  <span
                    aria-hidden
                    class="block h-6 w-11 rounded-full bg-border transition-colors duration-250 before:absolute before:bottom-[3px] before:left-[3px] before:size-5 before:rounded-full before:bg-white before:shadow-card before:transition-transform before:duration-250 before:content-[''] peer-checked:bg-primary peer-checked:before:translate-x-5 dark:peer-checked:bg-accent"
                    role="presentation"
                  />
                </label>
              </CardHeader>
              <CardContent class="p-5 pt-3">
                <Show when={stockMode() === "limited"}>
                  <div class="flex flex-col gap-3">
                    <Show when={selectedGroupIds().length > 0}>
                      <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <TabButton
                          active={stockLevel() === "product"}
                          class="flex-col items-start gap-1 whitespace-normal px-3 py-2.5 text-left"
                          onClick={() => {
                            setStockLevel("product");
                            setStokHighlight(false);
                          }}
                          tone="accent"
                        >
                          <span class="font-medium text-body-sm">
                            Per produk
                          </span>
                          <span class="text-caption text-muted-foreground">
                            Satu stok — varian cuma pilihan sajian (mis.
                            Hot/Ice)
                          </span>
                        </TabButton>
                        <TabButton
                          active={stockLevel() === "variant"}
                          class="flex-col items-start gap-1 whitespace-normal px-3 py-2.5 text-left"
                          onClick={() => {
                            setStockLevel("variant");
                            setStokHighlight(false);
                          }}
                          tone="accent"
                        >
                          <span class="font-medium text-body-sm">
                            Per varian
                          </span>
                          <span class="text-caption text-muted-foreground">
                            Tiap varian punya stok sendiri (mis. per rasa)
                          </span>
                        </TabButton>
                      </div>
                    </Show>

                    <Show when={stockLevel() === "variant"}>
                      <div class="flex flex-col gap-3">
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
                                                  value={
                                                    Number(entry().min) || 0
                                                  }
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
                              </div>
                            );
                          }}
                        </For>
                      </div>
                    </Show>
                    <Show
                      when={
                        selectedGroupIds().length === 0 ||
                        stockLevel() === "product"
                      }
                    >
                      <Show when={stockMode() === "limited"}>
                        <div class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <Show
                            fallback={
                              <NumberField class="gap-1.5">
                                <NumberFieldLabel>
                                  Stok Saat Ini
                                </NumberFieldLabel>
                                <NumberFieldInput
                                  onChange={(v) => setInitialQty(String(v))}
                                  placeholder="0"
                                  value={
                                    Number.parseInt(initialQty(), 10) ||
                                    undefined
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
                              value={
                                Number.parseInt(threshold(), 10) || undefined
                              }
                            />
                          </NumberField>
                        </div>
                      </Show>
                    </Show>
                  </div>
                </Show>
                <Show when={stockMode() === "unlimited"}>
                  <Show when={wasTracked()}>
                    <p class="mt-1 text-caption-sm text-faint-foreground">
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
