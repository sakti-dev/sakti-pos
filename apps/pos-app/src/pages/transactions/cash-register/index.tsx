import { A, useLocation, useNavigate } from "@solidjs/router";
import {
  createEffect,
  createResource,
  createSignal,
  For,
  onMount,
  Show,
} from "solid-js";
import { toast } from "solid-sonner";
import { ArrowLeftIcon, CartShoppingIcon, GridIcon } from "~/assets";
import { SafeAreaShell } from "~/components/layout/safe-area-shell";
import { SearchBar } from "~/components/search-bar";
import {
  DrawerBody,
  DrawerHeader,
  DrawerRoot,
  DrawerTitle,
  DrawerTrigger,
} from "~/components/ui/drawer";
import { FadeIn } from "~/components/ui/fade-in";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { getOpenShift } from "~/db/cash-shifts";
import { getCategories, getProducts } from "~/db/catalog";
import {
  getProductModifierGroups,
  type ModifierGroupRow,
} from "~/db/modifier-groups";
import {
  getVariantPriceRanges,
  getProductVariants,
} from "~/db/product-variants";
import { useDrizzleQuery } from "~/lib/api/use-drizzle-query";
import type { DraftOrder } from "~/lib/sales/order-repository";
import * as sale from "~/lib/sales/sale-session";
import type { LineModifier, Product } from "~/lib/sales/types";
import { formatRupiah, productPriceLine } from "~/lib/utils";
import { CartList } from "./components/cart-list";
import { CartPanel } from "./components/cart-panel";
import { CartTotals } from "./components/cart-totals";
import { CustomItemDialog } from "./components/custom-item-dialog";
import { HeldOrdersDialog } from "./components/held-orders-dialog";
import { type SheetVariant, ModifierSheet } from "./components/modifier-sheet";
import { ProcessModeDialog } from "./components/process-mode-dialog";
import { ProductGrid } from "./components/product-grid";

export default function CashRegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const thisPath = "/transactions/cash-register";
  const [activeCat, setActiveCat] = createSignal<string>("all");
  const [search, setSearch] = createSignal("");
  const [sheetOpen, setSheetOpen] = createSignal(false);
  const shiftQuery = useDrizzleQuery(["drizzle", "cash-shifts", "open"], () =>
    getOpenShift()
  );
  const shift = () => shiftQuery.data() ?? null;

  // Shift gate: no open shift for this outlet → the open screen owns
  // the flow. Only when the user NAVIGATES here deliberately (initial
  // route, link, login) — an effect that fires on this page's own
  // transitions would fight the user leaving via the back arrow.
  // `fetching` guards against stale cache: right after Mulai Jualan the
  // cached entry still holds the closed-shift null while the refetch
  // that would return the new shift is in flight.
  createEffect(() => {
    const gateIdle = !(shiftQuery.loading() || shiftQuery.fetching());
    if (gateIdle && shift() == null && location.pathname === thisPath) {
      navigate("/transactions/cash-register/shift-open", { replace: true });
    }
  });

  const [categories] = createResource(getCategories);
  const [productRows] = createResource(() => getProducts());

  const [variantRanges] = createResource(getVariantPriceRanges);

  const cart = sale.getCart;

  const categoryNames = () => {
    const map = new Map<string, string>();
    for (const c of categories() ?? []) {
      map.set(c.id, c.name);
    }
    return map;
  };

  const products = (): Product[] =>
    (productRows() ?? []).map((row) => ({
      categoryId: row.categoryId,
      id: row.id,
      imageAssetId: row.imageAssetId,
      name: row.name,
      price: row.priceMinorUnits / 100,
      priceDisplay: productPriceLine(
        row,
        variantRanges()?.get(row.id)
      ),
    }));

  const filteredByCat = (cat: string) => {
    const q = search().toLowerCase();
    return products().filter((p) => {
      const catOk =
        cat === "all" ||
        p.categoryId === cat ||
        (cat === "uncategorized" && p.categoryId === null);
      const searchOk = !q || p.name.toLowerCase().includes(q);
      return catOk && searchOk;
    });
  };

  const [sheetProduct, setSheetProduct] = createSignal<Product | null>(null);
  const [sheetGroups, setSheetGroups] = createSignal<ModifierGroupRow[]>([]);
  const [sheetVariants, setSheetVariants] = createSignal<SheetVariant[]>([]);

  const addToCart = async (id: string) => {
    const product = products().find((p) => p.id === id);
    if (!product) {
      return;
    }
    const name =
      (product.categoryId && categoryNames().get(product.categoryId)) || "";
    const groups = await getProductModifierGroups(id);
    const variants = await getProductVariants(id);
    if (groups.length === 0 && variants.length === 0) {
      sale.addToCart(product, name);
      return;
    }
    // Products with variants or modifier groups go through the sheet.
    setSheetGroups(groups);
    setSheetVariants(
      variants.map((v) => ({ id: v.id, name: v.name, price: v.priceMinorUnits / 100 }))
    );
    setSheetProduct(product);
  };

  const addFromSheet = (modifiers: readonly LineModifier[]) => {
    const product = sheetProduct();
    if (!product) {
      return;
    }
    const name =
      (product.categoryId && categoryNames().get(product.categoryId)) || "";
    sale.addToCart(product, name, modifiers);
    setSheetProduct(null);
  };

  const increment = sale.increment;
  const decrement = sale.decrement;

  const cartTotal = () => sale.totals().total;
  const cartItemCount = () => cart().reduce((s, c) => s + c.qty, 0);
  const [customOpen, setCustomOpen] = createSignal(false);
  const [processOpen, setProcessOpen] = createSignal(false);
  const [heldOpen, setHeldOpen] = createSignal(false);
  const [heldDrafts, setHeldDrafts] = createSignal<DraftOrder[]>([]);
  const refreshHeld = () => {
    sale
      .listHeldDrafts()
      .then(setHeldDrafts)
      .catch(() => setHeldDrafts([]));
  };
  onMount(refreshHeld);

  return (
    <Show fallback={null} when={!shiftQuery.loading() && shift() != null}>
      <SafeAreaShell
        class="bg-muted"
        data-ssgoi-transition="/transactions/cash-register"
      >
        <div class="flex h-full">
          {/* Left column — catalog */}
          <div class="flex min-h-0 flex-1 flex-col overflow-hidden bg-background">
            <FadeIn
              class="flex h-header shrink-0 items-center justify-between gap-3.5 border-border border-b bg-card px-3.5 lg:px-5"
              duration={0.4}
              x={-20}
            >
              <div class="flex shrink-0 items-center gap-3.5">
                <A
                  aria-label="Kembali"
                  class="grid h-[38px] w-[38px] place-items-center rounded-xl border border-border bg-card text-foreground transition-colors duration-150 hover:border-primary/20 hover:bg-primary/5"
                  href="/"
                >
                  <ArrowLeftIcon class="size-5" />
                </A>
                <span class="font-bold font-display text-body-lg text-foreground">
                  Transaksi Baru
                </span>
              </div>
              <button
                aria-label="Tutup shift"
                class="ml-auto flex shrink-0 items-center gap-2 rounded-full border border-success/30 bg-success/10 px-3.5 py-2 font-semibold text-caption-sm text-success transition-colors hover:bg-success/20 lg:ml-0"
                onClick={() =>
                  navigate("/transactions/cash-register/shift-close")
                }
                type="button"
              >
                <span class="relative flex size-2">
                  <span class="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-60" />
                  <span class="relative inline-flex size-2 rounded-full bg-current" />
                </span>
                Shift Buka
              </button>
              <SearchBar
                class="hidden w-72 lg:flex"
                mode="compact"
                onInput={setSearch}
                placeholder="Cari menu..."
                value={search()}
              />
            </FadeIn>

            <FadeIn
              class="flex min-h-0 flex-1 flex-col overflow-hidden p-3.5 pb-20 lg:gap-4 lg:p-5"
              delay={0.08}
              duration={0.45}
              y={16}
            >
              <Tabs
                class="flex min-h-0 flex-1 flex-col gap-3"
                onChange={(v) => setActiveCat(v)}
                value={activeCat()}
              >
                <div class="shrink-0">
                  <TabsList class="scrollbar-none flex gap-2.5 overflow-x-auto pb-1">
                    <TabsTrigger
                      aria-label="Semua"
                      class="size-12 shrink-0 justify-center p-0"
                      shape="rounded"
                      value="all"
                      variant="pill"
                    >
                      <GridIcon class="size-5" />
                    </TabsTrigger>
                    <For each={categories() ?? []}>
                      {(cat) => (
                        <TabsTrigger
                          aria-label={cat.name}
                          class="px-8 py-4 text-body"
                          shape="rounded"
                          value={cat.id}
                          variant="pill"
                        >
                          {cat.name}
                        </TabsTrigger>
                      )}
                    </For>
                  </TabsList>
                </div>

                <TabsContent
                  class="scrollbar-none min-h-0 flex-1 gap-3 overflow-y-auto px-0.5 py-1"
                  value={activeCat()}
                >
                  {/* Mobile search — scrolls with content */}
                  <SearchBar
                    class="mb-3 lg:hidden"
                    onInput={setSearch}
                    placeholder="Cari menu..."
                    value={search()}
                  />
                  <Show when={categories()}>
                    <ProductGrid
                      onAdd={addToCart}
                      products={filteredByCat(activeCat())}
                    />
                  </Show>
                </TabsContent>
              </Tabs>
            </FadeIn>
          </div>

          {/* Right column — cart sidebar (desktop only) */}
          <FadeIn
            class="hidden flex-col overflow-hidden border-border border-l bg-card lg:flex lg:w-[320px] lg:min-w-[320px] xl:w-[360px] xl:min-w-[360px]"
            delay={0.15}
            duration={0.45}
            x={40}
          >
            <CartPanel
              lines={cart()}
              onCustom={() => setCustomOpen(true)}
              onDecrement={decrement}
              onIncrement={increment}
              onProcess={() => setProcessOpen(true)}
            />
          </FadeIn>

          {/* Mobile cart drawer */}
          <DrawerRoot
            onOpenChange={setSheetOpen}
            open={sheetOpen()}
            trigger={
              <DrawerTrigger
                aria-label="Buka keranjang"
                class="fixed right-4 bottom-5 left-4 z-40 flex h-14 items-center justify-between rounded-2xl bg-primary px-5 font-semibold text-body-sm text-primary-foreground tracking-wide shadow-card transition duration-150 hover:-translate-y-0.5 hover:shadow-card-hover active:scale-[0.98] lg:hidden"
              >
                <div class="flex items-center gap-2.5">
                  <CartShoppingIcon class="h-5 w-5" />
                  <span class="grid min-w-[20px] place-items-center rounded-full bg-accent px-1.5 py-0 font-bold text-caption-sm text-primary tabular-nums">
                    {cartItemCount()}
                  </span>
                  <span>Keranjang</span>
                </div>
                <span class="font-bold text-body tabular-nums">
                  {formatRupiah(cartTotal())}
                </span>
              </DrawerTrigger>
            }
          >
            {({ close }) => (
              <>
                <DrawerHeader>
                  <DrawerTitle>Keranjang</DrawerTitle>
                </DrawerHeader>

                <DrawerBody>
                  <CartList
                    lines={cart()}
                    onDecrement={decrement}
                    onIncrement={increment}
                  />
                </DrawerBody>

                <CartTotals
                  disabled={cart().length === 0}
                  onCustom={() => setCustomOpen(true)}
                  onProcess={() => {
                    close();
                    setProcessOpen(true);
                  }}
                  totals={sale.totals()}
                />
              </>
            )}
          </DrawerRoot>
        </div>

        <ModifierSheet
          groups={sheetGroups()}
          onAdd={addFromSheet}
          variants={sheetVariants()}
          onClose={() => setSheetProduct(null)}
          product={sheetProduct()}
        />
        <CustomItemDialog
          onClose={() => setCustomOpen(false)}
          onConfirm={(name, price) => {
            sale.addCustomLine(name, price);
            toast.success(`Item Bebas ditambahkan: ${name}`);
          }}
          open={customOpen()}
        />
        <ProcessModeDialog
          onClose={() => setProcessOpen(false)}
          onHold={(customerName, note) => {
            sale
              .holdDraft({
                customerName: customerName ?? undefined,
                note: note ?? undefined,
              })
              .then(() => {
                toast.success("Pesanan ditahan — lihat di halaman Transaksi");
                refreshHeld();
                // Replace: the register page sits behind an empty cart now —
                // hardware back from Transaksi shouldn't reopen it.
                navigate("/transactions", { replace: true });
              })
              .catch((error) =>
                toast.error(`Gagal menahan pesanan: ${String(error)}`)
              );
          }}
          onPayNow={() => navigate("/transactions/payment")}
          open={processOpen()}
          prefill={() => ({
            customerName: sale.activeDraftCustomer(),
            note: sale.activeDraftNote(),
          })}
        />
        <HeldOrdersDialog
          drafts={heldDrafts()}
          onAbandon={(orderId) => {
            sale
              .abandonDraft(orderId)
              .then(refreshHeld)
              .catch((error) =>
                toast.error(`Gagal membatalkan: ${String(error)}`)
              );
          }}
          onClose={() => setHeldOpen(false)}
          onContinue={(orderId) => {
            sale
              .continueDraft(orderId)
              .then(() => {
                setHeldOpen(false);
                toast.success("Pesanan dimuat ke keranjang");
              })
              .catch((error) => toast.error(`Gagal memuat: ${String(error)}`));
          }}
          onPay={(orderId) => {
            sale
              .continueDraft(orderId)
              .then(() => {
                setHeldOpen(false);
                navigate("/transactions/payment");
              })
              .catch((error) => toast.error(`Gagal memuat: ${String(error)}`));
          }}
          open={heldOpen()}
        />
      </SafeAreaShell>
    </Show>
  );
}
