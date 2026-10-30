# Spec Delta: device-auth

## Purpose

Device tokens are the only credential a POS device holds: they authorize data sync for one merchant scope without any person logging in, and they are minted either by the owner during tablet setup (in exchange for a one-time use of their cloud session) or by a staff member joining with an invite code on their own device.

## ADDED Requirements

### Requirement: Device Registration via Owner Exchange

The system SHALL allow the owner to register a tablet by exchanging their cloud session for a device token.

- Registration happens after the owner logs in and picks merchant and outlet. The device is bound to the outlet's register automatically (first active register; one is created when the outlet has none) — register assignment is invisible plumbing, never an owner decision.
- The server SHALL verify the caller has an owner/manager membership in the target merchant before minting.
- The minted device token SHALL be scoped to the selected outlet and register.
- The device SHALL store the token in native encrypted storage (Keystore) alongside the outlet context, and SHALL delete the owner's cloud session token from the device immediately after registration succeeds.
- Registering a device SHALL NOT consume or invalidate the owner's cloud session on other devices.

#### Scenario: Successful tablet registration

- **WHEN** an authenticated owner completes merchant/outlet selection and confirms device registration
- **THEN** the server mints a device token scoped to the selected outlet and register, the device stores it in Keystore with the outlet context, and the owner's cloud session token is removed from the device.

#### Scenario: Non-member cannot register

- **WHEN** a cloud user without membership in the target merchant attempts device registration
- **THEN** the server returns HTTP 403 and no device token is issued.

### Requirement: Sync Accepts Device Tokens

The sync endpoint SHALL accept a device token as a Bearer credential and resolve the sync scope from the device record.

- Every device token SHALL resolve to MERCHANT scope: all synced tables are keyed by merchant_id, so an outlet-scoped pull matches nothing. The register binding stays on the device row for attribution only.
- Cloud user sessions SHALL continue to be accepted for sync (existing devices keep working).
- A revoked or unknown device token SHALL be rejected with HTTP 401.

#### Scenario: Tablet syncs with device token

- **WHEN** a registered tablet calls the sync endpoint with its device token
- **THEN** the server syncs at merchant scope (the outlet's parent merchant), without any cloud user session being present.

#### Scenario: Revoked token rejected

- **WHEN** a device presents a device token that has been revoked
- **THEN** the sync endpoint returns HTTP 401 and no data is exchanged.

### Requirement: Invite Code Device Binding

The system SHALL allow a staff member to bind their own device by entering a one-time invite code generated for them.

- Invite codes are 8-character uppercase alphanumeric strings, single-use, expiring 24 hours after generation.
- Entering a valid code SHALL mint a device token bound to that staff row and SHALL store the staff and merchant context on the device.
- When the staff row has no PIN yet, the join flow SHALL include a "Buat PIN kamu" step: the staff member sets their own 6-digit PIN (entry + confirmation), which is hashed server-side and syncs to all devices — the single-use invite code is the authority, so no prior PIN is verified.
- When the staff row already has a PIN (e.g., the owner reset it from the team page), the join flow SHALL go straight to the profile and SHALL NOT ask the staff member to overwrite it.
- The code SHALL be invalidated after one successful use.
- A code for a deactivated staff row SHALL be rejected.

#### Scenario: Worker joins with a valid code

- **WHEN** a staff member enters a valid, unexpired invite code on a fresh device
- **THEN** the server mints a device token bound to their staff row, the device stores it and the staff/merchant context, and the code cannot be used again.

#### Scenario: PIN-less staff sets their PIN at join

- **WHEN** a staff member joins through a valid code and their staff row has no PIN
- **THEN** the join flow asks for a new PIN (entry + confirmation), the server stores it hashed, and the karyawan is logged in straight into the POS on that device — a personal phone is a kasir, identical to the store tablet.

#### Scenario: Join skips the PIN step when a PIN exists

- **WHEN** a staff member joins through a valid code and their staff row already has a PIN
- **THEN** the join flow routes to the PIN gate — entering the app always requires knowing the PIN, never the mere possession of a device.

#### Scenario: Invalid, expired, or reused code

- **WHEN** a device submits an unknown, expired, or already-used invite code
- **THEN** the server rejects it with an explicit error ("Kode tidak ditemukan" / "Kode sudah kadaluarsa") and no device token is issued.

#### Scenario: Code for deactivated staff

- **WHEN** a device submits a valid code whose staff row has been deactivated
- **THEN** the server rejects the join attempt and no device token is issued.

### Requirement: Device Revocation and Re-invite

The system SHALL let the owner revoke a device binding and re-invite a staff member.

- Revoking a device SHALL invalidate its device token permanently.
- Regenerating a staff member's invite code SHALL invalidate any outstanding code for that staff member.
- A staff member whose device is lost SHALL regain access only through a new invite code generated by the owner.

#### Scenario: Owner revokes a lost device

- **WHEN** the owner revokes a staff member's device binding
- **THEN** that device's token stops being accepted (HTTP 401 on sync) and the staff member must enter a newly generated invite code to re-bind.

#### Scenario: Regenerated code supersedes the old one

- **WHEN** the owner generates a new invite code for a staff member who already has an outstanding code
- **THEN** the previously outstanding code becomes invalid.

### Requirement: Initial PIN Set from a Bound Device

The system SHALL let a staff-bound personal device set its own staff row's PIN once, using its device token.

- The route accepts only staff-bound device tokens; register-bound tablets and unknown/revoked tokens SHALL be rejected with HTTP 401.
- The route is an INITIAL set: the device was minted through a single-use invite code, so no current PIN is sent or verified.
- The new PIN SHALL be validated as exactly 6 digits, hashed with PBKDF2, and synced to all devices.
- A staff row that already has a PIN SHALL be refused with HTTP 409 — later changes go through the owner reset or the device's local self-service change.
- Only the device's OWN staff row may be modified.

#### Scenario: Karyawan sets their own PIN at join

- **WHEN** a staff-bound personal device submits a valid 6-digit PIN for a PIN-less row to the own-PIN endpoint
- **THEN** the device's staff row gets the new hashed PIN, and tablets receive the update on next sync.

#### Scenario: Already-set PIN refused

- **WHEN** a staff-bound device submits a PIN for a row that already has one
- **THEN** the server returns HTTP 409 and the stored PIN is unchanged.

#### Scenario: Register-bound tablet rejected

- **WHEN** a register-bound device token is used on the own-PIN endpoint
- **THEN** the server returns HTTP 401 (tablets have no person to set a PIN for).
