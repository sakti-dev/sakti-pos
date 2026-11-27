# Variant Stock Tracking (modifier_option inventory) Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Stok per rasa/varian: modifier options yang di-track jadi target inventory (`modifier_option`), berkurang saat penjualan, bisa stocktake, dan tampil di inventory.

**Architecture:** Meniru pola generik yang sudah ada — `StockTargetType` ditambah `"modifier_option"`, semua fungsi inventory (`startTracking`, `decrementStockForSale`, `getTrackedItems`) sudah by-target-type. Penjualan mendecrement stok per `line.modifiers[].optionId` (no-op untuk opsi tidak di-track). Produk induk TIDAK ikut di-track (hindari double count). Contract change kecil: enum TEXT sqlite (tanpa migrasi device).

**Tech Stack:** SolidJS pos-app, drizzle sqlite/Turso, baresync contract.

**Deploy order (non-negotiable):** worker deploy → APK. Worker validator sudah `requiredString` (menerima nilai baru tanpa perubahan), tapi regen contract tetap wajib sebelum deploy.

---

### Task 1: Contract enum + regen
- `packages/sync-contract/src/api-synced-schema.ts` + `local-synced-schema.ts`: `inventory_stocks.targetType` enum += `"modifier_option"`.
- `bun run generate:sync` (folder tanggal sama — in-place).
- Verify: generated TS memuat "modifier_option"; api + pos-app `tsc` bersih (pos-app StockTargetType menyusul di Task 2).

### Task 2: pos-app target type + decrement penjualan
- `apps/pos-app/src/db/inventory.ts`: `StockTargetType = "product" | "ingredient" | "modifier_option"`.
- `apps/pos-app/src/db/orders.ts` — di `persistOrder` dan `payDraft`, setelah decrement produk:
  ```ts
  for (const modifier of line.modifiers) {
    await decrementStockForSale(tx, "modifier_option", modifier.optionId, line.qty);
  }
  ```
  (no-op untuk opsi tak di-track — `findBalance` mengembalikan null).
- Test: unit test decrement modifier ter-tracked & no-op untuk tidak tracked (ikuti pola test inventory).

### Task 3: List stok varian + tab inventory
- `apps/pos-app/src/db/inventory.ts`: `getModifierOptionStockList()` — mirror `getProductStockList`: join `modifier_options` + `modifier_groups` (nama grup) + balances `target_type='modifier_option'`; shape `StockListItem` + `groupName`.
- UI: `apps/pos-app/src/pages/inventory/components/variant-tab.tsx` — mirror RetailTab: daftar opsi (grup · nama), Mulai Pantau/Berhenti, BadgeStock. Mount sebagai tab "Varian" di `src/pages/inventory/index.tsx`.
- Stocktake scope `"varian"`: `StocktakeScope` += `"varian"`, `scopeType()` → `"modifier_option"`, tombol stocktake di tab Varian mengarah ke scope itu (backHref tetap `/inventory`).

### Task 4: Tests + deploy + verify
- Full vitest + tsc.
- Deploy worker (menu [3]) — validator `requiredString` sudah lolos, tapi worker harus hidup dengan contract baru.
- Verify manual: mulai pantau satu rasa → jual (dengan rasa itu) → stok berkurang; stocktake varian → hitung.

### Follow-up (sengaja ditunda)
- Modifier rehydrate pada draft kehilangan optionId asli (synthesized) — decrement meleset untuk tab yang ditahan lalu dibayar dari device lain. Catat; perbaikan = simpan optionId di order_item_modifiers (contract change terpisah).
- Laporan penjualan per rasa (data sudah ada).
