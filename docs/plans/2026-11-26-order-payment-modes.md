# Two Payment Modes (Bayar Sekarang / Tahan Pesanan) Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Kasir bisa memilih mode per-order — "Bayar Sekarang" (pay-first, perilaku sekarang) atau "Tahan Pesanan" (open tab: dicatat, belum dibayar, bisa diedit, dibayar belakangan) — tanpa merusak pendapatan/laporan/rekonsiliasi.

**Architecture:** Order berstatus baru `draft` (belum bayar) tidak menggerakkan uang dan tidak masuk pendapatan. Deposit wallet dipindah menjadi aksi terpisah yang terjadi saat tab dibayar (`draft → preparing`). Cart session di-refactor: satu tombol **Proses** membuka dialog mode; "Tahan" menyimpan draft (dengan nama customer opsional), draft bisa dilanjutkan (edit isi) lalu dibayar dari device mana pun (sync last-writer-wins).

**Tech Stack:** SolidJS (pos-app), Drizzle + SQLite (device) / Turso (remote), baresync sync-contract, Elysia worker (api).

---

## Fakta Kontrak (hasil tracing, jangan ditebak ulang)

- Sumber schema: `packages/sync-contract/src/api-synced-schema.ts` (remote), `local-synced-schema.ts` (device), `api-schema.ts`. Regenerate: `bun run generate:sync` (root) → `packages/sync-contract/generated/<tanggal>/`.
- Perubahan kontrak yang dibutuhkan (semua di tabel `orders`):
  1. `status` enum `["preparing","completed","cancelled"]` → `["draft","preparing","completed","cancelled"]`
  2. `paymentMethod` drop `.notNull()` (draft belum punya metode) → **sqlite table rebuild** (drop NOT NULL tidak bisa via ALTER)
  3. kolom baru `customerName text` (nullable)
- Migrasi remote Turso: drizzle-kit generate di `apps/api` → `apps/api/migrations/0006_*.sql` → di-apply lewat deploy menu **[2]** (`apps/api/scripts/db-migrate.ts`, tracked di `schema_migrations`).
- Migrasi device: drizzle-kit generate di `apps/pos-app` (`drizzle.config.ts` menunjuk ke `local-synced-schema.ts`, out ke `src-tauri/migrations`) → `0004_*.sql` dibundle ke APK assets.
- Pointer kontrak yang harus di-update ke tanggal baru: `apps/pos-app/src-tauri/src/lib.rs` (contract_json), `apps/api/src/sync/service.ts`, `apps/api/src/startup.ts` (bila ada), `apps/api/src/sync/routes.ts`, `apps/api/src/sync/__test__/registry.test.ts`, tools `apps/ai`. **DELETE folder generated lama.**
- Quirk: baresync memecah SQL pada `--> statement-breakpoint` TUNGGAL; drizzle menulis `statement-breakpoint` jamak → `sed -i 's/statement-breakpoint$/statement-breakpoint/; s/--> statement-breakpoint/--> statement-breakpoint/; s/\bstatement-breakpoint\b/statement-breakpoint/'` (lihat catatan di memory: ganti PLURAL → TUNGGAL pada file SQL hasil generate yang dipakai baresync).
- API payload validator: `apps/api/src/sync/service.ts` orders `buildRow` — `paymentMethod: requiredString(...)` harus menerima null (draft) dan `status` menerima `draft`.
- Jalur tulis device sudah null-ready: `apps/pos-app/src/db/orders.ts` memfilter `productId !== null` sebelum stok/resep, dan `order_items.productId` nullable di kontrak.
- Pendapatan/laporan sudah menghitung `preparing + completed` saja → `draft` otomatis ter exclusion. Verifikasi tetap dilakukan (Task 8).
- Urutan deploy WAJIB: menu **[2]** (migrations Turso) → menu **[3]** (api worker) → build APK → install device. Kontrak device EMBEDDED di APK (lib.rs), jadi device yang belum di-update APK tetap aman (validator worker sudah menerima bentuk baru).

## Keputusan Desain (dikunci lewat diskusi user)

1. Satu tombol **Proses** di cart menggantikan "Bayar Sekarang" + "Simpan Pesanan" (yang sekarang fake — cuma toast + clearCart). Sampingnya tetap "Item Bebas".
2. Klik Proses → **dialog 2 mode + penjelasan kecil**:
   - "Bayar Sekarang" — langsung ke pembayaran, uang masuk saat ini.
   - "Tahan Pesanan" — catat dulu, bayar belakangan; field nama customer (opsional, user pribadi pakai nama).
3. Draft **bisa diedit**: dari daftar tab, "Lanjutkan" memuat item ke cart; simpan lagi = update item; "Bayar" langsung dari daftar juga bisa.
4. Draft batal (belum bayar) = tidak ada reversal. Batal setelah bayar = reversal existing tetap.
5. Draft tampil di halaman Transaksi dengan badge "Belum Bayar", tidak masuk pendapatan.
6. Laporan: draft TIDAK masuk pendapatan/laporan apapun (otomatis via filter status, diverifikasi).
7. Stok nasi/resep baru berkurang saat tab DIBAYAR, bukan saat ditahan.
8. Sinkronisasi antar device: last-writer-wins (standar baresync). Tidak ada locking tab.

---

### Task 1: Ubah schema sumber kontrak

**Files:**
- Modify: `packages/sync-contract/src/api-synced-schema.ts:313-343` (orders)
- Modify: `packages/sync-contract/src/local-synced-schema.ts:290-330` (orders)
- Modify: `packages/sync-contract/src/api-schema.ts` (bila orders ikut ada di sini — cek dulu)

**Step 1:** Edit ketiga file — pada definisi `orders`:
```ts
paymentMethod: text("payment_method", {
  enum: ["cash", "qris", "qris_static", "qris_dynamic"],
}), // NOT NULL dihapus
customerName: text("customer_name"), // kolom baru, nullable
status: text("status", {
  enum: ["draft", "preparing", "completed", "cancelled"],
}).notNull(),
```

**Step 2:** Sanity check
Run: `cd packages/sync-contract && bunx tsc --noEmit`
Expected: 0 errors

### Task 2: Regenerate kontrak + migrasi

**Step 1:** `bun run generate:sync` (dari root)
Expected: folder `packages/sync-contract/generated/<tanggal-hari-ini>/` berisi `sync-contract.json`, `sync-contract.manifest.json`, schema ts.

**Step 2:** Migrasi remote — di `apps/api`: `bunx drizzle-kit generate`
Expected: `apps/api/migrations/0006_*.sql` memuat: ADD COLUMN `customer_name`, dan table-rebuild `orders` untuk drop NOT NULL `payment_method`.

**Step 3:** Migrasi device — di `apps/pos-app`: `bunx drizzle-kit generate`
Expected: `src-tauri/migrations/0004_*.sql` isinya setara (rebuild + add column).

**Step 4:** Update SEMUA pointer tanggal ke folder baru, DELETE folder generated lama:
```bash
grep -rln '2026-11-25' apps/api/src apps/pos-app/src-tauri/src apps/ai | grep -v generated
# lalu replace per file ke tanggal baru
rm -rf packages/sync-contract/generated/<tanggal-lama>
```

**Step 5:** Quirk sed (jika drizzle menulis jamak):
```bash
sed -i 's/--> statement-breakpoint --> statement-breakpoint/--> statement-breakpoint/g' <file-sql-yang-dipakai-baresync>
```
(Cek manual: file SQL untuk device harus memakai pemisah TUNGGAL.)

**Step 6:** Commit
```bash
git add -A && git commit -m "chore(contract): orders draft status, nullable paymentMethod, customerName"
```

### Task 3: API validator menerima bentuk baru

**Files:**
- Modify: `apps/api/src/sync/service.ts` — orders `buildRow` + `upsertRow` set-clause

**Step 1:** Tulis test dulu — `apps/api/src/sync/__test__/` (file orders validator; ikuti pola test yang ada):
push payload order dengan `paymentMethod: null`, `customerName: "Budi"`, `status: "draft"` → `handle()` sukses; row tersimpan.
Expected sebelum implementasi: FAIL (`paymentMethod` required).

**Step 2:** Implementasi:
```ts
paymentMethod: optionalEnum(row.paymentMethod, ["cash", "qris", "qris_static", "qris_dynamic"], "orders.paymentMethod"),
customerName: optionalString(row.customerName),
status: enumIn(row.status, ["draft", "preparing", "completed", "cancelled"], "orders.status"),
```
(`enumIn` = helper baru mengikuti pola `requiredString`; upsertRow set-clause tambah `customer_name`.)

**Step 3:** Run: `bunx vitest run src/sync` — Expected: PASS (19+ test lama tetap hijau + test baru).

**Step 4:** Commit: `feat(api): accept draft orders and nullable paymentMethod`

### Task 4: sale-session — pisah "buat order" dari "bayar"

**Files:**
- Modify: `apps/pos-app/src/lib/sales/types.ts` (PaymentDetails: `customerName?` sudah ada — cek; tambah `OrderTotals` tak berubah)
- Modify: `apps/pos-app/src/lib/sales/sale-session.ts`
- Test: `apps/pos-app/src/lib/sales/__test__/sale-session.test.ts`

**Step 1: Failing test**
```ts
it("holdDraft persists a draft and clears the cart", async () => {
  addToCart(product(), "minuman");
  await holdDraft({ customerName: "Budi" });
  expect(committed).toHaveLength(0);          // bukan commit bayar
  expect(drafts[0].status).toBe("draft");     // via fake repo
  expect(getCart()).toHaveLength(0);
});
it("continueDraft loads items back into the cart for editing", async () => { /* ... */ });
it("commit() on a continued draft pays it (deposit path, not new order)", async () => { /* ... */ });
```

**Step 2:** Implementasi di sale-session:
- state baru: `let draftOrderId: string | undefined` + accessor `activeDraftId()`.
- `holdDraft(opts?: { customerName?: string })` → `orderRepository.commitDraft({ orderNumber, lines: [...cart], totals: totals(), customerName, status: "draft" })` → clearCart.
- `continueDraft(orderId)` → baca draft + items dari repo → `setCart(lines)` (map dari order_items → CartLine, `productId: item.productId` bisa null), set `draftOrderId`, simpan `draftCustomerName`.
- `commit()` branch: `if (draftOrderId != null) → orderRepository.payDraft(draftOrderId, { payment, lines, totals })` (items di-diff, deposit + stok di sini) → clear `draftOrderId` → clearCart. Else jalur lama.
- `abandonDraft(orderId)` → `orderRepository.cancelDraft(orderId)`.

**Step 3:** Run `bunx vitest run src/lib/sales` — PASS. Commit.

### Task 5: repository — commitDraft / updateDraftItems / payDraft / cancelDraft

**Files:**
- Modify: `apps/pos-app/src/db/orders.ts`
- Test: `apps/pos-app/src/db/__test__/order-cancel.test.ts` (polanya — tambah file `draft-orders.test.ts`)

**Aturan inti:**
- `commitDraft`: INSERT orders `status:"draft"`, `paymentMethod: null`, `amountPaid: null`, `customerName`, total dari lines; INSERT order_items; **tanpa** deposit, **tanpa** stok/resep. Enqueue semua.
- `updateDraftItems(orderId, lines)`: diff item rows per order — hapus (soft-delete) yang hilang, insert baru, update qty/harga yang berubah; UPDATE orders `totalMinorUnits`; enqueue.
- `payDraft(orderId, { payment, lines, totals })`: dalam satu writeTransaction — update orders (`status:"preparing"`, `paymentMethod`, `amountPaidMinorUnits`, `changeAmountMinorUnits`, `walletId`, total terbaru) + diff items + `applySaleDeposit` (existing) + `decrementStockForSale` untuk line ber-product + enqueue.
- `cancelDraft(orderId)`: UPDATE `status:"cancelled"` + enqueue (tanpa sentuh wallet).
- `getHeldDrafts()`: SELECT orders `status='draft' AND deleted_at IS NULL` + item names.

**Test scenarios:** holdDraft→payDraft menghasilkan 1 deposit; updateDraftItems menambah item → total berubah; cancelDraft tanpa perubahan wallet; payDraft decrement stok sekali.

Run: `bunx vitest run src/db` — PASS. Commit: `feat(pos-app): draft order repository — hold, edit, pay, abandon`

### Task 6: UI — tombol Proses + dialog mode

**Files:**
- Modify: `apps/pos-app/src/pages/transactions/cash-register/components/cart-totals.tsx` — ganti `onPay`+`onProcess`+`onCustom` → `onProcess` + `onCustom` (Item Bebas tetap)
- Create: `apps/pos-app/src/pages/transactions/cash-register/components/process-mode-dialog.tsx` (AdaptiveDialog: 2 kartu mode + penjelasan + TextField nama customer saat mode Tahan)
- Modify: `apps/pos-app/src/pages/transactions/cash-register/index.tsx` — wiring

**Perilaku:**
- Proses → dialog. "Bayar Sekarang" → `close(); navigate("/transactions/payment")` (payment page memanggil `sale.commit()` yang sudah branch). "Tahan Pesanan" → `sale.holdDraft({ customerName: name() })` → toast "Pesanan <nama> ditahan" → tetap di kasir.
- Mobile drawer: CartTotals sama (satu tombol Proses).

Run: `bunx vitest run src/pages/transactions` + `tsc` — PASS. Commit: `feat(cash-register): Proses dialog — bayar sekarang / tahan pesanan`

### Task 7: Daftar tab ditahan

**Files:**
- Create: `apps/pos-app/src/pages/transactions/cash-register/components/held-orders-dialog.tsx`
- Modify: `apps/pos-app/src/pages/transactions/cash-register/index.tsx` (chip "Ditahan (N)" di header kasir)
- Modify: `apps/pos-app/src/pages/transactions/index.tsx` (badge "Belum Bayar" pada order draft; tetap terlist)

**Perilaku:** tiap row: nama customer / item pertama+dsb / umur (menit-jam) / tombol `Lanjutkan` (`continueDraft` → cart terisi, dialog tutup), `Bayar` (`continueDraft` + navigate payment), `Batal` (`abandonDraft` + confirm).

Run: tests + tsc. Commit: `feat(cash-register): held orders list — continue, pay, abandon`

### Task 8: Laporan & transaksi guard

**Files:**
- Test: `apps/pos-app/src/lib/reports/__test__/laporan.test.ts`

**Step 1:** Test: order `status: "draft"` TIDAK masuk getSalesSummary / grafik; order preparing+completed tetap.
**Step 2:** Run semua test reports — kalau ada query yang belum memfilter draft (karena filternya `IN ('preparing','completed')` sudah aman; yang pakai `!= 'cancelled'` HARUS diubah ke whitelist), perbaiki ke whitelist.
Commit: `test(reports): drafts never count as revenue`

### Task 9: Deploy berurutan + install

**Step 1:** Deploy migrasi Turso: `printf '2\n' | bun run deploy` (dari root)
**Step 2:** Deploy api worker: `printf '3\n' | bun run deploy` — WAJIB setelah [2].
**Step 3:** Verifikasi curl: push payload draft via test script → 200 (bukan validator error).
**Step 4:** Build + install kedua device (`scripts/build-apk --target aarch64 --install` vivo; tablet `adb -s bemnnj4xyhx4qkrc install -r sakti-pos-prod.apk`).
**Step 5:** Update `LOG_FILTER` di `logs/capture-adb-logcat.sh` untuk prefix baru (`SALE:HOLD`, `SALE:DRAFT_PAY` — logger domain POS).

## Verification Guide

- **Manual:** vivo — buat order → Proses → Tahan ("Budi") → cek chip Ditahan bertambah; Lanjutkan → tambah item → Proses → Bayar Sekarang → bayar cash → laporan nambah; tablet — list Ditahan menampilkan tab yang sama (sync), Bayar dari tablet.
- **Log:** PID-scoped `adb logcat --pid=$PID | grep -E '\[POS\]|\[SALE\]'` — tambahkan logger `hold_draft`, `pay_draft`, `abandon_draft` di orders.ts (domain POS).
- **DB:** Turso — `SELECT order_number, status, payment_method, customer_name FROM orders ORDER BY created_at DESC LIMIT 5` → draft terlihat dengan payment_method NULL.
- **Edge:** tab ditinggal semalam → tetap draft, pendapatan kemarin ga berubah; draft dibayar dari device lain; cancel draft → tanpa pergerakan wallet.
