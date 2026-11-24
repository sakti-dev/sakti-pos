# Timer Batch Masak — Design

**Tanggal:** 2026-11-24
**Status:** Approved by product owner (brainstorming session)

## Problem

Saat menggoreng (mis. ayam), batch tidak boleh dimasukkan sekaligus agar
suhu minyak tidak turun. Koki memasukkan batch bertahap (mis. tiap 3
menit) dan tiap batch punya target masak sendiri (mis. 9 menit) sejak
masuk minyak. Menghitung manual siapa yang harus diangkat kapan itu
rawan salah.

## Solution

Menu **"Timer Batch"** yang standalone (tidak terikat resep): set satu
target menit per sesi, tambahkan batch sesuai ritme memasak, tiap batch
berhitung mundur mandiri dan membunyikan alarm tepat saat targetnya
tercapai — bahkan saat app ditutup atau layar mati.

## Decisions (dari sesi brainstorming)

| Pertanyaan | Keputusan |
|---|---|
| Terikat apa? | **Standalone** — target menit diset manual, tanpa wiring resep |
| Input target | **Format bebas ber-satuan**: `9` = 9 menit (default), `50s` = detik, `9m` = menit, `1h` = jam, compound `1h30m` valid; invalid = Mulai disabled. **Validasi live pakai valibot + formisch** — typo langsung keliatan (mis. `1g` → pesan error inline di bawah field) |
| Nama masakan | Polos tanpa list/saran riwayat (YAGNI) |
| Alarm saat app mati? | **HARUS bunyi** — AlarmManager exact di sisi Android |
| Saat timer habis? | Bunyi sekali + tandai "waktunya angkat" → tap untuk konfirmasi diangkat |
| Multi-target? | **Tidak** — satu sesi satu target, simpel dulu |
| Cleanup data | **Batch diangkat DIPERTAHANKAN** (dimmed ✓ di bawah daftar) supaya koki bisa lihat berapa batch yang dia masak. **Tombol "Sesi selesai" selalu tampil & bisa ditap selama sesi** (koki bisa batalin batch yang masuk kepleset) → konfirmasi ringkasan (N batch) → hapus semua row sesi + reset UI ke form awal. Sweep startup: sesi aktif lewat target >24 jam dihapus sekaligus. Lift dari notifikasi (app mati) via marker SharedPreferences yang di-drain JS saat app dibuka |
| Notifikasi countdown? | Ya — kronometer countdown live di notif bar (system-rendered, tanpa foreground service) |

## UX Flow

1. Menu "Timer Batch" di area resep masak.
2. Setup: menit target (wajib) + nama masakan (opsional, default
   "Masakan") → "Mulai".
3. Layar timer: tombol besar **"Tambah batch"** + daftar batch aktif.
   Tiap batch: nama otomatis (Batch 1/2/3…), jam masuk, countdown live.
4. Batch mencapai target → kartu berubah "⏰ Waktunya angkat" (danger) +
   notif heads-up alarm + bunyi. Tap "Sudah diangkat" → batch hilang
   dari daftar aktif.
5. Semua batch diangkat → sesi berakhir, notif countdown hilang.

## Arsitektur

### Plugin Android lokal `cook-timer` (pola qris-bridge)

- Rust: `src-tauri/src/cook_timer/mod.rs` — plugin Builder "cook-timer",
  command `cook_timer_schedule(batchId, fireAtMillis, title, body)`,
  `cook_timer_cancel(batchId)`, `cook_timer_show_countdown(...)`,
  `cook_timer_clear_countdown()`.
- Kotlin: `QrisBridgePlugin`-style `CookTimerPlugin` —
  `AlarmManager.setExactAndAllowWhileIdle` per batch + receiver yang
  menampilkan heads-up notification (channel alarm: suara + getar) dan
  kronometer notification (channel silent, sticky).
- Notif alarm punya action "✓ Sudah diangkat" (tap → mark batch done,
  tanpa buka app) dan "Buka timer" (deep ke layar timer).
- Permission: `SCHEDULE_EXACT_ALARM` + `POST_NOTIFICATIONS`
  (Android 13+ runtime).

### Persistence & ketahanan

- Batch disimpan di SQLite lokal (tabel baru, local-only — tidak ikut
  baresync): id, nama, target_millis, entered_at, status.
- Countdown **dihitung dari timestamp** (`entered_at + target - now`),
  bukan akumulasi tick — app di-restart, semua batch langsung tampil
  benar dan alarm di-reschedule saat app dibuka.
- Reboot device: v1 reschedule on app open (BOOT receiver = follow-up).

### Sisi JS

- Halaman `pages/cooking-recipe/timer` (masuk dari resep masak).
- Tick UI via `setInterval` 1s (UI saja; kebenaran alarm tetap di OS).
- Sesi aktif tunggal; "Mulai baru" setelah sesi selesai.

## Edge cases

- Tambah batch saat batch lain sudah "waktunya angkat" — tetap boleh,
  kartu angkat menumpuk rapih.
- Hapus batch sebelum target → cancel alarm terkait.
- Doze/battery optimization → `setExactAndAllowWhileIdle` + alarm
  channel audio default.
- Notif countdown menunjuk **batch terdekat**; chips ringkas untuk
  sisanya (mis. "Batch 1 · done · +3 lainnya").

## Out of scope (v1)

- Multi-target per sesi, BOOT receiver, wiring ke langkah resep,
  histori sesi timer, sinkronisasi antar device.
