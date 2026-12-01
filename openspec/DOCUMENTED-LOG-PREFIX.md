# POS Logging Prefixes

Purpose: canonical prefix inventory and logcat filters for current app behavior.
Scope: app log prefixes only, not feature walkthroughs or design rationale.
Related: `README.md`, `../adr/0001-use-tauri-plugin-log-with-structured-prefixes.md`
Last updated: 2026-11-07

Logs are production support evidence for the offline Android POS. Keep this document focused on the prefixes to grep.

Format:

```txt
[ORIGIN] [DOMAIN:ACTION] message key=value
```

Rules:

- `ORIGIN` is `JS` or `RUST`.
- `DOMAIN` is one of `ASSET`, `AUTH`, `COOKING`, `COOK_TIMER`, `DB`, `PHOTO`, `POS`, `PRINTER`, `REPORT`, `SETTINGS`, `SHIFT`, `SYNC`, `TEAM`, `UI`, `WALLET`, `INVENTORY`, `QRIS`, `AI`.
- Put variable data at the end as `snake_case=value`.
- JS actions come from `apps/pos-app/src/lib/logger.ts`; `load_printers:failed` becomes `LOAD_PRINTERS_FAILED`.

Useful grep:

```bash
PID="$(adb shell pidof -s com.sakti_dev.umkmsmart | tr -d '\r')" && adb logcat -v brief --pid="$PID" | grep --line-buffered -iE '\[(JS|RUST|ANDROID)\] \[(PHOTO|ASSET|SYNC|DB|UI|PRINTER|AUTH|POS|SETTINGS|TEAM):|\[baresync\]|IMAGE-PIPELINE|ImagePipelinePlugin|stage_content_uri|pending_asset_preview|enqueue_asset_processing|product_image_link|resolve_cached_image|snapshot_export_requested|snapshot_export_finished|snapshot_export_failed|snapshot_export_done'
```

Crash and native-failure follow-up:

```bash
PID="$(adb shell pidof -s com.sakti_dev.umkmsmart | tr -d '\r')" && adb logcat -v brief --pid="$PID" | grep --line-buffered -iE '\[(JS|RUST|ANDROID)\] \[(PHOTO|ASSET|SYNC|DB|UI|PRINTER|AUTH|POS|SETTINGS|TEAM):|\[baresync\]|IMAGE-PIPELINE|ImagePipelinePlugin|stage_content_uri|AndroidRuntime|libc|fatal|exception|crash|pending_asset_preview|enqueue_asset_processing|product_image_link|resolve_cached_image|snapshot_export_requested|snapshot_export_finished|snapshot_export_failed|snapshot_export_done'
```

## JS Prefixes

| Prefix | Source |
| --- | --- |
| `[JS] [ASSET:ASSET_ATTACHMENT_READY_RECEIVED]` | `lib/product-images/asset-events.ts` |
| `[JS] [ASSET:ASSET_CACHE_READY_RECEIVED]` | `lib/product-images/asset-events.ts` |
| `[JS] [ASSET:ASSET_CACHE_VERSION_INCREMENT]` | `store/asset-cache.ts` |
| `[JS] [ASSET:DOMAIN_CATALOG_VERSION_INCREMENT]` | `store/domain-catalog.ts` |
| `[JS] [ASSET:ENQUEUE_ASSET_PROCESSING_FAILED]` | `lib/assets.ts` |
| `[JS] [ASSET:ENQUEUE_ASSET_PROCESSING_INVOKE]` | `lib/assets.ts` |
| `[JS] [ASSET:ENQUEUE_ASSET_PROCESSING_RESULT]` | `lib/assets.ts` |
| `[JS] [ASSET:LISTENERS_ALREADY_STARTED]` | `lib/product-images/asset-events.ts` |
| `[JS] [ASSET:LISTENERS_STARTED]` | `lib/product-images/asset-events.ts` |
| `[JS] [ASSET:LISTENERS_STARTING]` | `lib/product-images/asset-events.ts` |
| `[JS] [ASSET:PROCESS_PENDING_ASSET_JOBS_FAILED]` | `lib/assets.ts` |
| `[JS] [ASSET:PROCESS_PENDING_ASSET_JOBS_INVOKE]` | `lib/assets.ts` |
| `[JS] [ASSET:PROCESS_PENDING_ASSET_JOBS_RESULT]` | `lib/assets.ts` |
| `[JS] [AUTH:CURRENT_CLOUD_STAFF_FAILED]` | `pages/login/use-cloud-auth-flow.ts` |
| `[JS] [AUTH:CURRENT_CLOUD_STAFF_REQUEST]` | `pages/login/use-cloud-auth-flow.ts` |
| `[JS] [AUTH:CURRENT_CLOUD_STAFF_RESULT]` | `pages/login/use-cloud-auth-flow.ts` |
| `[JS] [AUTH:GOOGLE_SIGNIN_START]` | `pages/auth/use-cloud-auth-flow.ts` — native Google sign-in invoked (google-auth plugin) |
| `[JS] [AUTH:GOOGLE_SIGNIN_ID_TOKEN]` | `pages/auth/use-cloud-auth-flow.ts` — plugin returned an idToken (`expires_at`) |
| `[JS] [AUTH:GOOGLE_SIGNIN_FAILED]` | `pages/auth/use-cloud-auth-flow.ts` — plugin sign-in or id-token exchange failed (canceled picker, wrong SHA-1/client ID, network) |
| `[JS] [AUTH:GOOGLE_EXCHANGE_SUCCESS]` | `pages/auth/use-cloud-auth-flow.ts` — API verified the idToken and minted the cloud session (`user_id`) |
| `[JS] [AUTH:MERCHANT_CREATED]` / `[AUTH:CREATE_MERCHANT_FAILED]` | `pages/onboarding/index.tsx` — onboarding step 1 (merchant created / failed) |
| `[JS] [AUTH:OUTLET_CREATED]` / `[AUTH:CREATE_OUTLET_FAILED]` | `pages/onboarding/index.tsx` — onboarding step 2 (outlet created / failed) |
| `[JS] [AUTH:OWNER_STAFF_CREATED]` | `pages/onboarding/index.tsx` — owner staff row created server-side (`staff_id`) |
| `[JS] [AUTH:OWNER_STAFF_EXISTS]` | `pages/onboarding/index.tsx` — retry detected an existing owner staff row and skipped `staff/create` (idempotency guard, `staff_id`) |
| `[JS] [AUTH:OWNER_STAFF_CREATE_FAILED]` | `pages/onboarding/index.tsx` — `staff/create` failed or cloud-staff link missing after create |
| `[JS] [AUTH:ONBOARDING_FAILED]` / `[AUTH:ONBOARDING_COMPLETE]` | `pages/onboarding/index.tsx` — final submit outcome (`merchant_id`, `outlet_id`) |
| `[JS] [AUTH:REDIRECT_UNPAIRED]` | `lib/auth/provider.tsx` — no stored cloud token, routed to email login |
| `[JS] [AUTH:REDIRECT_PIN_GATE]` | `lib/auth/provider.tsx` — paired device without a staff session, routed to PIN gate |
| `[JS] [AUTH:LOCAL_CLOUD_STAFF_LOGIN_FAILED]` | `pages/login/use-cloud-auth-flow.ts` |
| `[JS] [AUTH:LOGIN_WITH_CLOUD_STAFF_LOCAL_SAMPLE]` | `store/auth.ts` |
| `[JS] [AUTH:LOGIN_WITH_CLOUD_STAFF_REQUEST]` | `store/auth.ts` |
| `[JS] [AUTH:LOGIN_WITH_CLOUD_STAFF_RESULT]` | `store/auth.ts` |
| `[JS] [AUTH:NETWORK_ERROR]` | `lib/auth/cloud.ts` |
| `[JS] [AUTH:OUTLET_SELECTED]` | `pages/login/use-cloud-auth-flow.ts` |
| `[JS] [AUTH:STARTUP_COMPLETED]` | `lib/auth/startup.ts` — startup handshake ok (`blocking` or `background`, `outlet_id`); server evidence in `logs/api.log` (`"msg":"startup …"`) |
| `[JS] [AUTH:STARTUP_ATTEMPT_FAILED]` | `lib/auth/startup.ts` — a blocking attempt failed (includes `attempt`, retries remain) |
| `[JS] [AUTH:STARTUP_DEGRADED]` | `lib/auth/startup.ts` — first-run handshake failed after retries; app proceeds, server steps self-heal next login |
| `[JS] [AUTH:STARTUP_BACKGROUND_FAILED]` | `lib/auth/startup.ts` — background handshake failed (non-fatal, silent to the user) |
| `[JS] [AUTH:REQUEST]` | `lib/auth/cloud.ts` |
| `[JS] [AUTH:RESPONSE]` | `lib/auth/cloud.ts` |
| `[JS] [AUTH:CONTINUE_AFTER_AUTH]` | `pages/auth/use-cloud-auth-flow.ts` — cloud login done, `merchant_count` decides picker vs onboarding |
| `[JS] [AUTH:MERCHANT_SELECTED]` | `pages/auth/use-cloud-auth-flow.ts` — merchant tapped in picker |
| `[JS] [AUTH:OUTLETS_LOADED]` /`[AUTH:OUTLETS_LOAD_FAILED]` | `pages/auth/use-cloud-auth-flow.ts` — outlet list fetched for the picked merchant |
| `[JS] [AUTH:REGISTERS_LOAD_REQUEST]` /`[AUTH:REGISTERS_LOAD_RESULT]` /`[AUTH:REGISTERS_LOAD_FAILED]` | `pages/auth/use-cloud-auth-flow.ts` — register list fetch at the register-picker step (`count` + `names` on result) |
| `[JS] [AUTH:DEVICE_REGISTER_REQUEST]` /`[AUTH:DEVICE_REGISTER_COMPLETED]` /`[AUTH:DEVICE_REGISTER_FAILED]` | `pages/auth/use-cloud-auth-flow.ts` — tablet setup exchange (owner session swapped for a device token, session cleared) |
| `[JS] [AUTH:DEVICE_JOIN_REQUEST]` /`[AUTH:DEVICE_JOIN_COMPLETED]` /`[AUTH:DEVICE_JOIN_FAILED]` | `pages/auth/join/index.tsx` — staff invite-code device binding |
| `[JS] [AUTH:DEVICE_TOKEN_PERSISTED]` /`[AUTH:DEVICE_TOKEN_PERSIST_FAILED]` /`[AUTH:DEVICE_TOKEN_CLEARED]` /`[AUTH:DEVICE_TOKEN_CLEAR_FAILED]` /`[AUTH:DEVICE_TOKEN_LOAD_FAILED]` | `lib/auth/device.ts` — Keystore-backed device token slots |
| `[JS] [AUTH:STAFF_PIN_SET_LOCAL]` | `lib/auth/session.ts` — PIN set on-device (tablet activation, lupa-PIN recovery, or self-service change), hashed on-device, synced via outbox |
| `[JS] [AUTH:STAFF_AUTHORIZATION_GRANTED]` /`[AUTH:STAFF_AUTHORIZATION_FAILED]` | `pages/auth/pin/use-pin-auth.ts` — owner/supervisor PIN vouches for a PIN-less (belum aktif) or locked-out account on the tablet (`staff_id`, `approver_role` on grant); the staff member then sets their own PIN |
| `[JS] [AUTH:OUTLET_CONTEXT_APPLIED]` /`[AUTH:OUTLET_CONTEXT_APPLY_FAILED]` | `lib/auth/startup.ts` — device outlet/register context resolved from the server (fresh join, cleared storage, or outlet switch); repair failure is non-fatal and retried on next startup |
| `[JS] [AUTH:OUTLET_SWITCHED]` | `lib/auth/startup.ts` — owner/supervisor home-page outlet switch; context rebound and the new outlet's handshake ran |
| `[JS] [AUTH:OWN_PIN_SET_AT_JOIN]` | `pages/auth/join/index.tsx` — karyawan's initial PIN set right after invite-code join (single server call, no current PIN); success then auto-logs them into the kasir |
| `[JS] [AUTH:REDIRECT_JOINED_DEVICE]` | `lib/auth/provider.tsx` — staff-bound personal device routed to /auth/join |
| `[JS] [SYNC:HEADERS_SET_SKIPPED]` | `lib/api/sync-client-provider.tsx` — no device or session credential available for sync |
| `[JS] [SYNC:UPDATE_GATE_TRIPPED]` | `lib/fleet.ts` — running app older than the server's MIN_APP_VERSION (fleet rollout gate) |
| `[JS] [SYNC:APP_VERSION_UNRESOLVABLE]` | `lib/fleet.ts` — Tauri version API unavailable (web dev); gate stays off, version header omitted |
| `[JS] [SYNC:UPDATE_GATE_SKIPPED_VERSION_UNKNOWN]` | `lib/fleet.ts` — gate payload ignored because the app version is unresolvable |
| `[JS] [SYNC:GATE_REFRESH_FAILED]` | `lib/fleet.ts` — periodic gate re-check failed (offline); falls back to the cached gate |
| `[JS] [UI:GRID_STATE]` | `cash-register/components/product-grid.tsx` — virtual grid probe: product/item counts, viewport, scroll (blank-grid investigations) |
| `[JS] [UI:GRID_SCROLLER_NOT_FOUND]` | `cash-register/components/product-grid.tsx` — grid mounted without its `[data-grid-scroller]` ancestor |
| `[JS] [UI:STICKY_STATE]` | `cash-register/components/product-grid.tsx` — sticky letter header phase transitions: pinned → pushing → letter switch → hidden (snap-precision investigations) |
| `[JS] [TEAM:ELEVATION_GRANTED]` /`[TEAM:ELEVATION_FAILED]` | `pages/setting/member-detail.tsx` — in-memory owner elevation for team management; `pages/setting/add-member.tsx` logs the same grant plus `TEAM:ELEVATION_REQUIRED` when the PIN prompt opens |
| `[JS] [TEAM:MEMBER_CREATED]` /`[TEAM:MEMBER_CREATE_FAILED]` | `pages/setting/components/member-detail.tsx` — Add Karyawan (nama + role, no owner-invented PIN) |
| `[JS] [TEAM:INVITE_GENERATED]` /`[TEAM:INVITE_FAILED]` | `pages/setting/components/member-detail.tsx` — per-staff invite code generation/regeneration |
| `[JS] [TEAM:PIN_RESET]` /`[TEAM:PIN_RESET_FAILED]` | `pages/setting/components/member-detail.tsx` — owner reset to a new final PIN (no temporary-PIN flag) |
| `[JS] [TEAM:MEMBER_DEACTIVATED]` /`[TEAM:DEACTIVATE_FAILED]` | `pages/setting/components/member-detail.tsx` — soft delete + handle release |
| `[JS] [TEAM:ROLE_CHANGED]` /`[TEAM:ROLE_CHANGE_FAILED]` | `pages/setting/components/member-detail.tsx` — kasir ↔ supervisor |
| `[JS] [TEAM:ACTION_TAPPED]` | `pages/setting/components/member-detail.tsx` — sheet action tapped (invite/toggle_role/reset_pin/deactivate, staff_id); pair with PENDING_ACTION_EXECUTED to catch accidental double-fires |
| `[JS] [TEAM:PENDING_ACTION_EXECUTED]` | `pages/setting/components/member-detail.tsx` — stored action ran after owner-PIN elevation (has_action) |
| `[JS] [TEAM:WEB_SHARE_FAILED]` /`[TEAM:NATIVE_SHARE_FAILED]` /`[TEAM:WA_ME_FALLBACK_FAILED]` | `lib/share.ts` — hand-over share chain (Web Share API → Android chooser → wa.me) |
| `[JS] [POS:ORDER_CANCELLED]` /`[POS:ORDER_CANCEL_FAILED]` | `pages/transactions/index.tsx` — cancel with attribution (cancelled_by, approved_by) |

| `[JS] [AUTH:CREATE_MERCHANT_FAILED]` | `pages/onboarding.tsx` |
| `[JS] [AUTH:CREATE_OUTLET_FAILED]` | `pages/onboarding.tsx` |
| `[JS] [AUTH:CREATE_PIN_FAILED]` | `pages/onboarding.tsx` |
| `[JS] [AUTH:STRONGHOLD_PERSIST_FAILED]` | `lib/auth/storage.ts` |
| `[JS] [AUTH:SYNC_FAILED]` | `pages/login/use-cloud-auth-flow.ts` |
| `[JS] [AUTH:SYNC_REQUEST]` | `pages/login/use-cloud-auth-flow.ts` |
| `[JS] [AUTH:SYNC_RESULT]` | `pages/login/use-cloud-auth-flow.ts` |
| `[JS] [DB:QUERY_FAILED]` | `db/index.ts` |
| `[JS] [DB:SNAPSHOT_EXPORT_FINISHED]` | `pages/settings/use-settings.ts` |
| `[JS] [DB:SNAPSHOT_EXPORT_REQUESTED]` | `pages/settings/use-settings.ts` |
| `[JS] [DB:SNAPSHOT_EXPORT_FAILED]` | `pages/settings/use-settings.ts` |
| `[JS] [PHOTO:ASSET_SYNC_FAILED]` | product form |
| `[JS] [PHOTO:ASSET_SYNC_FINISHED]` | product form |
| `[JS] [PHOTO:BACKGROUND_SYNC_TRIGGERED]` | product form |
| `[JS] [PHOTO:CLEAR_REQUESTED]` | product form — user cleared the photo selection |
| `[JS] [PHOTO:COMPRESS_ASSET_FAILED]` | product form — `compress_asset` command failed |
| `[JS] [PHOTO:DRAWER_OPENED]` | product form |
| `[JS] [PHOTO:DRAWER_STATE_CHANGED]` | product form |
| `[JS] [PHOTO:JOB_COMPLETED_APPLIED]` | ~~removed~~ — event listener lifecycle removed in deferred-compression |
| `[JS] [PHOTO:JOB_COMPLETED_BUFFERED]` | ~~removed~~ — event listener lifecycle removed in deferred-compression |
| `[JS] [PHOTO:JOB_FAILED_APPLIED]` | ~~removed~~ — event listener lifecycle removed in deferred-compression |
| `[JS] [PHOTO:JOB_FAILED_BUFFERED]` | ~~removed~~ — event listener lifecycle removed in deferred-compression |
| `[JS] [PHOTO:LISTENERS_STARTED]` | ~~removed~~ — event listener lifecycle removed in deferred-compression |
| `[JS] [PHOTO:LISTENERS_STARTING]` | ~~removed~~ — event listener lifecycle removed in deferred-compression |
| `[JS] [PHOTO:NATIVE_PICKER_FINISHED]` | product form |
| `[JS] [PHOTO:NATIVE_PICKER_REQUESTED]` | product form |
| `[JS] [PHOTO:NAVIGATE_TO_PRODUCT_LIST]` | product form |
| `[JS] [PHOTO:LISTENERS_STARTED]` | `lib/assets/image-upload.ts` — plugin job listeners attached |
| `[JS] [PHOTO:LISTENERS_STARTING]` | `lib/assets/image-upload.ts` — plugin job listeners about to attach |
| `[JS] [PHOTO:PATH_PROCESSING_STARTED]` | product form |
| `[JS] [PHOTO:PICK_IMAGE_COMMAND_INVOKED]` | `lib/assets/plugin-bridge.ts` — plugin `pick_image` command invoked |
| `[JS] [PHOTO:PICK_IMAGE_COMMAND_RETURNED]` | `lib/assets/plugin-bridge.ts` — plugin `pick_image` command returned |
| `[JS] [PHOTO:PICK_IMAGE_COMPLETED]` | `lib/assets/image-upload.ts` — plugin `pick_image` command completed successfully |
| `[JS] [PHOTO:PICK_IMAGE_FAILED]` | `lib/assets/image-upload.ts` — plugin `pick_image` command failed |
| `[JS] [PHOTO:PICK_IMAGE_REQUESTED]` | `lib/assets/image-upload.ts` — user tapped photo picker button |
| `[JS] [PHOTO:COMPRESS_ASSET_COMMAND_INVOKED]` | `lib/assets/plugin-bridge.ts` — plugin `compress_asset` command invoked |
| `[JS] [PHOTO:COMPRESS_ASSET_COMMAND_RETURNED]` | `lib/assets/plugin-bridge.ts` — plugin `compress_asset` command returned |
| `[JS] [PHOTO:DELETE_ASSET_COMMAND_INVOKED]` | `lib/assets/plugin-bridge.ts` — plugin `delete_asset` command invoked |
| `[JS] [PHOTO:DELETE_ASSET_COMMAND_RETURNED]` | `lib/assets/plugin-bridge.ts` — plugin `delete_asset` command returned |
| `[JS] [PHOTO:PENDING_PHOTO_JOB_ENQUEUED]` | product form |
| `[JS] [PHOTO:PHOTO_JOB_ENQUEUE_FAILED]` | product form |
| `[JS] [PHOTO:PREVIEW_IMAGE_FAILED_TO_LOAD]` | `components/image-upload.tsx` — `<img>` preview failed to load |
| `[JS] [PHOTO:PREVIEW_IMAGE_LOADED]` | `components/image-upload.tsx` — `<img>` preview loaded successfully |
| `[JS] [PHOTO:PREVIEW_PATH_RECEIVED]` | `lib/assets/image-upload.ts` — plugin returned a staged preview path |
| `[JS] [PHOTO:PREVIEW_URL_RESOLVED]` | `lib/assets/image-upload.ts` — staged preview path converted with `convertFileSrc` |
| `[JS] [PHOTO:PROCESSING_FAILED]` | product form |
| `[JS] [PHOTO:PRODUCT_CREATED]` | product form |
| `[JS] [PHOTO:PRODUCT_UPDATED]` | product form |
| `[JS] [PHOTO:RESOLVE_CACHED_IMAGE_FOUND]` | `lib/product-images/cache.ts` |
| `[JS] [PHOTO:RESOLVE_CACHED_IMAGE_MISSING]` | `lib/product-images/cache.ts` |
| `[JS] [PHOTO:RESOLVE_CACHED_IMAGE_SKIPPED_NO_ASSET]` | `lib/product-images/cache.ts` |
| `[JS] [PHOTO:RESOLVE_CACHED_IMAGE_STARTED]` | `lib/product-images/cache.ts` |
| `[JS] [PHOTO:SUBMIT_FAILED]` | product form |
| `[JS] [PHOTO:SUBMIT_STARTED]` | product form |
| `[JS] [PHOTO:TEMP_PHOTO_CLEANUP_FAILED]` | product form |
| `[JS] [PHOTO:ASSET_READY_RECEIVED]` | product form — plugin `job_completed` event received |
| `[JS] [PHOTO:JOB_COMPLETED_RECEIVED]` | image-upload — plugin `job_completed` event received for active job |
| `[JS] [POS:CHECKOUT_AUTO_PRINT_FAILED]` | `pages/pos/use-pos.ts` |
| `[JS] [POS:ORDER_FULFILLED]` | `pages/transactions/index.tsx` — Selesaikan transition preparing→completed (`order_id`) |
| `[JS] [POS:ORDER_FULFILL_FAILED]` | `pages/transactions/index.tsx` |
| `[JS] [POS:CHECKOUT_REPRINT_FAILED]` | `pages/pos/use-pos.ts` |
| `[JS] [POS:GROUP_CREATED]` | `db/modifier-groups.ts` — varian group + options + links enqueued |
| `[JS] [POS:GROUP_UPDATED]` | `db/modifier-groups.ts` — group edit with option/link diff |
| `[JS] [POS:GROUP_DELETED]` | `db/modifier-groups.ts` — cascade soft-delete of group/options/links |
| `[JS] [PRINTER:LIST_LOADED]` | `pages/setting/components/section-devices.tsx` — paired BT printers fetched (`count`) |
| `[JS] [PRINTER:LIST_FAILED]` | `pages/setting/components/section-devices.tsx` |
| `[JS] [PRINTER:SELECTED]` | `pages/setting/components/section-devices.tsx` — printer test-printed and saved (`address`, `name`) |
| `[JS] [PRINTER:TEST_PRINTED]` | `pages/setting/components/section-devices.tsx` |
| `[JS] [PRINTER:TEST_FAILED]` | `pages/setting/components/section-devices.tsx` |
| `[JS] [PRINTER:REMOVED]` | `pages/setting/components/section-devices.tsx` |
| `[JS] [SETTINGS:CHARGE_CONFIG_HYDRATED]` | `db/outlets.ts` |
| `[JS] [SETTINGS:CHARGE_CONFIG_HYDRATE_FAILED]` | `db/outlets.ts` |
| `[JS] [SETTINGS:CHARGE_CONFIG_SAVE_FAILED]` | `pages/setting/components/section-tax.tsx` |
| `[JS] [REPORT:ORDERS_FETCHED]` | `lib/reports/laporan.ts` — laporan period query fetched orders (`fetched`, `kept`) |
| `[JS] [COOKING:RECIPE_SAVED]` | `lib/cooking/batch-store.ts` — saved cooking recipe written (`rowId`, `name`) |
| `[JS] [COOKING:RECIPE_DELETED]` | `lib/cooking/batch-store.ts` — saved cooking recipe soft-deleted (`rowId`) |
| `[JS] [COOKING:BATCH_COOKED]` | `lib/cooking/batch-store.ts` — "Sudah Dimasak" ad-hoc deduction recorded (`lines`) |
| `[JS] [COOKING:PRODUCT_STOCK_BUMPED]` | `lib/cooking/batch-store.ts` — finished-output stock added to a tagged product (`productId`, `delta`) |

### COOK_TIMER — batch cooking timer (`pages/cooking-recipe/timer`, `db/cook-timer.ts`, `CookTimerPlugin`)

| Prefix | Source & meaning |
|---|---|
| `[JS] [COOK_TIMER:SESSION_STARTED]` | `db/cook-timer.ts` — timer session started (`dishName`, `targetMillis`, `batchId`) |
| `[JS] [COOK_TIMER:BATCH_ADDED]` | `db/cook-timer.ts` — new batch entered (`batchId`, `label`) |
| `[JS] [COOK_TIMER:BATCH_LIFTED]` | `db/cook-timer.ts` — batch marked lifted (`batchId`) |
| `[JS] [COOK_TIMER:SESSION_ENDED]` | `db/cook-timer.ts` — session wiped via "Sesi selesai" |
| `[JS] [COOK_TIMER:STALE_SWEPT]` | `db/cook-timer.ts` — startup sweep removed abandoned sessions (`count`) |
| `[JS] [COOK_TIMER:PAGE]` errors | `pages/cooking-recipe/timer` — schedule/drain failures |
| `[KOTLIN] [COOK_TIMER:SCHEDULED]` / `[COOK_TIMER:CANCELLED]` | `CookTimerPlugin.kt` — alarm set/cancelled per batch |
| `[KOTLIN] [COOK_TIMER:ALARM_SHOWN]` | `CookTimerPlugin.kt` — heads-up notification fired |
| `[KOTLIN] [COOK_TIMER:LIFT_QUEUED]` / `[COOK_TIMER:LIFTS_DRAINED]` | notification lift action while the app was dead, and the JS drain |
| `[KOTLIN] [COOK_TIMER:SCHEDULE_FALLBACK]` / `[COOK_TIMER:SCHEDULE_FAILED]` | exact-alarm permission missing (inexact fallback) / scheduling failure |
| `[JS] [SETTINGS:CHARGE_CONFIG_SAVED]` | `db/outlets.ts` and `pages/setting/components/section-tax.tsx` |

### QRIS detection (domain `QRIS`)

| Prefix | Origin |
| --- | --- |
| `[JS] [QRIS:MONITORED_PACKAGES_SAVED]` | `lib/qris/detection.ts` |
| `[JS] [QRIS:MONITORED_PACKAGES_STORE_WRITE_FAILED]` | `lib/qris/detection.ts` |
| `[JS] [QRIS:MONITORED_PACKAGES_SYNC_TO_NATIVE_FAILED]` | `lib/qris/detection.ts` |
| `[JS] [QRIS:MONITORED_APPS_LOAD_FAILED]` / `MONITORED_APPS_SAVE_FAILED` / `MONITORED_APPS_AUTOSAVED` | `pages/setting/components/section-payment-monitor.tsx` |
| `[JS] [QRIS:OPEN_NOTIFICATION_SETTINGS_FAILED]` | `pages/setting/components/section-payment-monitor.tsx` |
| `[JS] [QRIS:EVENT_RECEIVED]` | `lib/qris/detection.ts` — live event from notification service |
| `[JS] [QRIS:EVENT_DRAIN_FAILED]` / `EVENT_LISTENER_REGISTER_FAILED` | `lib/qris/detection.ts` |
| `[JS] [QRIS:SESSION_BEGUN]` | `lib/qris/detection.ts` — payment session anchor set |
| `[JS] [QRIS:APP_LIST_LOADED]` | `lib/qris/detection.ts` — installed-apps query done (count, durationMs) |
| `[JS] [QRIS:ICONS_HYDRATED]` | `lib/qris/detection.ts` — icon hydration summary (requested/fetched/failed, total/avg/max ms) |
| `[JS] [QRIS:APP_ICON_SLOW]` / `APP_ICON_FETCH_FAILED` | `lib/qris/detection.ts` — per-icon slow (>100ms) / failure |
| `[JS] [QRIS:MONITORED_PACKAGES_SYNCED_TO_NATIVE]` | `lib/qris/detection.ts` — allowlist pushed to native (count, durationMs) |
| `[JS] [QRIS:EVENT_DRAINED]` | `lib/qris/detection.ts` — buffer drained (count, durationMs) |
| `[JS] [QRIS:APP_LIST_CACHE_HIT]` / `APP_LIST_CACHE_WARMED` / `APP_LIST_CACHE_WARM_FAILED` / `APP_LIST_CACHE_WRITE_FAILED` | `lib/qris/detection.ts` — cached list render + background warm |
| `[JS] [QRIS:DEFERRED_LOAD_STARTED]` | `pages/setting/components/section-payment-monitor.tsx` — section load started after the fixed post-navigation deferral |
| `[JS] [QRIS:ACCESS_STATE_CHANGED]` / `SECTION_LOADED` | `pages/setting/components/section-payment-monitor.tsx` — grant flip + section load timing |
| `[JS] [SETTINGS:PAYMENT_METHOD_TOGGLED]` | `pages/setting/components/section-payment-methods.tsx` |
| `[JS] [SETTINGS:PAYMENT_METHOD_TOGGLE_FAILED]` | `pages/setting/components/section-payment-methods.tsx` |
| `[JS] [SETTINGS:QRIS_SCAN_CLEANUP_FAILED]` | `lib/qris/scan.ts` |
| `[JS] [SETTINGS:QRIS_SCAN_DECODED]` | `lib/qris/scan.ts` |
| `[JS] [SETTINGS:QRIS_SCAN_IMAGE_LOAD_FAILED]` | `lib/qris/scan.ts` |
| `[JS] [SETTINGS:QRIS_SCAN_NO_QR_FOUND]` | `lib/qris/scan.ts` |
| `[JS] [SETTINGS:QRIS_SCAN_PICK_FAILED]` | `lib/qris/scan.ts` |
| `[JS] [SETTINGS:QRIS_WALKTHROUGH_GRANT_CHECKED]` | `pages/setting/components/qris-walkthrough.tsx` |
| `[JS] [SETTINGS:QRIS_WALKTHROUGH_GRANT_CHECK_FAILED]` | `pages/setting/components/qris-walkthrough.tsx` |
| `[JS] [SETTINGS:QRIS_WALKTHROUGH_MONITOR_OPENED]` | `pages/setting/components/qris-walkthrough.tsx` |
| `[JS] [SETTINGS:QRIS_WALKTHROUGH_SAVE_FAILED]` | `pages/setting/components/qris-walkthrough.tsx` |
| `[JS] [SETTINGS:QRIS_WALKTHROUGH_SAVED]` | `pages/setting/components/qris-walkthrough.tsx` |
| `[JS] [SETTINGS:QRIS_WALKTHROUGH_SCAN_INVALID]` | `pages/setting/components/qris-walkthrough.tsx` |
| `[JS] [SETTINGS:QRIS_WALKTHROUGH_SCAN_START]` | `pages/setting/components/qris-walkthrough.tsx` |
| `[JS] [SETTINGS:QRIS_WALKTHROUGH_SCAN_VALID]` | `pages/setting/components/qris-walkthrough.tsx` |
| `[JS] [SYNC:ASSET_HYDRATION_FAILED]` | `store/sync.ts` |
| `[JS] [SYNC:ASSET_HYDRATION_FINISHED]` | `store/sync.ts` |
| `[JS] [SYNC:ASSET_HYDRATION_STARTED]` | `store/sync.ts` |
| `[JS] [SYNC:ASSET_PROCESSING_JOBS_FAILED]` | `store/sync.ts` |
| `[JS] [SYNC:ASSET_PROCESSING_JOBS_FINISHED]` | `store/sync.ts` |
| `[JS] [SYNC:ASSET_PROCESSING_JOBS_STARTED]` | `store/sync.ts` |
| `[JS] [SYNC:ASSET_UPLOAD_QUEUE_FAILED]` | `store/sync.ts` |
| `[JS] [SYNC:ASSET_UPLOAD_QUEUE_FINISHED]` | `store/sync.ts` |
| `[JS] [SYNC:ASSET_UPLOAD_QUEUE_STARTED]` | `store/sync.ts` |
| `[JS] [SYNC:DECISION]` | `store/sync.ts` |
| `[JS] [SYNC:FAILED]` | `store/sync.ts` — includes `errorType` (`auth`, `payload_too_large`, `network`, `server`, `unknown`) |
| `[JS] [SYNC:MANUAL_SYNC_FAILED]` | `components/sync-status.tsx` — header cloud icon manual sync failed |
| `[JS] [SYNC:MANUAL_SYNC_REQUESTED]` | `components/sync-status.tsx` — header cloud icon tapped |
| `[JS] [SYNC:MANUAL_SYNC_SUCCEEDED]` | `components/sync-status.tsx` — header cloud icon manual sync completed |
| `[JS] [SYNC:RESULT]` | `store/sync.ts` |
| `[JS] [SYNC:HEADERS_SET]` | `providers/sync-client-provider.tsx` — auth headers applied to sync client |
| `[JS] [SYNC:HEADERS_SET_FAILED]` | `providers/sync-client-provider.tsx` — auth header setup failed |
| `[JS] [SYNC:POLLING_STARTING]` | `providers/sync-client-provider.tsx` — about to call `startPolling` |
| `[JS] [SYNC:POLLING_STARTED]` | `providers/sync-client-provider.tsx` — polling loop confirmed running |
| `[JS] [SYNC:POLLING_START_FAILED]` | `providers/sync-client-provider.tsx` — `startPolling` rejected |
| `[JS] [SYNC:STATUS_CHANGED]` | `providers/sync-client-provider.tsx` — polling cycle emitted state, includes `needsBaselineSync`, `localDirtyCount` |
| `[JS] [SYNC:STATUS_GET_STATE_FAILED]` | `providers/sync-client-provider.tsx` — `getState()` threw inside status listener |
| `[JS] [SHIFT:OPENED]` | `db/cash-shifts.ts` — shift opened, includes `shiftId`, `staffId`, `floatMinorUnits` |
| `[JS] [SHIFT:CLOSED]` | `db/cash-shifts.ts` — setoran confirmed, includes `expectedMinorUnits`, `actualMinorUnits`, `differenceMinorUnits` |
| `[JS] [SHIFT:GATE_BLOCKED]` | `pages/transactions/cash-register/shift-open.tsx` — sale entry gated, no open shift |
| `[JS] [SHIFT:OPEN_FAILED]` | `shift-open.tsx` — openShift threw |
| `[JS] [SHIFT:CLOSE_FAILED]` | `shift-close.tsx` — closeShift threw |
| `[JS] [SHIFT:WINDOW_TOTALS]` | `db/cash-shifts.ts` — close-screen aggregate evidence: `outletId`, window bounds, row count, cash/qris totals, first-row sample |
| `[JS] [SHIFT:WINDOW_QUERY_FAILED]` | `db/cash-shifts.ts` — the window aggregate query threw |
| `[JS] [INVENTORY:TRACKING_STARTED]` | `db/inventory.ts` — "Mulai Pantau Stok" seeded a zero balance row, includes `targetId`, `targetType` |
| `[JS] [INVENTORY:TRACKING_STOPPED]` | `db/inventory.ts` — balance row soft-deleted (tracking off), includes `targetId`, `targetType` |
| `[JS] [INVENTORY:GOODS_RECEIPT_RECORDED]` | `db/inventory.ts` — penerimaan persisted (parent + lines + balance deltas), includes `ref`, `lines` |
| `[JS] [INVENTORY:STOCKTAKE_RECORDED]` | `db/inventory.ts` — opname persisted (variance lines + absolute balance sets), includes `ref`, `lines` |
| `[JS] [INVENTORY:ADJUSTMENT_CREATED]` | `db/inventory.ts` — penyesuaian persisted + delta applied, includes `targetId`, `qtyDelta`, `reason` |
| `[JS] [INVENTORY:STOCK_SEEDED]` | `db/inventory.ts` — product form seeded the initial balance on tracking start, includes `targetId`, `targetType`, `initialQty` |
| `[JS] [INVENTORY:STOCK_STEP_FAILED]` | `pages/catalog/product-form.tsx` — a stock step failed after the product was saved (non-blocking), includes `error` |
| `[JS] [DB:CANVAS_ZOOM_ENDED]` | `pages/dining/index.tsx` — editor pinch-zoom gesture finished, includes final `scale` (pinch = two pointers on the canvas surface) |
| `[JS] [DB:ZONE_DRAG_STARTED/ENDED]` | `pages/dining/index.tsx` — zone move/resize drag lifecycle, `mode` = move/resize; `ended` carries `cancelled` (pointercancel = webview stole the gesture for scroll) + `dx/dy` percent |
| `[JS] [DB:TABLE_DRAG_STARTED/ENDED]` | `pages/dining/index.tsx` — table drag lifecycle, same `cancelled`/`dx`/`dy` fields |
| `[JS] [DB:layout_saved]` | `pages/dining/index.tsx` — dining layout committed via saveDiningLayout, includes `zones`, `tables` counts |
| `[JS] [DB:layout_save_failed]` | `pages/dining/index.tsx` — dining layout save threw, includes `error` |
| `[JS] [DB:table_deleted_staged]` | `pages/dining/index.tsx` — a table was removed from the staged layout, includes `label` |
| `[JS] [POS:DRAFT_HELD]` | `lib/sales/sale-session.ts` — held tab created/updated, now also includes `table_id` |
| `[JS] [POS:PRODUCT_HYDRATE_VARIANTS_STARTED/ROWS/DONE/FAILED]` | `pages/catalog/product-form.tsx` — edit-mode variant draft hydration: fetch start, row count/names, store length + toggle state after set, or failure |
| `[JS] [POS:PRODUCT_SAVE_STARTED]` | `pages/catalog/product-form.tsx` — save flow begins, includes `mode`, `stock_mode`, `stock_level`, `variant_groups` |
| `[JS] [POS:PRODUCT_PERSISTED]` | `pages/catalog/product-form.tsx` — product row written, includes `product_id`, `kind` (create/update) |
| `[JS] [POS:PMG_SAVED]` | `pages/catalog/product-form.tsx` — variant-group links applied, includes `product_id`, `groups` |
| `[JS] [POS:STOCK_STEPS_ENTER]` | `pages/catalog/product-form.tsx` — stock steps begin, includes `has_variants`, `stock_level`, `stock_mode`, `tracked_options` |
| `[JS] [POS:STOCK_STEPS_DONE]` / `[POS:PRODUCT_SAVE_DONE]` | `pages/catalog/product-form.tsx` — milestones after stock steps and full save |
| `[JS] [POS:PRODUCT_SAVE_FAILED]` | `pages/catalog/product-form.tsx` — save threw, includes `error`, `message` |
| `[JS] [POS:PICKER_*]` | `components/picker-field.tsx` — create-row flow: `picker_create_clicked` (query), `picker_create_started` (label + mode navigate/inline), `picker_create_navigating` (hand-off to the create page) |
| `[JS] [INVENTORY:CREATED]` | `db/ingredients.ts` — bahan baku created + zero balance seeded, includes `id`, `name` |
| `[JS] [INVENTORY:CATEGORY_CREATED]` | `db/ingredient-categories.ts` — inline category created + enqueued, includes `name` |
| `[JS] [INVENTORY:UPDATED]` | `db/ingredients.ts` — bahan baku fields updated |
| `[JS] [INVENTORY:SOFT_DELETED]` | `db/ingredients.ts` — bahan baku deactivated |
| `[JS] [WALLET:WALLET_SEEDED]` | `db/wallets.ts` — deterministic default wallet inserted, includes `wallet_id`, `wallet_type`, `outlet_id` |
| `[JS] [WALLET:WALLET_SEED_FAILED]` | `db/wallets.ts` — app-start seeding failed (non-fatal; checkout re-ensures), includes `reason` |
| `[JS] [WALLET:WALLET_MOVEMENT]` | `db/wallets.ts` — uang masuk/keluar recorded, includes `wallet_id`, `type`, `amount`, `balance_after`, `category` |
| `[JS] [WALLET:WALLET_RECONCILED]` | `db/wallets.ts` — opname/set variance applied, includes `wallet_id`, `balance_before`, `counted`, `variance`, `shift_id` |
| `[JS] [WALLET:WALLET_TRANSFERRED]` | `db/wallets.ts` — transfer pair written, includes `reference_id`, `from_wallet_id`, `to_wallet_id`, `amount`, post-balances |
| `[JS] [POS:RECIPE_SAVED]` | `db/recipes.ts` — product recipe diff written (inserts/qty updates/soft-deletes), includes `productId`, `lines` |
| `[JS] [POS:RECIPE_DEDUCTION_FAILED]` | `db/orders.ts` — one ingredient's checkout deduction threw; logged and skipped so the sale still completes, includes `productId`, `ingredientId`, `error` |
| `[JS] [INVENTORY:CREATE_START]` | `db/ingredients.ts` — createIngredient entered (pre-transaction), includes `name`, `unit` |
| `[JS] [INVENTORY:INSERT_OK]` | `db/ingredients.ts` — ingredient row insert returned, mid-transaction |
| `[JS] [INVENTORY:RECEIPT_CREATE_TAPPED]` | `goods-receipt/use-goods-receipt.ts` — Tambah tapped in the drawer's create-bahan form, includes `name`, `unit` |
| `[JS] [INVENTORY:RECEIPT_CREATE_BLOCKED]` | `goods-receipt/use-goods-receipt.ts` — tapped with empty name (button-disable leak) |
| `[JS] [INVENTORY:RECEIPT_CREATE_FAILED]` | `goods-receipt/use-goods-receipt.ts` — createIngredientFromReceipt rejected, includes error |
| `[JS] [INVENTORY:RECEIPT_ITEM_ADDED]` | `goods-receipt/use-goods-receipt.ts` — created bahan added to the receipt item list |
| `[JS] [UI:ASSET_EVENT_LISTENERS_START_FAILED]` | `lib/app/listeners.ts` |
| `[JS] [UI:LAYOUT_GUARD]` | `components/layout.tsx` |
| `[JS] [UI:REQUIRE_AUTH_GUARD]` | `App.tsx` |
| `[JS] [AI:SEND]` | `lib/ai/client.ts` — chat turn submitted (device → AI worker), includes `threadId`, `questionLength` — never question content |
| `[JS] [AI:SEND_BLOCKED_OFFLINE]` | `lib/ai/client.ts` — send refused because `navigator.onLine` is false, includes `threadId` |
| `[JS] [AI:SEND_FAILED]` | `lib/ai/client.ts` — stream/transport threw, includes `threadId`, `error` |
| `[JS] [AI:CHAT_HTTP_ERROR]` | `lib/ai/sse.ts` — non-OK HTTP from the AI worker, includes `status`, `path` |
| `[JS] [AI:CHAT_STREAM_DONE]` | `lib/ai/sse.ts` — SSE stream consumed, includes `threadId`, `events` count |
| `[JS] [AI:ASSISTANT_OPENED]` | `pages/assistant/index.tsx` — assistant page mounted, includes `threadId` |
| `[JS] [AI:ASSISTANT_SEND]` | `pages/assistant/index.tsx` — send tapped in the UI, includes `threadId` |
| `[JS] [AI:CACHE_WRITE_FAILED]` | `lib/ai/cache.ts` — localStorage quota write failed (cache is best-effort), includes `error` |

## API Server Logs

`apps/api` emits one single-line JSON object per request via `console.log`
(`apps/api/src/lib/request-log.ts`), which workerd forwards to the dev
process; `apps/api/scripts/dev` tees it into `logs/api.log`. The previous
pino-based logger's output never reached this file (workerd did not forward
its stream). Wrangler's own `[wrangler:info]` request lines are gone with
the Elysia 2 migration.

```json
{"lvl":"info","origin":"API","msg":"request","method":"POST","path":"/api/sync/v1/status","status":200,"ms":12}
```

- `lvl`: `info` for served requests, `error` when the error hook ran
- error lines carry `name` + `status` only — raw error messages are not
  logged (Elysia 2 problem+json posture)
- OPTIONS preflight requests are skipped

```bash
grep '"origin":"API"' logs/api.log        # all request lines
grep '"lvl":"error"' logs/api.log         # errors only
grep '"path":"/api/sync' logs/api.log     # sync endpoints
grep '"msg":"startup' logs/api.log        # startup handshake steps
```

### Startup handshake

`POST /api/startup` (server-side default wallet seeding) emits one line per
call with `msg: "startup applied"` (list the steps that did work, e.g.
`ensure_default_wallets`, `ensure_qris_wallet`) or `"startup noop"` (all
steps satisfied):

```json
{"lvl":"info","origin":"API","msg":"startup applied","applied":["ensure_default_wallets","ensure_qris_wallet"],"outlet_id":"…","user_id":"…"}
```

The client logs its half under the AUTH domain
(`[AUTH:STARTUP_COMPLETED]` / `[AUTH:STARTUP_ATTEMPT_FAILED]` /
`[AUTH:STARTUP_DEGRADED]` / `[AUTH:STARTUP_BACKGROUND_FAILED]`) — first run
per device+outlet blocks the UI, later runs go to the background.

### Sync failure cause chain

`apps/api/src/sync/routes.ts` wraps the three sync repository calls (push /
pull / status). On failure it emits one `sync_failed` line BEFORE baresync's
error envelope swallows the cause — baresync's `sync_unknown` envelope carries
only drizzle's "Failed query: <sql>" text and drops `error.cause`, which holds
the actual driver error (e.g. Turso's real complaint):

```json
{"lvl":"error","origin":"API","msg":"sync_failed","kind":"status","chain":["DrizzleQueryError: Failed query: select …","LibsqlError: …real cause…"]}
```

- `kind`: `push` | `pull` | `status`
- `chain`: the error cause chain, deepest message = the real cause
- grep: `grep 'sync_failed' logs/api.log` (local) or watch `wrangler tail
  umkm-smart-api` (deployed — a worker-side sync 500 is undiagnosable
  without this line)

## Kotlin Prefixes

Log tag `QrisNotificationService` / `QrisBridgePlugin` (structured message prefix, appears under those tags in logcat).

| Prefix | Origin |
| --- | --- |
| `[QRIS_DETECT:EVENT_CAPTURED]` | `gen/android/.../qris/QrisNotificationService.kt` — allowlisted notification parsed and buffered |
| `[QRIS_DETECT:EVENT_DROPPED_NO_AMOUNT]` | `gen/android/.../qris/QrisNotificationService.kt` — allowlisted notification had no parsable Rp amount |
| `[QRIS_DETECT:ALLOWLIST_SAVED]` | `gen/android/.../qris/QrisBridgePlugin.kt` — monitored-package allowlist written to native prefs |
| `[QRIS_DETECT:GET_APPS_COMPLETED]` | `gen/android/.../qris/QrisBridgePlugin.kt` — launcher apps resolved + elapsed |
| `[QRIS_DETECT:APP_ICON_SLOW]` | `gen/android/.../qris/QrisBridgePlugin.kt` — single icon encode took > 50ms |

## Rust Prefixes

| Prefix | Current Message Families |
| --- | --- |
| `[RUST] [ASSET:JOB:RESET:FAIL]` | startup reset of incomplete asset jobs |
| `[RUST] [ASSET:RECOVERY:PENDING:FAIL]` | startup recovery of pending assets failed |
| `[RUST] [ASSET:RECOVERY:COMPRESSED:FAIL]` | startup recovery of compressed assets failed |
| `[RUST] [ASSET:TEMP_CLEANUP:FAIL]` | startup temp file cleanup failed |
| `[RUST] [DB:INIT:FAIL]` | database initialization failure |
| `[RUST] [DB:SNAPSHOT_EXPORT_DONE]` | exported a dev DB snapshot |
| `[RUST] [DB:SNAPSHOT_EXPORT_REQUESTED]` | started a dev DB snapshot export |
| `[RUST] [DB:SNAPSHOT_EXPORT_FAILED]` | failed to export a dev DB snapshot |
| `[RUST] [DB:MIGRATION:SKIP]` | idempotent migration statements skipped because they already exist |
| `[RUST] [IMAGE-PIPELINE:COMPRESS_DONE]` | image pipeline background compression succeeded |
| `[RUST] [IMAGE-PIPELINE:COMPRESS_JOIN_FAILED]` | image pipeline background compression task failed to join |
| `[RUST] [IMAGE-PIPELINE:COMPRESS_START]` | `compress_asset` command started (was `COMPRESS_REQUEST`) |
| `[RUST] [IMAGE-PIPELINE:COMPRESS_ASSET_REQUEST]` | `compress_asset` command started (deferred compression) |
| `[RUST] [IMAGE-PIPELINE:DELETE_ASSET]` | `delete_asset` command executed |
| `[RUST] [IMAGE-PIPELINE:GC]` | TTL-based GC for staging and preview files |
| `[RUST] [IMAGE-PIPELINE:PICK_IMAGE_ANDROID_DELEGATE]` | Android `pick_image` delegates to native Kotlin `pickAndStageImage` |
| `[RUST] [IMAGE-PIPELINE:PICK_IMAGE_PICKER_OPENING]` | image pipeline native picker is about to open |
| `[RUST] [IMAGE-PIPELINE:PICK_IMAGE_PICKER_SELECTED]` | image pipeline native picker returned a file |
| `[RUST] [IMAGE-PIPELINE:PICK_IMAGE_RESPONSE_READY]` | image pipeline immediate picker response is ready |
| `[RUST] [IMAGE-PIPELINE:PICK_IMAGE_SOURCE_SELECTED]` | image pipeline selected a source file |
| `[RUST] [IMAGE-PIPELINE:PICK_IMAGE_START]` | image pipeline `pick_image` handler started |
| `[RUST] [IMAGE-PIPELINE:PREVIEW_GENERATE_DONE]` | image pipeline preview generation completed |
| `[RUST] [IMAGE-PIPELINE:PREVIEW_GENERATE_REQUEST]` | image pipeline preview generation started |
| `[RUST] [IMAGE-PIPELINE:PICKER_STAGE_REQUEST]` | image pipeline picker source staging started |
| `[RUST] [IMAGE-PIPELINE:PICKER_STAGE_DONE]` | image pipeline picker source staging completed |
| `[RUST] [PHOTO:TRACE]` | `asset_attachment_ready`, `asset_cache_ready`, `cache_asset_webp`, `prepare_local_image_asset`, `process_image_path`, `process_image_to_webp`, `product_image_link`, `get_cached_asset_path` |
| `[RUST] [PHOTO:RECOVERY]` | startup recovery: `pending_asset_recovered`, `pending_asset_recovery_failed`, `pending_asset_marked_failed`, `asset_compressed`, `compressed_assets_pending_upload` |
| `[RUST] [PHOTO:JOB_COMPLETED]` | live `image_pipeline://job_completed` handler: `no_pending_asset`, `asset_transitioned`, `parse_failed`, `handle_failed` |
| `[RUST] [PHOTO:UPLOAD]` | upload queue: `asset_uploaded`, `asset_upload_failed`, `mark_failed` |
| `[RUST] [PRINTER:TRACE]` | Android printer bridge failures, including list, test print, print receipt, and permission calls |
| `[RUST] [SYNC:TRACE]` | local state, row upsert, push (including byte-aware `push_batch` chunking, `payload_too_large` split retries, `sync_push` rejection follow-up, `marked_rejected_outbox_synced`), pull (including `pull_batch`, `deleted_ids`, `soft_delete_row`), sync outbox push, row-state pull, `sync_now` diagnostics (including `rejected push rows detected`), garbage collection, and `server_newer` reconciliation |
| `[RUST] [IMAGE-PIPELINE:EVENT_EMIT]` | Plugin event emission for `image_pipeline://job_completed` and `image_pipeline://job_failed` |
| `[RUST] [IMAGE-PIPELINE:COMPRESS]` | Background image compression failure |
| `[RUST] [IMAGE-PIPELINE:ASSET_WRITE]` | Compressed asset write failure |
| `[ANDROID] [IMAGE-PIPELINE:COMPRESS_DONE]` | Android image compression succeeded |
| `[ANDROID] [IMAGE-PIPELINE:COMPRESS_REQUEST]` | Android image compression was requested |
| `[ANDROID] [IMAGE-PIPELINE:PICKER_PREVIEW_STAGE_DONE]` | Android picker preview staging completed |
| `[ANDROID] [IMAGE-PIPELINE:PICKER_PREVIEW_STAGE_REQUEST]` | Android picker preview staging started |
| `[ANDROID] [IMAGE-PIPELINE:PICKER_STAGE_DONE]` | Android picker source staging completed |
| `[ANDROID] [IMAGE-PIPELINE:PICKER_STAGE_REQUEST]` | Android picker source staging started |
| `[ANDROID] [IMAGE-PIPELINE:PREVIEW_FILE_WRITTEN]` | Android preview file was written |
| `[ANDROID] [IMAGE-PIPELINE:PREVIEW_GENERATE_DONE]` | Android preview generation completed |
| `[ANDROID] [IMAGE-PIPELINE:PREVIEW_GENERATE_REQUEST]` | Android preview generation started |
| `[ANDROID] [IMAGE-PIPELINE:NATIVE_PICK_START]` | Android native picker launching `ACTION_OPEN_DOCUMENT` |
| `[ANDROID] [IMAGE-PIPELINE:NATIVE_PICK_URI_RECEIVED]` | Android native picker received content:// URI |
| `[ANDROID] [IMAGE-PIPELINE:NATIVE_PICK_STAGED]` | Android content:// URI staged to local file (with method used) |
| `[ANDROID] [IMAGE-PIPELINE:NATIVE_PICK_FALLBACK]` | Android openInputStream failed, falling back to openFileDescriptor |
| `[ANDROID] [IMAGE-PIPELINE:NATIVE_PICK_DONE]` | Android native pick + stage + preview complete |
| `[ANDROID] [IMAGE-PIPELINE:NATIVE_PICK_CANCELLED]` | User cancelled the native picker |
| `[ANDROID] [IMAGE-PIPELINE:NATIVE_PICK_PREVIEW_FAILED]` | Preview generation failed (staged path still returned) |
| `[ANDROID] [IMAGE-PIPELINE:NATIVE_PICK_STAGING_FAILED]` | Content:// URI staging failed entirely |
| `[ANDROID] [IMAGE-PIPELINE:NATIVE_PICK_START_FAILED]` | Failed to launch ACTION_OPEN_DOCUMENT |
| `[ANDROID] [IMAGE-PIPELINE:URI_STAGE_START]` | Vendored URI staging helper started copying content:// URI to cache |
| `[ANDROID] [IMAGE-PIPELINE:URI_STAGE_DONE]` | Vendored URI staging helper completed copying content:// URI to cache |
| `[ANDROID] [IMAGE-PIPELINE:LOCAL_STAGE_START]` | Vendored local file staging helper started copying to cache |
| `[ANDROID] [IMAGE-PIPELINE:LOCAL_STAGE_DONE]` | Vendored local file staging helper completed copying to cache |
| `[baresync]` | Plugin setup and runtime messages emitted by the Baresync Rust dependency, including setup, contract table load, HTTP requests, and sync failure traces |

## Key Names

Use `product_id`, `asset_id`, `job_id`, `merchant_id`, `outlet_id`, `order_id`, `address`, `table`, `retry_count`, `rows`, `path`, `source_path`, `local_path`, `status`, `reason`, and `error` for common context values.

## AI service (server-side worker — `apps/ai`)

These run in the Cloudflare Worker, not the device: grep `logs/ai.log` (written by `bun run ai:dev`), not `adb logcat`.

| Prefix | Meaning |
| --- | --- |
| `[AI] [AI:CHAT:GUARD]` | preflight safety gate: hazard probabilities (jailbreak, harmful_request, sensitive_data, pos_business_question) + verdict allow/refuse:<reason>; degraded=true on snap failure (fail-open) — never message content |
| `[AI] [AI:CHAT:ROUTER]` | per classifier round: tool flags, probabilities, period — never message content |
| `[AI] [AI:CHAT:TOOL]` | per tool execution: tool name, duration_ms, scoped merchant/outlet ids, row count |
| `[AI] [AI:CHAT:ERROR]` | loop/stream failures with provider error classification |
