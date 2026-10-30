# Spec Delta: auth

## MODIFIED Requirements

### Requirement: R8: Local PIN Authentication

The system SHALL authenticate POS staff via 6-digit PIN verification against locally synced staff data.

- PINs are hashed with PBKDF2 (SHA-256, 100k iterations, 256-bit hash, 16-byte salt).
- The hash format is `<salt_hex>:<hash_hex>`.
- Staff must be active (`isActive: true`) and have a PIN set; PIN-less rows are "belum aktif" and never authenticate — they go through tablet activation instead (see Team capability).
- On success, the system creates an in-memory session (SolidJS reactive store).

#### Scenario: Valid PIN starts a session

- **WHEN** a staff member enters a valid PIN for an active staff row with a set PIN
- **THEN** the system sets the user in the reactive store, persists the last user ID to localStorage, and returns the `AuthUser` object.

#### Scenario: Invalid PIN

- **WHEN** a staff member enters an invalid PIN
- **THEN** the system throws `Error("Invalid PIN")`.

#### Scenario: PIN not set

- **WHEN** a staff member's PIN is not set
- **THEN** the system throws `Error("PIN not set")`.

#### Scenario: Deactivated staff

- **WHEN** the staff row is deactivated
- **THEN** the system throws `Error("Staff is deactivated")`.

#### Scenario: Staff not found

- **WHEN** the staff row does not exist
- **THEN** the system throws `Error("Staff not found")`.

### Requirement: R15: PIN Change

The system SHALL allow staff to set or change their own PIN locally on a registered device, and the owner to reset a staff PIN via the API.

- A staff member's self-service PIN set or change (tablet activation, forgotten-PIN recovery, or voluntary change from the detail page) SHALL be hashed on-device, written to the local staff row, and synced to the server as a staff column update — no cloud session required.
- The new PIN is validated as exactly 6 characters.
- Owner-side PIN reset SHALL continue to require a valid cloud session via `POST /api/staff/update-pin` and stores the new hashed PIN as the member's final PIN (no forced-change flag exists).

#### Scenario: Self-service change on a registered device

- **WHEN** a logged-in staff member changes their PIN from a registered device
- **THEN** the system computes the PBKDF2 hash on-device, updates the local staff row, enqueues a sync outbox entry, and the change reaches the server and other devices on next sync.

#### Scenario: Owner resets a staff PIN

- **WHEN** the owner resets a staff member's PIN from the team page with an elevated session
- **THEN** the API hashes the new final PIN, stores it, and returns the updated staff row with `hasPin = true`.

#### Scenario: Unauthenticated API reset rejected

- **WHEN** an unauthenticated request attempts a staff PIN reset via the API
- **THEN** the system rejects it with HTTP 401.

### Requirement: R16: API Staff Management

The system SHALL provide authenticated CRUD operations for staff records.

- All staff routes require a valid cloud session (`authenticated` plugin).
- Staff create, list, update-pin, and delete routes verify `user_merchants` membership for the target merchant.
- Staff create validates: merchantId (required), name (1-100 chars), pin (optional — only onboarding sends the owner's own final PIN), role (cashier/manager/owner, defaults to `cashier`; the API accepts `owner` for the onboarding claim flow, while the team page offers only kasir and supervisor).
- Team-created staff rows SHALL be stored PIN-less (`pin = null`, `hasPin = false`).
- Staff delete sets `isActive: false` and `deletedAt` (soft delete).
- Staff list returns all staff rows for the merchant, including their device-binding state and `hasPin`.

#### Scenario: Create staff without a PIN

- **WHEN** an authenticated user with merchant membership creates a staff member with nama and role only
- **THEN** the system inserts an active staff row with no PIN and returns it with `hasPin = false`.

#### Scenario: Create staff with the onboarding owner's own PIN

- **WHEN** onboarding creates the owner's staff row with a 6-digit PIN
- **THEN** the system hashes that PIN (the owner's final credential) and stores it with `hasPin = true`.

#### Scenario: No merchant membership

- **WHEN** an authenticated user without merchant membership attempts a staff operation
- **THEN** the system returns HTTP 403 Forbidden.

#### Scenario: Soft delete

- **WHEN** a staff member is deleted
- **THEN** the system soft-deletes them (sets `isActive: false` and `deletedAt`).

## REMOVED Requirements

### Requirement: R12: Device Pairing

**Reason**: Pairing codes made the device the unit of trust but still required the owner's cloud session elsewhere in the flow, and the resulting tablets kept owner sessions for sync. Device setup is replaced by the owner-exchange registration and invite-code binding defined in the `device-auth` capability.

**Migration**: Set up tablets via owner login → merchant/outlet/register selection → device registration (mints a device token, clears the owner session). Bind staff devices via per-staff invite codes. Devices paired under the old flow keep syncing with their retained cloud sessions until re-registered.
