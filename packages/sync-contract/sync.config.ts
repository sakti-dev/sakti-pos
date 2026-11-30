import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineSyncConfig } from "baresync/generator";

const __dirname = fileURLToPath(new URL(".", import.meta.url));

export const syncGeneratorConfig = defineSyncConfig({
  apiSyncedSchema: path.join(__dirname, "src", "api-synced-schema.ts"),
  localSyncedSchema: path.join(__dirname, "src", "local-synced-schema.ts"),
  outputDir: "./generated",
  tables: {
    merchants: { scopeColumn: "id" },
    outlets: { scopeColumn: "merchantId" },
    registers: { scopeColumn: "outletId" },
    staff: { scopeColumn: "merchantId" },
    categories: { scopeColumn: "merchantId" },
    assets: { scopeColumn: "merchantId" },
    products: { scopeColumn: "merchantId" },
    outletProducts: { scopeColumn: "outletId" },
    modifierGroups: { scopeColumn: "merchantId" },
    modifierOptions: { scopeColumn: "merchantId" },
    productModifierGroups: { scopeColumn: "merchantId" },
    orders: { scopeColumn: "outletId" },
    orderItems: { scopeColumn: "outletId" },
    ingredients: { scopeColumn: "merchantId" },
    ingredientCategories: { scopeColumn: "merchantId" },
    cookingRecipes: { scopeColumn: "merchantId" },
    productIngredients: { scopeColumn: "merchantId" },
    inventoryStocks: { scopeColumn: "outletId" },
    stocktakes: { scopeColumn: "outletId" },
    stocktakeLines: { scopeColumn: "outletId" },
    goodsReceipts: { scopeColumn: "outletId" },
    goodsReceiptLines: { scopeColumn: "outletId" },
    stockAdjustments: { scopeColumn: "outletId" },
    cashShifts: { scopeColumn: "outletId" },
    wallets: { scopeColumn: "outletId" },
    walletTransactions: { scopeColumn: "outletId" },
    orderItemModifiers: { scopeColumn: "outletId" },
    productVariants: { scopeColumn: "merchantId" },
    diningZones: { scopeColumn: "merchantId" },
    diningTables: { scopeColumn: "merchantId" },
    merchantSettings: { scopeColumn: "merchantId" },
    paymentSettings: { scopeColumn: "merchantId" },
  },
});
