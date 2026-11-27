# Variant Absolute Price + Sell-Out Gating Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Varian bisa punya harga absolut sendiri (Moka-style per-variant price), dan varian yang stoknya habis otomatis mati di kasir.

**Architecture:** `modifier_options.price_override_minor_units` (nullable int; null = ikut harga produk). Line price rule: absolute override PERTAMA yang terpilih mengganti base produk + delta grup lain (modif `priceDelta` tetap diisi `override − base` supaya consumer lain yang rekonstruksi base+Σdelta tetap benar). Sell-out: opsi tracked dengan on-hand ≤ 0 di-disable di modifier sheet.

**Tech Stack:** drizzle contract (nullable ADD COLUMN — kategori aman), SolidJS.

**Deploy order:** regen contract → migrasi Turso (0008) + device (0006, plain ALTER) → worker deploy → APK.

---

### Task 1: Contract + migrasi
- `packages/sync-contract/src/{api,local}-synced-schema.ts`: `modifier_options` += `priceOverrideMinorUnits: integer("price_override_minor_units")` nullable.
- `bun run generate:sync` → bump pointer 2026-11-27 (folder sama).
- `apps/api/drizzle/0008_modifier_price_override.sql` + `apps/pos-app/src-tauri/migrations/0006_modifier_price_override.sql`: `ALTER TABLE modifier_options ADD COLUMN price_override_minor_units integer;`
- Worker: `optionalInt` passthrough di buildRow + `excluded.price_override_minor_units` di upsert raw.

### Task 2: Pricing
- `LineModifier` (src/lib/sales/types.ts) += `absolutePrice?: number` (whole Rupiah).
- `addToCart`: base = modifier pertama yang bawa `absolutePrice` (mengganti product.price), delta = Σ priceDelta *selain* modifier itu; tanpa absolute → perilaku lama.
- `modifier-sheet.tsx`: opsi dengan override → tampil harga absolut (bukan "+Rp delta"), kirim `absolutePrice` + `priceDelta = override − product.price`.
- Katalog types + variant-form: field harga absolut (kosong = ikut produk induk).

### Task 3: Sell-out gating
- `modifier-sheet.tsx`: ambil stok tracked per opsi (query inventory_stocks target modifier_option — helper kecil `getTrackedOptionQtyByIds` atau reuse list). Opsi tracked qty ≤ 0 → disabled + badge "Habis". Opsi tidak di-track tetap aktif.

### Task 4: Tests + verify
- Unit: addToCart dengan override (base diganti + delta grup lain tetap), tanpa override (perilaku lama), sheet disable opsi habis.
- Full vitest + tsc → commit → deploy worker → build APK.

### Follow-up (sengaja ditunda)
- Multi-grup dua-duanya absolut (aturan: pertama menang — tinjau nanti).
- Laporan penjualan per varian.
