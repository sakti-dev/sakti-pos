import {
  ColorModeProvider,
  ColorModeScript,
  createLocalStorageManager,
  useColorMode,
} from "@kobalte/core";
import { Route, Router } from "@solidjs/router";
import { invoke } from "@tauri-apps/api/core";
import { createEffect } from "solid-js";
import { AssetKeeperLayer } from "~/lib/assets/keeper";
import { AuthProvider } from "~/lib/auth/provider";
import { AppShell } from "./components/layout/app-shell";
import { Toaster } from "./components/ui/toaster";
import AssistantPage from "./pages/assistant";
import JoinPage from "./pages/auth/join";
import LoginPage from "./pages/auth/login";
import PinLoginPage from "./pages/auth/pin";
import RegisterPage from "./pages/auth/register";
import CatalogPage from "./pages/catalog";
import CategoryFormPage from "./pages/catalog/category-form";
import ModifierFormPage from "./pages/catalog/modifier-form";
import ProductFormPage from "./pages/catalog/product-form";
import CookingRecipeListPage from "./pages/cooking-recipe";
import CookingRecipeFormPage from "./pages/cooking-recipe/form";
import CookingRecipeTimerPage from "./pages/cooking-recipe/timer";
import CookingRecipeUsagePage from "./pages/cooking-recipe/usage";
import DiningEditorPage from "./pages/dining/index";
import ExperimentPage from "./pages/experiment";
import HomePage from "./pages/home";
import InventoryPage from "./pages/inventory";
import GoodsReceiptPage from "./pages/inventory/goods-receipt";
import HistoryPage from "./pages/inventory/history";
import IngredientFormPage from "./pages/inventory/ingredient-form";
import StocktakePage from "./pages/inventory/stocktake-form";
import LaporanPage from "./pages/laporan";
import OnboardingPage from "./pages/onboarding";
import SettingPage from "./pages/setting";
import AddMemberPage from "./pages/setting/add-member";
import { SectionAbout } from "./pages/setting/components/section-about";
import { SectionBranches } from "./pages/setting/components/section-branches";
import { SectionBusiness } from "./pages/setting/components/section-business";
import { SectionDevices } from "./pages/setting/components/section-devices";
import { SectionDompet } from "./pages/setting/components/section-dompet";
import { SectionGeneral } from "./pages/setting/components/section-general";
import { SectionPaymentMethods } from "./pages/setting/components/section-payment-methods";
import { SectionPaymentMonitor } from "./pages/setting/components/section-payment-monitor";
import { SectionReceipt } from "./pages/setting/components/section-receipt";
import { SectionTax } from "./pages/setting/components/section-tax";
import { SectionTeams } from "./pages/setting/components/section-teams";
import MemberDetailPage from "./pages/setting/member-detail";
import Transactions from "./pages/transactions";
import CashRegisterPage from "./pages/transactions/cash-register";
import HoldTabPage from "./pages/transactions/cash-register/hold-tab/index";
import HoldTablePickPage from "./pages/transactions/cash-register/hold-tab/pick";
import ShiftClosePage from "./pages/transactions/cash-register/shift-close";
import ShiftOpenPage from "./pages/transactions/cash-register/shift-open";
import DompetPage from "./pages/transactions/dompet";
import WalletRiwayatPage from "./pages/transactions/dompet/riwayat";
import DiningBoardPage from "./pages/transactions/meja/index";
import PaymentPage from "./pages/transactions/payment";
import QrisPayScreen from "./pages/transactions/payment/qris";
import Receipt from "./pages/transactions/receipt";

const storageManager = createLocalStorageManager("sakti-theme");

const THEME_COLORS = {
  light: "#f9f8f2",
  dark: "#1a1a1a",
} as const;

function NativeThemeSync() {
  const { colorMode } = useColorMode();

  createEffect(() => {
    const isDark = colorMode() === "dark";
    const color = isDark ? THEME_COLORS.dark : THEME_COLORS.light;
    invoke("sync_status_bar_color", { color, isDark }).catch(() => {});
  });

  return null;
}

export default function AppRoutes() {
  return (
    <Router
      root={(props) => (
        <>
          <ColorModeScript storageType={storageManager.type} />
          <ColorModeProvider storageManager={storageManager}>
            <AuthProvider>
              <AssetKeeperLayer />
              <AppShell {...props} />
              <Toaster />
              <NativeThemeSync />
            </AuthProvider>
          </ColorModeProvider>
        </>
      )}
    >
      <Route component={HomePage} path="/" />
      <Route component={LaporanPage} path="/laporan" />
      <Route component={CookingRecipeFormPage} path="/cooking-recipe/form" />
      <Route component={CookingRecipeTimerPage} path="/cooking-recipe/timer" />
      <Route component={CookingRecipeUsagePage} path="/cooking-recipe/:id" />
      <Route component={CookingRecipeListPage} path="/cooking-recipe" />
      <Route component={ExperimentPage} path="/experiment" />
      <Route component={Transactions} path="/transactions" />
      <Route component={SettingPage} path="/setting">
        <Route
          component={() => (
            <>
              <SectionBusiness />
              <SectionBranches />
            </>
          )}
          path="/"
        />
        <Route
          component={() => (
            <>
              <SectionBusiness />
              <SectionBranches />
            </>
          )}
          path="/business"
        />
        <Route component={SectionGeneral} path="/general" />
        <Route component={SectionDompet} path="/dompet" />
        <Route component={SectionTax} path="/tax" />
        <Route component={SectionPaymentMethods} path="/payment-methods" />
        <Route component={SectionPaymentMonitor} path="/payment-monitor" />
        <Route component={SectionReceipt} path="/receipt" />
        <Route component={SectionTeams} path="/teams" />
        <Route component={SectionDevices} path="/devices" />
        <Route component={SectionAbout} path="/about" />
      </Route>
      <Route component={CatalogPage} path="/catalog" />
      <Route component={AddMemberPage} path="/setting/teams/new" />
      <Route component={MemberDetailPage} path="/setting/teams/:id" />
      <Route component={CategoryFormPage} path="/catalog/category/new" />
      <Route component={CategoryFormPage} path="/catalog/category/:id" />
      <Route component={DiningEditorPage} path="/tables" />
      <Route
        component={HoldTablePickPage}
        path="/transactions/cash-register/hold/pick"
      />
      <Route component={HoldTabPage} path="/transactions/cash-register/hold" />
      <Route component={DiningBoardPage} path="/transactions/meja" />
      <Route component={ModifierFormPage} path="/catalog/modifier/new" />
      <Route component={ModifierFormPage} path="/catalog/modifier/:id" />
      <Route component={ProductFormPage} path="/catalog/product/new" />
      <Route component={ProductFormPage} path="/catalog/product/:id" />
      <Route component={InventoryPage} path="/inventory" />
      <Route component={HistoryPage} path="/inventory/history" />
      <Route component={IngredientFormPage} path="/inventory/ingredient/new" />
      <Route component={IngredientFormPage} path="/inventory/ingredient/:id" />
      <Route component={StocktakePage} path="/inventory/stocktake/new" />
      <Route component={GoodsReceiptPage} path="/inventory/goods-receipt/new" />
      <Route component={AssistantPage} path="/assistant" />
      <Route component={CashRegisterPage} path="/transactions/cash-register" />
      <Route component={DompetPage} path="/transactions/dompet" />
      <Route
        component={WalletRiwayatPage}
        path="/transactions/dompet/riwayat"
      />
      <Route
        component={ShiftOpenPage}
        path="/transactions/cash-register/shift-open"
      />
      <Route
        component={ShiftClosePage}
        path="/transactions/cash-register/shift-close"
      />
      <Route component={PaymentPage} path="/transactions/payment" />
      <Route component={QrisPayScreen} path="/transactions/payment/qris" />
      <Route component={Receipt} path="/transactions/receipt" />
      <Route component={LoginPage} path="/auth/login" />
      <Route component={JoinPage} path="/auth/join" />
      <Route component={RegisterPage} path="/auth/register" />
      <Route component={PinLoginPage} path="/auth/pin" />
      <Route component={OnboardingPage} path="/onboarding" />
    </Router>
  );
}
