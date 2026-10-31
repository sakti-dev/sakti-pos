import { ColorModeProvider, createLocalStorageManager } from "@kobalte/core";
import { Route, Router } from "@solidjs/router";
import { render, screen } from "@solidjs/testing-library";
import { QueryClient, QueryClientProvider } from "@tanstack/solid-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Laporan dashboard shell tests. The query layer (~/lib/reports/laporan)
 * is mocked — these cover the single-page dashboard contract: every
 * Moka-section renders (no tabs), fed by the shared period state.
 */
const mocks = vi.hoisted(() => ({
  getSalesSummary: vi.fn(),
  getDailyOmzet: vi.fn(),
  getHourlyOmzet: vi.fn(),
  getDayOfWeekSales: vi.fn(),
  getCategoryBreakdown: vi.fn(),
  getTopItemsByCategory: vi.fn(),
  getTopItemsTable: vi.fn(),
  getCashExpenses: vi.fn(),
}));

vi.mock("~/lib/reports/laporan", () => mocks);

// Chart.js needs real canvas — stub the components.
vi.mock("@amad3v/solid-chart", () => ({
  Bar: () => <div data-testid="bar-chart" />,
  Doughnut: () => <div data-testid="doughnut-chart" />,
  Line: () => <div data-testid="line-chart" />,
  registerCoreExtra: () => {},
  registerBar: () => {},
  registerDoughnut: () => {},
  registerLine: () => {},
  registerComponent: () => {},
}));
vi.mock("chartjs-plugin-datalabels", () => ({ default: {} }));

// Kobalte's ColorModeProvider listens to prefers-color-scheme; jsdom has none.
vi.stubGlobal("matchMedia", (query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
  addListener: vi.fn(),
  removeListener: vi.fn(),
  dispatchEvent: vi.fn(),
}));

import LaporanPage from "../index";

const renderPage = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(() => (
    <ColorModeProvider
      storageManager={createLocalStorageManager("sakti-theme")}
    >
      <QueryClientProvider client={client}>
        <Router>
          <Route component={() => <LaporanPage />} path="*" />
        </Router>
      </QueryClientProvider>
    </ColorModeProvider>
  ));
};

describe("laporan dashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getSalesSummary.mockResolvedValue({
      grossMinorUnits: 80_000,
      discountsMinorUnits: 5000,
      netMinorUnits: 75_000,
      transactions: 2,
      avgNetMinorUnits: 37_500,
      byMethod: { cash: 50_000, qris: 25_000 },
    });
    mocks.getDailyOmzet.mockResolvedValue([
      { label: "2026-10-30", omzetMinorUnits: 75_000 },
    ]);
    mocks.getHourlyOmzet.mockResolvedValue(
      Array.from({ length: 24 }, (_, hour) => ({
        hour,
        omzetMinorUnits: hour === 11 ? 75_000 : 0,
      }))
    );
    mocks.getDayOfWeekSales.mockResolvedValue(
      Array.from({ length: 7 }, (_, dow) => ({
        dow,
        omzetMinorUnits: dow === 4 ? 75_000 : 0,
      }))
    );
    mocks.getCategoryBreakdown.mockResolvedValue([
      { name: "Coffee", quantity: 3, salesMinorUnits: 75_000 },
    ]);
    mocks.getTopItemsByCategory.mockResolvedValue([
      {
        categoryName: "Coffee",
        items: [
          { productName: "Kopi Susu", quantity: 3, salesMinorUnits: 75_000 },
        ],
      },
    ]);
    mocks.getCashExpenses.mockResolvedValue({
      totalMinorUnits: 1_500_000,
      byCategory: { supplier: 1_200_000, operasional: 300_000 },
    });
    mocks.getTopItemsTable.mockResolvedValue([
      {
        productName: "Kopi Susu",
        quantity: 3,
        grossMinorUnits: 75_000,
        netMinorUnits: 75_000,
        discountsMinorUnits: 0,
      },
    ]);
  });

  it("renders every dashboard section on ONE page (no tabs)", async () => {
    renderPage();

    await vi.waitFor(() => {
      // "Penjualan Kotor" appears in a card AND the table header.
      expect(screen.getAllByText("Penjualan Kotor").length).toBeGreaterThan(0);
      // Charts + tables, all present simultaneously.
      expect(screen.getByText("Penjualan kotor per hari")).toBeTruthy();
      expect(screen.getByText("Penjualan kotor per jam")).toBeTruthy();
      expect(
        screen.getByText("Penjualan kotor per hari dalam seminggu")
      ).toBeTruthy();
      expect(screen.getByText("Metode pembayaran")).toBeTruthy();
      expect(screen.getByText("Kategori by volume")).toBeTruthy();
      expect(screen.getByText("Kategori by sales")).toBeTruthy();
      expect(screen.getByText("Produk terlaris per kategori")).toBeTruthy();
      expect(screen.getByText("Ringkasan produk terlaris")).toBeTruthy();
    });
    // No tab UI anywhere.
    expect(screen.queryByText("Penjualan")).toBeNull();
    expect(screen.queryByText("Kas")).toBeNull();
  });

  it("cards show gross/net/expenses/profit in rupiah", async () => {
    renderPage();

    await vi.waitFor(() => {
      // Fixtures (minor units): gross 80.000 → Rp 800, net 75.000 → Rp 750,
      // pengeluaran 1.500.000 → Rp 15.000, laba kas = 750 − 15.000 = −14.250.
      expect(screen.getByText("Rp 800")).toBeTruthy(); // gross 80.000
      expect(screen.getAllByText("Rp 750").length).toBeGreaterThan(0); // net (+ tabel)
      expect(screen.getByText("Rp 15.000")).toBeTruthy(); // pengeluaran
      expect(screen.getByText("-Rp 14.250")).toBeTruthy(); // laba kas
      expect(screen.getByText("Supplier: Rp 12.000")).toBeTruthy(); // top kategori
    });
  });

  it("all seven queries fire for the period", async () => {
    renderPage();

    await vi.waitFor(() => {
      expect(mocks.getSalesSummary).toHaveBeenCalledTimes(1);
      expect(mocks.getDailyOmzet).toHaveBeenCalledTimes(1);
      expect(mocks.getHourlyOmzet).toHaveBeenCalledTimes(1);
      expect(mocks.getDayOfWeekSales).toHaveBeenCalledTimes(1);
      expect(mocks.getCategoryBreakdown).toHaveBeenCalledTimes(1);
      expect(mocks.getTopItemsByCategory).toHaveBeenCalledTimes(1);
      expect(mocks.getTopItemsTable).toHaveBeenCalledTimes(1);
      expect(mocks.getCashExpenses).toHaveBeenCalledTimes(1);
    });
  });
});
