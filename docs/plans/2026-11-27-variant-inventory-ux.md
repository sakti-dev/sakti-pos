# Variant Inventory UX — Product-First Redesign Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Stok varian dikelola DI BAWAH produknya di Menu Jualan (baris expandable), tab Varian dihapus, "Mulai Pantau" varian punya input stok awal (ga ada jalan buntu "Habis" tanpa form), dan form produk adaptif (tanpa varian = field stok lama; bervarian = gate Mulai Pantau per varian).

**Agreed decisions (user, 2026-11-27 malam):**
1. Tab Varian DIHAPUS; varian = baris expandable di bawah produk di Menu Jualan.
2. Produk induk yang variannya di-track TIDAK di-track sendiri (baris induk = pengelompok; ga ada dobel hitung). Produk tanpa varian = perilaku lama utuh.
3. Mulai Pantau varian = gerbang eksplisit: default BELUM DIPANTAU; klik → muncul input Stok awal + Min inline; isi → tracked dengan angka.
4. Varian tracked: edit angka dari baris = stock adjustment kecatat (bukan timpah diam-diam).
5. Form produk adaptif: tanpa varian = field stok + min lama (utuh); bervarian = daftar varian dengan gate Mulai Pantau yang sama; edit stok varian dari form = adjustment.
6. Stock Opname varian (scope `varian`) tetap ada, tombolnya di konteks Menu Jualan.

**Out of scope (gelombang berikutnya):** inline create varian di form produk; laporan per varian.

---

### Task 1: Data seam — varian per produk
- `apps/pos-app/src/db/inventory.ts`: helper `getProductVariantStocks()` — produk yang punya grup varian tracked: `{ productId, productName, groups: [{ groupId, groupName, options: StockListItem[] }] }` (join `product_modifier_groups` → `modifier_groups` → `modifier_options` + balances `modifier_option`). Reuse `balancesByTarget("modifier_option")`.
- Pastikan tetap ada: `getModifierOptionStockList` (register sheet sell-out), `getTrackedOptionQty`.

### Task 2: RetailTab — baris expandable (varian tracked = DISPLAY-ONLY)
- `retail-tab.tsx`: baris produk yang punya grup varian tracked dapat chevron expand:
  - Induk: TANPA angka stok — badge ringkasan `N varian · status` (titik warning kalo ada yang habis/mau habis), label `stok per varian` diganti ringkasan generik.
  - Anakan per grup: varian TRACKED = **display-only**: `Nama · badge qty · min · [✕ berhenti]` — TANPA input edit bebas.
  - Varian belum dipantau = gate `[Mulai Pantau]` → muncul inline `Stok [__] Min [5]` → simpan = tracked dengan angka (Task 3 seam).
  - Grup tidak dipantau (mis. Hot/Cold ×22) = satu baris hint redup `Nama grup — tidak dipantau`; TANPA perubahan tampilan collapsed.
  - Koreksi stok = lewat Stock Opname Varian (disiplin rekoniliasi); adjustment beralasan per varian = out of scope (gelombang berikutnya kalau terbentuk kebutuhan).
- Tombol "Stock Opname Varian" (`/inventory/stocktake/new?scope=varian`) pindah ke konteks retail-tab (header/expanded area); tab Varian + `variant-tab.tsx` DIHAPUS; `inventory/index.tsx` kembali `grid-cols-2` (retail/ingredient), buang `?tab=varian` dari whitelist.
- `stocktake-form/index.tsx`: backHref scope varian → `/inventory?tab=retail`.

### Task 3: Seam start stok varian
- `apps/pos-app/src/db/inventory.ts`: `startTrackingWithOptions(targetId, { onHandQty, lowStockThreshold })` — ensureTracked + set qty awal via adjustment seam yang udah ada (catat movement, jangan nimpuk tanpa jejak).
- Tidak ada seam edit stok bebas untuk varian — koreksi lewat opname (display-only rows).

### Task 4: Form produk adaptif
- `product-form.tsx` (section stok, `?highlight=stok`): query grup varian yang nempel ke produk ini.
  - Tanpa varian: field stok + min lama, UTUH.
  - Bervarian: sembunyikan field stok induk; render per opsi: default `Belum dipantau + [Mulai Pantau]`; klik → muncul `Stok [__] Min [5]`; simpan → `startTrackingWithOptions` untuk yang baru diaktifkan; varian tracked existing → tampil badge stok tersimpan DISPLAY-ONLY (koreksi lewat opname).
- Simpan produk TIDAK menyentuh stok varian yang ga diubah.

### Task 5: Cleanup + tests
- Hapus `variant-tab.tsx` + test-nya; update test retail-tab (expandable rows, gate mulai pantau, adjustment), form adaptif (tanpa varian / bervarian / start-tracking / adjustment).
- Stocktake varian scope tetap jalan (use-stocktake generic, ga disentuh kecuali backHref).
- Full gates: pos-app tsc + 471+ tests.

### Task 6: Deploy + verify
- Tidak ada contract change (schema utuh) → cukup build APK + install; worker ga perlu.
- Verify manual: mulai pantau varian dengan stok awal 12 → badge 12, jual 1 → 11, edit angka → adjustment tercatat, produk induk ga dobel hitung, stock opname varian jalan.
