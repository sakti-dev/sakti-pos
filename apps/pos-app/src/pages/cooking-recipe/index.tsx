import { A, useNavigate } from "@solidjs/router";
import dayjs from "dayjs";
import { createSignal, For, Show } from "solid-js";
import { SubPageShell } from "~/components/layout/sub-page-shell/sub-page-shell";
import { Button } from "~/components/ui/button";
import { getProducts } from "~/db/catalog";
import { useDrizzleQuery } from "~/lib/api/use-drizzle-query";
import {
  deleteCookingRecipe,
  listCookingRecipes,
} from "~/lib/cooking/batch-store";
import { createLogger } from "~/lib/utils";
import { ProductPickerSheet } from "./sections";

const listLogger = createLogger({ domain: "COOKING", module: "list" });

/**
 * Kalkulator Resep — entry page. Lists saved cooking recipes (batch plans
 * created here, including experiments that are not sellable menu items).
 * Creating a new batch or opening a saved one drills into the calculator.
 */
export default function CookingRecipeListPage() {
  const navigate = useNavigate();
  const [pickerOpen, setPickerOpen] = createSignal(false);
  const savedQuery = useDrizzleQuery(
    ["drizzle", "cooking", "saved-recipes"],
    () => listCookingRecipes()
  );
  const productsQuery = useDrizzleQuery(
    ["drizzle", "cooking", "product-picker"],
    () => getProducts()
  );

  /** Picker result names the batch → calculator parses the query. */
  const startBatch = (query: {
    readonly name: string;
    readonly productId?: string;
  }): void => {
    const params = new URLSearchParams({ name: query.name });
    if (query.productId) {
      params.set("productId", query.productId);
    }
    navigate(`/cooking-recipe/form?mode=create&${params.toString()}`);
  };

  const onDelete = async (id: string) => {
    await deleteCookingRecipe(id);
    savedQuery.refetch();
    listLogger.info("recipe_deleted_from_list", { rowId: id });
  };

  return (
    <SubPageShell backHref="/" backTo="/" title="Kalkulator Resep">
      <div class="flex min-h-dvh flex-col gap-4 p-4">
        <Button
          class="w-full"
          data-testid="create-new"
          onClick={() => setPickerOpen(true)}
        >
          + Buat resep baru
        </Button>

        <Button
          class="w-full"
          data-testid="open-timer"
          onClick={() => navigate("/cooking-recipe/timer")}
        >
          ⏲ Timer Batch
        </Button>

        <ProductPickerSheet
          onCreateExperiment={(name) => {
            startBatch({ name });
          }}
          onPick={(productId, name) => {
            startBatch({ name, productId });
          }}
          open={pickerOpen()}
          products={(productsQuery.data() ?? []).map((p) => ({
            id: p.id,
            name: p.name,
          }))}
          setOpen={setPickerOpen}
        />

        <Show
          fallback={
            <p
              class="mt-8 text-center text-muted-foreground text-sm"
              data-testid="empty-state"
            >
              Belum ada resep masak tersimpan.
              <br />
              Buat batch pertamamu lewat tombol di atas.
            </p>
          }
          when={(savedQuery.data() ?? []).length > 0}
        >
          <section>
            <h2 class="mb-2 font-semibold text-muted-foreground text-sm">
              Resep tersimpan
            </h2>
            <div class="flex flex-col gap-2" data-testid="saved-recipes">
              <For
                each={[...savedQuery.data()].sort((a, b) =>
                  a.name.localeCompare(b.name, "id")
                )}
              >
                {(recipe) => (
                  <div
                    class="flex items-center justify-between gap-2 rounded-lg border border-border p-3"
                    data-testid={`saved-${recipe.id}`}
                  >
                    <A
                      class="min-w-0 flex-1"
                      href={`/cooking-recipe/${recipe.id}`}
                    >
                      <p class="truncate font-semibold text-sm">
                        {recipe.name}
                      </p>
                      <p class="text-muted-foreground text-xs">
                        disimpan {dayjs(recipe.updatedAt).format("D MMM YYYY")}
                      </p>
                    </A>
                    <Button
                      aria-label={`Hapus ${recipe.name}`}
                      data-testid={`delete-${recipe.id}`}
                      look="outline"
                      onClick={() => onDelete(recipe.id)}
                      size="sm"
                    >
                      Hapus
                    </Button>
                  </div>
                )}
              </For>
            </div>
          </section>
        </Show>
      </div>
    </SubPageShell>
  );
}
