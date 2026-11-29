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

## Tahap 0: Environment development (WAJIB sebelum Tahap 1)

Keputusan: refactor dijalankan **full lokal** — prod ga tersentuh sampai
tahap akhir. Alasan: skema + data diobrak-abrik aman, device tetap jalan di
APK prod, dan iterasi ga perlu deploy.

Fakta infrastruktur yang sudah diverifikasi:
- `bun api:dev` (`apps/api/scripts/dev`) sudah menjalankan: `turso dev
  --port 8080 --db-file .db/api/local.db` (sqld lokal) → `drizzle-kit push`
  → `wrangler dev` → `drizzle-kit studio`. `.dev.vars` memuat env lokal.
- Yang belum ada: **seed data** — `local.db` kosong, makanya dulu lari ke
  `app:dev:cloud`.
- `turso` CLI terinstall (`~/.nix-profile/bin/turso`, user sudah login);
  `sqlite3` CLI TIDAK ada — pakai `bun:sqlite` (`db.exec` dukung multi
  statement). Dump bisnis ±1.2 MB → clone hitungan detik.

Perubahan pada `apps/api/scripts/dev`:
1. Sebelum sqld start, **auto-clone** dari prod: `turso db shell
   umkm-smart-eekrain .dump` → dump.sql → buat `local.db` baru →
   `bun:sqlite` exec dump. Data = snapshot prod terbaru (termasuk
   `schema_migrations` — migrasi baru 0011+ ke-apply lokal otomatis).
2. Escape hatch: `SKIP_CLONE=1 bun run api:dev` untuk iterasi tanpa refresh.
3. Data lokal **di-overwrite tiap start** — disengaja, agar tidak drift dari
   prod (lokal saja, aman).

App: `bun app:dev` (LAN, menunjuk API lokal) menggantikan
`app:dev:cloud` selama refactor. Device tetap di APK prod; build DEV hanya
untuk uji sync lokal bila perlu.

## Tahap 2b — Koreksi data hasil konversi (1 toko, keputusan manual)

**Konteks**: migrasi Tahap 2 mengubah SEMUA grup live jadi varian per-produk.
Setelah review data (lokal, 14 grup live), pemisahan yang benar:

- **Jadi varian (SKU-like, benar)**: Chocolatos, Telur Nasi Goreng/Mie,
  Good Day, Nutrisari, Energen, Nescafe, TeaJus, Kental Manis, Milo, Hilo,
  Fried Chicken, Extrajoss — rasa/ukuran milik satu produk, harga absolut.
- **Harusnya TETAP modifier (serving-choice)**: **Hot/Cold** (44 produk,
  1 opsi per produk di data lama). Semantik: pilihan penyajian, harga delta
  (+Rp) di atas harga produk, TIDAK dipantau stoknya. Kalau jadi varian:
  produk minuman kehilangan stok parent + harga jadi absolut (salah).

**Keputusan (user, 1 toko)**: koreksi manual terencana —

1. `migrate-variant-split.ts` dapet **exempt list** berbasis nama grup
   (`Hot/Cold`): grup exempt TIDAK dikonversi — tetap hidup sebagai
   template modifier; `price_delta_minor_units` = `price_override ?? 0`;
   link produk tetap; aturan tampilan = wajib pilih satu (default rule).
2. Konversi data BUKAN one-off: `api:dev` re-clone dari prod tiap start →
   dev script jalanin `db-migrate` + `migrate-variant-split` otomatis
   setelah clone, supaya local.db selalu = "prod + split".
3. Verifikasi lokal: 34 varian (78 − 44 Hot/Cold), Hot/Cold masih hidup
   sebagai modifier, produk minuman pegang stok parent.
4. Tahap 8 (prod): jalanin `db-migrate` (0011) + `migrate-variant-split`
   (dgn exempt) ke Turso. (User: koreksi lokal di-skip — eksekusi data
   cukup sekali di go-live; deploy-time checklist wajib diingatkan.)

## Status eksekusi

- ✅ Tahap 0 (env dev lokal auto-clone) — selesai
- ✅ Tahap 1 (kontrak + skema + validator, lokal) — selesai
- ✅ Tahap 2 (migrasi data, lokal: 78 varian/28 produk, stok pindah) — selesai
- ✅ Tahap 2b (exempt Hot/Cold sbg modifier + delta flip di script) — script siap
  (local.db kosong lagi karena re-clone; eksekusi data dikerjakan di Tahap 8)
- ✅ Tahap 3 (form produk: card Varian toggle+inline, Modifier card, Stok kontekstual) — selesai
- ✅ Tahap 4 (form modifier delta pricing + route /catalog/modifier/*) — selesai
- ✅ Tahap 5 (kasir: pill varian wajib + delta sheet + variant_id, decrement
  varian di commit & payDraft) — selesai
- ✅ Tahap 6 (inventory: expand per varian dari product_variants; stocktake
  list includes tracked varian) — selesai
- ✅ Tahap 7 (bersih-bersih: legacy stock list dihapus, test flake
  goBackTo diperbaiki — settle 10 tick) — selesai
- ⬜ Tahap 8 (go-live: deploy worker, migrasi prod, build + pasang) — belum

## Tahapan eksekusi

1. **Kontrak + skema (LOKAL)**: tabel/kolom (atas), generate, pointer
   (lib.rs/service/routes/registry/ai), device 0009, validator — semuanya
   diuji via `api:dev` + `local.db` hasil clone. Belum deploy/migrasi prod.
2. **Migrasi data (LOKAL dulu)**: script konversi diuji di clone lokal +
   verifikasi. Versi prod dijalankan di Tahap 8 setelah worker terdeploy
   (sebelum device di-update).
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
8. **Go-live prod**: deploy worker (kontrak baru) → jalankan migrasi prod
   (Turso 0011 + script data) → build + pasang vivo & tablet (device lama
   tetap aman: kolom baru nullable, validator menerima shape lama) →
   verification guide.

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
