import { useNavigate, useSearchParams } from "@solidjs/router";
import { FiFileText, FiPackage, FiShoppingBag, FiTag } from "solid-icons/fi";
import { Button } from "~/components/ui/button";
import {
  Tabs,
  TabsContent,
  TabsIndicator,
  TabsList,
  TabsTrigger,
} from "~/components/ui/tabs";
import { IngredientTab } from "./components/ingredient-tab";
import { RetailTab } from "./components/retail-tab";
import { VariantTab } from "./components/variant-tab";

const SUBTITLES: Record<string, string> = {
  retail: "Pantau dan atur stok semua produk yang Anda jual",
  ingredient: "Pantau dan atur stok semua bahan yang Anda pakai",
  varian: "Pantau stok per varian — misal tiap rasa satu produk",
};

export default function InventoryPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = () =>
    params.tab === "ingredient" ||
    params.tab === "retail" ||
    params.tab === "varian"
      ? params.tab
      : "retail";

  return (
    <div
      class="flex min-h-0 flex-1 flex-col overflow-hidden"
      data-ssgoi-transition="/inventory"
    >
      <header class="shrink-0 px-4 pt-5 pb-3 lg:px-6 lg:pb-4">
        <div class="flex items-start justify-between gap-4">
          <div class="min-w-0">
            <h1 class="font-bold text-foreground text-heading-sm">Inventory</h1>
            <p class="mt-0.5 text-body-sm text-muted-foreground">
              {SUBTITLES[tab()] ?? ""}
            </p>
          </div>
          <Button
            look="outline"
            onClick={() => navigate("/inventory/history")}
            size="sm"
            tone="neutral"
          >
            <FiFileText class="h-4 w-4" /> Riwayat
          </Button>
        </div>
      </header>

      <Tabs
        class="flex min-h-0 flex-1 flex-col overflow-hidden"
        onChange={(v) => setParams({ tab: v }, { replace: true })}
        value={tab()}
      >
        <div class="shrink-0 border-border border-b">
          <TabsList class="relative grid grid-cols-3">
            <TabsIndicator class="bg-primary data-[orientation=horizontal]:h-0.5" />
            <TabsTrigger
              class="justify-center gap-2 px-4 py-2.5 lg:px-6"
              value="retail"
              variant="underline"
            >
              <FiShoppingBag class="h-4 w-4" /> Menu Jualan
            </TabsTrigger>
            <TabsTrigger
              class="justify-center gap-2 px-4 py-2.5 lg:px-6"
              value="ingredient"
              variant="underline"
            >
              <FiPackage class="h-4 w-4" /> Bahan Baku
            </TabsTrigger>
            <TabsTrigger
              class="justify-center gap-2 px-4 py-2.5 lg:px-6"
              value="varian"
              variant="underline"
            >
              <FiTag class="h-4 w-4" /> Varian
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent class="min-h-0 flex-1 overflow-hidden" value="retail">
          <RetailTab />
        </TabsContent>
        <TabsContent class="min-h-0 flex-1 overflow-hidden" value="varian">
          <VariantTab />
        </TabsContent>
        <TabsContent class="min-h-0 flex-1 overflow-hidden" value="ingredient">
          <IngredientTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
