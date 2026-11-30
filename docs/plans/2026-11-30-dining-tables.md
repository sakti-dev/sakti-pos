# Dining Tables — Layout Meja

Tanggal: 2026-11-30
Status: eksekusi — Fase 1–7 selesai (commit per fase); go-live (migrasi Turso + worker + build APK) menunggu keputusan
Mockup: `docs/plans/mockups/dining-tables.html` (4 layar, approved arah)

## Keputusan desain (dari diskusi)

1. **Visual floor plan** — kanvas dengan meja bulat/kotak, dibagi zona (Indoor/Teras/dll), bisa drag posisi.
2. **Editor layout di Pengaturan** — bukan CRUD sederhana: drag meja, resize/drag zona, CRUD zona. Semua perubahan staged di memori, Simpan = commit sekali (sync), Batal = buang.
3. **Hold terhubung meja, TANPA mode selector** — form Tahan Pesanan jadi subpage (refactor dari `ProcessModeDialog` step-2 form). Field semua opsional & tampil bareng: row picker meja ("M2 · Indoor · 4 kursi" + "Pilih meja →") + nama customer + catatan. Kosong semua tetap valid (aturan lama: hold = biar gak lupa, bukan form wajib).
4. **Pilih meja = papan read-only** — row picker membuka `FloorPlanBoard` mode `select`: komponen sama dengan papan operasional, tanpa tombol aksi, tap meja = balik bawa pilihan. Satu komponen, dua mode (`mode: 'board' | 'select'`).
5. **Multi-tab per meja** — satu meja BOLEH punya beberapa draft hidup (duduk bareng, bayar sendiri-sendiri). Papan nampilin jumlah tab + total gabungan; meja ber-tab tetap bisa dipilih saat hold. (Ganti aturan lama "meja terisi gak bisa dobel-isi".)
6. **Papan operasional di halaman Transaksi** — tombol "Lihat Meja" (bukan tab pill kategori kasir, bukan header kasir). Held tab "rumah"-nya di Transaksi, jadi papan sekantong di sana. Info meja juga muncul di list transaksi (collapsed card + searchable), menyatu dengan nama customer.
7. **Gabung meja (merge) = TIDAK dibuat.** Arah ke depan: **split bill** (duduk bareng bayar sendiri-sendiri sesuai pesanan masing-masing) — multi-tab per meja di atas adalah fondasinya.
8. **"Ditagih" = flag `bill_requested_at` di orders** — BUKAN enum baru.

## Fakta schema (diverifikasi, bukan asumsi)

- `orders.status` enum: `["draft", "preparing", "completed", "cancelled"]` — `packages/sync-contract/src/local-synced-schema.ts:340`. **Tidak diubah.**
- Belum ada tabel meja/zona — mulai dari nol.
- Held tab = `orders.status === 'draft'`; draft → pay via `payDraft` (sale-session). Status papan **turunan**: kosong = tidak ada draft hidup dengan `table_id` itu; terisi = ada; ditagih = flag.
- Hold sekarang: `ProcessModeDialog` (AdaptiveDialog, step `holding()`) → `holdDraft({customerName, note})` → navigate `/transactions` replace.
- Placeholder nama sekarang sudah informal nyebut meja: "Misal: Budi — meja 3".

## Schema (fase sync — deploy-order ketat)

```
dining_zones:   id, merchant_id, name, sort_order, x, y, width, height (persen), ...localSyncColumns
dining_tables:  id, merchant_id, zone_id (soft-ref, nullable → "Tanpa zona"), label,
                shape enum ["circle","rect"], seats, x, y (persen), ...localSyncColumns
orders:         + table_id TEXT NULL (soft-ref, TANPA hard FK — pola walletId),
                + bill_requested_at TEXT NULL
```

- Zona/meja tidak per-scope; per merchant. Posisi disimpan **persen** biar aman lintas ukuran layar (vivo vs tablet).
- **Jangan hard FK** ke dining_tables — device migration plain ALTERs (rename-dance dilarang; rebuild tabel ber-FK crash-loop, lihat skill).
- Contract: `bun run generate:sync` → folder generated baru → update SEMUA pointer (pos-app lib.rs contract_json, api service.ts/startup/routes.ts/registry.test, apps/ai tools), DELETE folder lama. Device migration: `0010_dining_tables.sql` (ALTERs saja), sinkron ke `src-tauri/gen/android/app/src/main/assets/migrations/` sebelum build.
- API payload validator (`api/src/sync/service.ts`) harus match shape baru — tanpa legacy checks.

## Fase eksekusi (commit per fase, tests green, TDD untuk perubahan perilaku)

### Fase 1 — Schema + kontrak
Handwrite Turso migration + device migration + drizzle schema + `bun run generate:sync` + pointers. Tests: registry/contract tests hijau.

### Fase 2 — db layer (`pos-app/src/db/dining.ts`)
CRUD zona/meja (`listZones`, `listTables`, `saveLayout(zones, tables)` satu write-transaction), `getTableBoardState()` (join draft hidup per meja: count + total + nama-nama). `holdDraft`/`continueDraft`/`updateDraft` bawa `tableId`. TDD: hold dengan tableId persist; multi-tab per meja diizinkan; board state benar (0/1/2 tab, total gabungan).

### Fase 3 — FloorPlanBoard
Komponen render-only + 2 mode: `board` (aksi: tap meja → buka daftar tab di meja itu → lanjutkan/bayar/ditagih/batal; tap kosong → pesan baru langsung masuk keranjang dengan tableId terpilih) dan `select` (tap → onSelect(tableId), tidak ada aksi lain). Zona = area rect ber-label dari persen. Tanpa lib dnd — pointer math custom (pola `lib/ui/drag-sort.ts`).

### Fase 4 — Editor (entry via MenuNav home)
Route `/tables` (page editor). Entry di **MenuNav home**, grup "Layanan penjualan" (`src/pages/home/lib/data.ts`, sejajar Tipe order/Tipe pengantaran/QR menu — BUKAN di Pengaturan).
Kanvas: drag meja, drag/resize zona, panel properti (label, bentuk, kursi, zona, hapus), staged state → Simpan/Batal. Konfirmasi hapus meja yang masih punya tab ("pesanannya gak ikut kehapus").

### Fase 5 — Hold subpage
`ProcessModeDialog` step-2 form pindah ke subpage (rute sendiri, pola subpageshell) — dialog tinggal dua tombol mode. Subpage: row picker meja (kosong = placeholder; terisi pilihan) → navigate ke `FloorPlanBoard mode=select`, balik bawa tableId + label. Nama + catatan opsional. `onHold(customerName, note, tableId)`. Guard back tetap via AdaptiveDialog/back-guard konvensi repo.

### Fase 6 — Papan di Transaksi + list info meja
Tombol "Lihat Meja" di halaman Transaksi → halaman papan (mode board). List transaksi: collapsed card nampilin "M2 · Ibu Sari" (meja + nama), search box match juga label meja. (Tidak masuk mockup ini — konsisten pola draft card sekarang.)

### Fase 7 — Verifikasi
Full suite pos-app + api hijau, tsc 0. Manual: buat zona+meja di editor → hold pilih meja → papan nampilin terisi → bayar → kosong. Multi-tab satu meja → papan "2 tab". Pindah meja = edit draft → hold ulang pilih meja lain. Lalu Tahap go-live menunggu keputusan (deploy worker → migrasi Turso → build pasang device).

## Yang sengaja TIDAK dibuat

- Gabung meja/merge draft — arahnya split bill (multi-tab per meja sudah cover use case duduk bareng bayar sendiri).
- Reservasi.
- Bentuk zona L-shape — rectangle saja.
- Merchant setting toggle "mode meja" — fitur aktif otomatis saat ada ≥1 meja; row picker disembunyikan kalau belum ada meja (tanpa seting baru).
- Reservasi/denda dsb.
