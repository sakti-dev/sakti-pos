# Batch Cook Timer Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Standalone batch cooking timer ("Timer Batch") — set a target in
minutes, add batches as they go into the oil, each batch counts down
independently and alarms at its target even when the app is closed.

**Architecture:** New app-local Tauri plugin `cook-timer` (Rust + Kotlin,
mirroring `qris`): Kotlin schedules `AlarmManager.setExactAndAllowWhileIdle`
per batch and renders two notification types (silent chronometer countdown +
heads-up alarm). Batch state lives in the local SQLite DB with timestamp math
(never tick accumulation), so restarts re-derive everything and reschedule
alarms on app open. JS renders a single-target timer page under cooking-recipe.

**Tech Stack:** Tauri v2 mobile plugin (Rust + Kotlin), Android
AlarmManager/NotificationChannel, local drizzle SQLite (`src/db`), SolidJS page.

**Design doc:** `docs/plans/2026-11-24-batch-cook-timer-design.md`

**Gotchas learned in this repo (do not skip):**
- App-local plugins need an inlined ACL manifest in `src-tauri/build.rs`
  (`Attributes.plugin(...)` — see commit 87df692) or every
  `plugin:cook-timer|*` command is denied in release.
- Plugin Kotlin files are committed inside `src-tauri/gen/android` next to
  the other hand-written plugins (qris, printer, auth).
- Logging: use `~/lib/utils/logger` with a `[COOK_TIMER:...]` prefix family;
  update `openspec/APP-LOGGING-DOCS.md` + `LOG_FILTER` in
  `logs/capture-adb-logcat.sh` when adding prefixes (repo rule).

---

### Task 1: Kotlin plugin — CookTimerPlugin.kt

**Files:**
- Create: `apps/pos-app/src-tauri/gen/android/app/src/main/java/com/sakti_dev/umkmsmart/cooktimer/CookTimerPlugin.kt`
- Modify: `apps/pos-app/src-tauri/gen/android/app/src/main/AndroidManifest.xml`
- Reference (copy structure from): `.../qris/QrisBridgePlugin.kt`, `.../printer/ThermalPrinterPlugin.kt`

**Step 1: Write the Kotlin plugin**

Two notification channels created lazily:
- `cook_timer_alarm` — `IMPORTANCE_HIGH`, alarm sound, vibration
- `cook_timer_countdown` — `IMPORTANCE_LOW`, silent, ongoing

Commands (mirror `@Command` style from `app/tauri/plugin/Plugin.kt` base):
- `schedule(invoke)` — args `{batchId, fireAtMillis, dishName, batchLabel,
  enteredAtMillis, targetMinutes}`; `AlarmManager.setExactAndAllowWhileIdle`
  with a `PendingIntent.getBroadcast` (action
  `com.sakti_dev.umkmsmart.cooktimer.ALARM_FIRED`, extra `batchId`).
- `cancel(invoke)` — cancel the PendingIntent for `batchId`.
- `showCountdown(invoke)` — args `{nearestBatchId, fireAtMillis, dishName,
  chips}`; builds the ongoing chronometer notification:
  `setUsesChronometer(true)` + `setChronometerCountDown(true)` +
  `setWhen(fireAtMillis)`, `setContentIntent` opening MainActivity,
  `setOngoing(true)`.
- `clearCountdown(invoke)`.

`AlarmReceiver` (BroadcastReceiver, registered in manifest):
- on `ALARM_FIRED`: read `batchId` extra; fire the  heads-up notification on
  the alarm channel — title `"⏰ Waktunya angkat {batchLabel}!"`, text
  `"Sudah {targetMinutes} menit dimasak (masuk {HH:mm})"`, actions:
  `"✓ Sudah diangkat"` broadcast (`ACTION_LIFT`, extra `batchId`) and
  `"Buka timer"` (MainActivity intent). Update the countdown notification to
  the next-nearest batch (query via the JS→plugin `showCountdown` call from
  the app when it opens; while the app is dead, leave the fired card).
- on `ACTION_LIFT`: post the lift through the plugin bridge (invoke JS event
  `cook-timer://lifted` with `batchId`) so the store updates; cancel that
  notification.

**Step 2: Manifest**

Add inside `<application>`:
```xml
<receiver android:name=".cooktimer.AlarmReceiver" android:exported="false" />
```
And before `<application>`:
```xml
<uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
<uses-permission android:name="android.permission.VIBRATE" />
```

**Step 3: Build check**

Run: `cd apps/pos-app && nix develop -c cargo check --manifest-path src-tauri/Cargo.toml`
Expected: compiles (Kotlin compiles at gradle stage; Task 3 verifies).

### Task 2: Rust plugin + ACL wiring

**Files:**
- Create: `apps/pos-app/src-tauri/src/cook_timer/mod.rs`
- Modify: `apps/pos-app/src-tauri/src/lib.rs` (module + plugin + invoke_handler)
- Modify: `apps/pos-app/src-tauri/build.rs` (inlined ACL — REQUIRED)
- Modify: `apps/pos-app/src-tauri/capabilities/default.json`

**Step 1: Rust plugin**

Mirror `src/qris/mod.rs::init`:
```rust
pub fn init<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::new("cook-timer")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            { api.register_android_plugin(PLUGIN_IDENTIFIER, "CookTimerPlugin")?; }
            #[cfg(not(target_os = "android"))]
            { let _ = app; }
            Ok(())
        })
        .build()
}
```
`PLUGIN_IDENTIFIER = "com.sakti_dev.umkmsmart.cooktimer"`. Desktop builds
no-op gracefully (log + return error "Hanya tersedia di Android").

**Step 2: lib.rs** — `mod cook_timer;`, `.plugin(cook_timer::init())` next to
`.plugin(qris::init())`. The JS side calls the Kotlin commands via
`addPluginListener`/mobile-bridge, so no Rust commands in invoke_handler
unless the desktop shim needs them.

**Step 3: build.rs inlined ACL (CRITICAL)**

Extend the existing `Attributes::new().plugin(...)` chain in build.rs:
```rust
.plugin(
    "cook-timer",
    tauri_build::InlinedPlugin::new()
        .commands(&["schedule", "cancel", "showCountdown", "clearCountdown"])
        .default_permission(tauri_build::DefaultPermissionRule::AllowAllCommands),
)
```

**Step 4: capabilities/default.json**

Add `"cook-timer:default"` to the permissions array.

**Step 5: Verify ACL resolves**

Run: `python3 -c "import json; m=json.load(open('src-tauri/gen/schemas/acl-manifests.json')); print('cook-timer' in m)"`
Expected: `True` (after a cargo check triggers tauri-build).

### Task 3: Local table + migration

**Files:**
- Modify: `apps/pos-app/src/db/index.ts` (add `cookTimerBatches` to `TABLE`)
- Create: new migration SQL in `src-tauri/migrations/` (next number)

**Step 1: Schema**

Follow the existing drizzle local-table pattern:
```ts
export const cookTimerBatches = sqliteTable("cook_timer_batches", {
  id: text("id").primaryKey(),
  dishName: text("dish_name").notNull(),
  targetMinutes: integer("target_minutes").notNull(),
  label: text("label").notNull(), // "Batch 1"
  enteredAt: integer("entered_at").notNull(), // epoch millis
  status: text("status").notNull().default("active"), // active | lifted
  liftedAt: integer("lifted_at"),
});
```

**Step 2: Migration SQL** (`CREATE TABLE IF NOT EXISTS cook_timer_batches (...)`)
— run the repo's local migration generation flow (drizzle-kit for pos-app) and
commit the generated SQL + meta snapshot.

**Step 3: Verify locally**

Run: `cd apps/pos-app && bun run test -- src/db` (existing suites must stay
green) and boot the dev app once to confirm `run_migrations` applies it.

### Task 4: DB module `src/db/cook-timer.ts`

**Files:**
- Create: `apps/pos-app/src/db/cook-timer.ts`
- Test: `apps/pos-app/src/db/__test__/cook-timer.test.ts`

**Step 1: Write failing tests**

- `startSession(dishName, targetMinutes)` inserts Batch 1 (`label = "Batch 1"`,
  `enteredAt = now`, status active) and returns it.
- `addBatch()` inserts the next label by counting existing batches of the
  active session.
- `liftBatch(id)` marks `status = "lifted"`, `liftedAt = now` — the row STAYS
  so the cook can see how many batches they cooked when ending the session.
- `endSession()` — the "Sesi selesai" button is **always visible and
  clickable during a running session** (even with zero lifted batches — the
  cook may abandon a mistake batch). It shows a compact summary dialog
  ("Selesai memasak {dish} — {n} batch total?") then **deletes every row of
  the session** and the page returns to the setup form.
- `sweepStale()` runs on page mount: an active session whose batches all
  missed target by more than 24h is deleted entirely (abandoned sessions
  never linger).
- `drainLiftMarkers()` drains Kotlin's SharedPreferences markers
  (`cook_timer.lifted.<batchId>`, written by the notification action while
  the app was dead): apply the lift if the row exists, then remove the
  marker. Plugin command `cook_timer_drain_lifts()` returns and clears them.
- `activeSession()` returns the session with active batches ordered by
  `enteredAt`; `remainingMs(batch) = enteredAt + targetMinutes*60000 - Date.now()`.
- `endSessionIfEmpty()` clears state when no active batches remain.

**Step 2: Implement** (drizzle queries mirroring `src/db/wallets.ts` style:
logger `[COOK_TIMER:DB]`, uuidv7 ids).

**Step 3: Green + commit.**

### Task 5: Page `pages/cooking-recipe/timer`

**Files:**
- Create: `apps/pos-app/src/pages/cooking-recipe/timer/index.tsx`
- Create: `apps/pos-app/src/lib/cooking/parse-target.ts`
- Test: `apps/pos-app/src/pages/cooking-recipe/timer/__test__/timer.test.tsx`
- Test: `apps/pos-app/src/lib/cooking/__test__/parse-target.test.ts`

**Step 1: Failing parse-target tests** (pure function, TDD first):
- `parseTargetMinutes("9") === 9` (bare number = minutes)
- `parseTargetMinutes("50s") === 50/60` — return type is MILLISECONDS:
  `parseTargetMs("50s") === 50_000`, `parseTargetMs("9") === 540_000`,
  `parseTargetMs("9m") === 540_000`, `parseTargetMs("1h") === 3_600_000`,
  `parseTargetMs("1h30m") === 5_400_000`
- invalid: `parseTargetMs("abc")`, `parseTargetMs("9x")`, `parseTargetMs("")`,
  `"0"`, negative → `null`
- whitespace-tolerant: `" 9m "` ok
- regex: repeated `(\d+)\s*([smh])` groups; a bare `\d+` group (no suffix)
  defaults to minutes; anything unmatched → null

**Step 2: Implement `parseTargetMs`** in `src/lib/cooking/parse-target.ts`
(neighbors: existing cooking lib modules).

**Step 2b: Setup form = valibot + formisch (first use in this repo)**

The setup form MUST use `@formisch/solid` + `valibot` (already in root
deps, unused until now) so typing mistakes are visible live:

```ts
const TimerSchema = v.object({
  dishName: v.optional(v.string()),
  target: v.pipe(
    v.string(),
    v.nonEmpty("Isi target dulu — mis. 9, 50s, atau 1h30m"),
    v.transform(parseTargetMs),
    v.notNull("Format ngaco — contoh yang bener: 9, 50s, 1h30m"),
    v.check((ms) => ms !== null && ms > 0, "Format ngaco — contoh yang bener: 9, 50s, 1h30m"),
  ),
});
```

Formisch renders the field error under the input as the user types —
`1g` shows the red inline message immediately, `Mulai` stays disabled.
Follow the formisch docs' Solid `Form`/`Field` components.

**Step 3: Failing page tests** (mirror `assistant/__test__` patterns):
- setup form renders; submit with empty minutes disabled ("Mulai" disabled
  until valid) — INPUT-ONLY during setup, no timer preview until started.
- started: renders "Tambah batch" button; clicking appends Batch N with live
  countdown (`vi.useFakeTimers()`).
- batch at target: shows "⏰ Waktunya angkat" card; clicking it lifts the
  batch and removes the card.
- last batch lifted → session ends, back to setup.

**Step 2: Implement**

- 1s `setInterval` tick for UI countdowns only (`remainingMs` stays the
  source of truth).
- `startTurn`-equivalents: on mount, `activeSession()` → if found, restore
  timer; call `cook_timer.showCountdown` for the nearest batch; schedule any
  batch missing its alarm (idempotent — Kotlin `schedule` overwrites the same
  PendingIntent per batchId).
- "Tambah batch": `addBatch()` + `cook_timer.schedule(...)` + log
  `[COOK_TIMER:BATCH_ADDED]`.
- At target (tick detects `remainingMs <= 0`): log `[COOK_TIMER:TARGET_HIT]`;
  the heads-up notification comes from the OS alarm, the page just re-renders
  the card state.
- "Sudah diangkat": `liftBatch` + `cook_timer.cancel` + update countdown notif
  to next batch; if none remain → `cook_timer.clearCountdown`, end session,
  log `[COOK_TIMER:SESSION_ENDED]`.
- Listen to the plugin `cook-timer://lifted` event (action button from the
  notification) → `liftBatch` + UI refresh.

**Step 3: Green, lint, commit.**

### Task 6: Menu entry

**Files:**
- Modify: `apps/pos-app/src/pages/cooking-recipe/index.tsx`

**Step 1:** Add a "Timer Batch" entry/card in the cooking-recipe page that
navigates to the timer route (follow the existing nav-card pattern in that
page). Add route registration wherever cooking-recipe routes are declared.

**Step 2:** Add a page test asserting the entry exists and navigates. Green +
commit.

### Task 7: Logging + docs (repo-mandatory)

**Files:**
- Modify: `openspec/APP-LOGGING-DOCS.md` — new prefix family
  `[JS] [COOK_TIMER:*]` (BATCH_ADDED, TARGET_HIT, LIFTED, SESSION_ENDED,
  DB errors) + `[RUST]` plugin logs if any.
- Modify: `logs/capture-adb-logcat.sh` — add `COOK_TIMER` to `LOG_FILTER`.

**Step 1:** Update both files so the next `bun app:log` capture is useful.

### Task 8: On-device verification

**Step 1:** Build arm64 prod APK:
`cd apps/pos-app && API_URL=https://umkm-smart.hieka.id VITE_AI_URL=https://umkm-smart.hieka.id/ai nix develop -c bash scripts/build-apk`
then `adb install -r sakti-pos-prod.apk`.

**Step 2:** Manual pass:
1. Set target 1 minute → Tambah batch → lock screen, kill app
2. Alarm fires at 1:00 (sound + heads-up) → tap "✓ Sudah diangkat" from the
   notification
3. Reopen app: batch shows lifted; countdown notif gone after all lifted
4. Add 3 batches at staggered intervals — alarms fire staggered
5. Kill + reopen mid-session: batches + countdowns intact, alarms re-armed

**Step 3:** `bun app:log` capture — verify `[COOK_TIMER:*]` prefixes appear.

**Step 4:** Final commit + update `openspec/HANDOFF.md` if anything changed
that the next session needs.
