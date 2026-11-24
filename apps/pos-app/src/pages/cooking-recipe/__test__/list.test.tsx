import { Route, Router } from "@solidjs/router";
import { fireEvent, render, screen } from "@solidjs/testing-library";
import { QueryClient, QueryClientProvider } from "@tanstack/solid-query";
import { beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listCookingRecipes: vi.fn(),
  deleteCookingRecipe: vi.fn(),
}));

vi.mock("~/lib/cooking/batch-store", () => ({
  listCookingRecipes: mocks.listCookingRecipes,
  deleteCookingRecipe: mocks.deleteCookingRecipe,
}));

import CookingRecipeListPage from "../index";

const renderList = () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(() => (
    <QueryClientProvider client={client}>
      <Router>
        <Route component={() => <CookingRecipeListPage />} path="*" />
      </Router>
    </QueryClientProvider>
  ));
};

beforeEach(() => {
  mocks.listCookingRecipes.mockReset();
  mocks.deleteCookingRecipe.mockReset();
  mocks.listCookingRecipes.mockResolvedValue([]);
});

describe("cooking-recipe list page", () => {
  test("empty state offers creating the first batch", async () => {
    renderList();
    expect(await screen.findByTestId("empty-state")).toBeTruthy();
    expect(screen.getByTestId("create-new")).toBeTruthy();
  });

  test("offers the Timer Batch entry", async () => {
    renderList();
    expect(await screen.findByTestId("open-timer")).toBeTruthy();
  });

  test("lists saved recipes with date and delete", async () => {
    mocks.listCookingRecipes.mockResolvedValue([
      {
        id: "cr-1",
        name: "Ayam goreng pagi",
        updatedAt: "2026-11-01T00:00:00Z",
      },
    ]);
    renderList();

    const row = await screen.findByTestId("saved-cr-1");
    expect(row.textContent).toContain("Ayam goreng pagi");
    expect(row.querySelector("a")).toHaveProperty(
      "href",
      expect.stringContaining("/cooking-recipe/cr-1")
    );

    fireEvent.click(screen.getByTestId("delete-cr-1"));
    await vi.waitFor(() => {
      expect(mocks.deleteCookingRecipe).toHaveBeenCalledWith("cr-1");
    });
  });
});
