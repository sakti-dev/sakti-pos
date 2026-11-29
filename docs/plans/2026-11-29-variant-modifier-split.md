# Plan: Varian per-Produk + Modifier Terpisah

Tanggal: 2026-11-29
Status: DISetujui (mockup `docs/plans/mockups/variant-modifier-redesign.html` + diskusi)

## Motivasi

Model lama mencampur dua konsep POS mainstream jadi satu ("grup varian" =
`modifier_groups` template yang di-attach ke produk):

- **Variation (SKU)** harusnya milik produk, selalu wajib pilih satu, harga
  absolut per variasi, stok per variasi.
- **Modifier / add-on** adalah template yang di-attach ke banyak produk,
  aturan pemilihannya configurable (wajib/opsional, single/multi), harga
  **delta** (+Rp di atas varian).

Akibat pencampuran: teks kasir aneh ("Tanpa Telur Nasi Goreng"), stok perlu
radio "Per produk / Per varian", dan varian SKU di-share antar produk lewat
template padahal secara bisnis itu milik satu produk.

## Model baru

- **Varian** = `product_variants` (per-produk, inline di form produk):
  - `id`, `product_id` (FK), `name`, `price_minor_units` (NOT NULL — harga
    varian wajib diisi), `sku` (uuid, tanpa UI), `sort_order`, sync columns,
    `deleted_at`.
  - Produk dengan varian ON **tidak memakai** `products.price_minor_units`
    (kolom tetap, diisi 0 saat varian aktif; kasir membaca harga varian).
- **Modifier** = `modifier_groups` + `modifier_options` + link
  `product_modifier_groups` **tetap ada** — makna baru: template add-on.
  - Kolom baru `modifier_options.price_delta_minor_units` (nullable, default
    null = gratis) — harga add-on bersifat aditif.
  - Toggle wajib/opsional + single/multi kembali ada di form modifier
    (`modifier_groups.is_required`, `selection_type` — kolom existing).
- **Stok** kontekstual (tanpa radio):
  - Varian OFF → stok produk tunggal (row `inventory_stocks` target
    `product`).
  - Varian ON → stok per varian (target **`product_variant`** — nilai baru
    untuk `target_type`; `inventory_stocks.target_type` bertipe TEXT, tanpa
    CHECK, tidak perlu ALTER).
  - Modifier tidak di-track.
- `products.stock_managed` (sudah ada hari ini) tetap jadi intent toggle Stok.

## Kasir

- Produk bervarian → pill varian wajib pilih satu (harga menggantikan);
  daftar harga produk tampil sebagai range (`Rp 13.000 – Rp 15.000`).
- Grup modifier tampil di modifier-sheet; grup wajib memblokir lanjut.
- Total = harga varian + Σ delta modifier.
- Baris order: `order_items.variant_id` (kolom baru, nullable) untuk varian;
  `order_item_modifiers` tetap dipakai untuk modifier (dan riwayat lama).

## Form

- **Form produk**:
  - Detail Produk: field Harga hanya muncul saat varian OFF.
  - Card Varian: toggle di header; ON → editor inline (nama + harga per
    baris, SKU otomatis, hapus) + `+ Tambah Varian`; validasi simpan:
    varian ON wajib ≥ 1 varian, varian OFF menghapus varian sisa.
  - Card Modifier (baru): PickerField multi berisi daftar modifier group
    (bukan varian lagi) + baris nempel dengan [Edit]/[Lepas]; Edit =
    round-trip ke form modifier (draft store, kaya pola sekarang).
  - Card Stok: kontekstual (tanpa radio) — lihat Model baru.
- **Form modifier** (`variant-form.tsx` di-repurpose, route
  `/catalog/variant/:id` → `/catalog/modifier/:id`): Nama Grup, Pemilihan
  (Wajib/Opsional + Pilih satu/Bebas banyak), Opsi (nama + delta +Rp).

## Skema & kontrak

1. `product_variants` — tabel baru, kedua schema + sync.config (scope
   `outletId`? produk di-scope merchant — pakai `merchantId`) + generate.
2. `order_items.variant_id` — kolom baru nullable.
3. `modifier_options.price_delta_minor_units` — kolom baru nullable.
4. `inventory_stocks.target_type` — tanpa ALTER; validator menambah nilai
   `product_variant`.
5. Turso `0011_variant_modifier_split.sql` (ALTER order_items,
   modifier_options) + device `0009`.
6. Validator `api/src/sync/service.ts`: products buildRow (sku? tidak — sku
   ada di product_variants), product_variants (baru), order_items
   (+variant_id), modifier_options (+price_delta).

## Migrasi data (server-side, satu script — pola backfill absolute price)

Untuk setiap produk dengan link `product_modifier_groups` hidup:

1. Buat `product_variants` dari union opsi grup ter-attach (semua grup
   existing single+required): `name` = label opsi, `price` =
   `price_override_minor_units` ?? harga produk, `sku` = uuid, `sort_order`
   = urutan opsi.
2. Pindahkan row `inventory_stocks` (`modifier_option` → `product_variant`)
   dengan qty/threshold dibawa.
3. Soft-delete `product_modifier_groups` link lama + `modifier_groups` dan
   `modifier_options` yang terlanjur jadi varian (riwayat
   `order_item_modifiers` tidak disentuh).
4. Semua row yang di-update di-bump `sync_updated_at` (epoch ms) agar
   ke-pull device.

## Tahapan eksekusi

1. **Kontrak + skema**: tabel/kolom (atas), generate, pointer
   (lib.rs/service/routes/registry/ai), Turso 0011, device 0009, validator,
   deploy worker, migrasi.
2. **Migrasi data**: script konversi + verifikasi (Turso read: jumlah
   variant per produk, stok pindah, link lama ter-soft-delete).
3. **Form produk**: card Varian inline + toggle, card Modifier (PickerField),
   card Stok kontekstual, hapus radio Per produk/Per varian.
4. **Form modifier**: repurpose variant-form → modifier-form (delta pricing,
   wajib/opsional + single/multi), route rename.
5. **Kasir**: pill varian (wajib), modifier-sheet baca grup modifier
   (delta), line price = varian + Σ delta, simpan `variant_id`.
6. **Inventory/Menu Jualan**: baris varian baca `product_variants`, stocktake
   varian scope pindah ke target `product_variant`.
7. **Pembersihan**: hapus sisa kode picker varian lama, DIAG probes,
   loggers investigasi.
8. **Build + pasang vivo & tablet**, verification guide.

## Risiko & catatan

- Contract change besar: worker deploy dulu; device lama (APK lama) tetap
  push shape lama — validator harus tetap menerima shape existing untuk
  tabel lama (kolom baru nullable).
- `order_item_modifiers` riwayat lama: id opsi lama tetap valid (row tidak
  di-hard-delete) — struk/rekap lama aman.
- Stok opsi varian yang di-track (nutrisari): pindah row, bukan reset — qty
  terbawa.
- Estimasi: 2–3 sesi kerja; setiap tahap harus hijau (vitest + tsc) sebelum
  lanjut.
