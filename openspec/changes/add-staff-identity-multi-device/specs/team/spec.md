# Spec Delta: team

## Purpose

Owner-only team management: adding staff without inventing PINs for them (karyawan set their own at device join or tablet activation), generating invite codes that bind staff devices, and editing or deactivating staff — all without the owner handing out permanent credentials.

## ADDED Requirements

### Requirement: Owner Elevation for Team Management

The system SHALL require owner identity for all team management operations.

- Opening team management on a device without a cloud session SHALL prompt the owner to log in (email/password or Google); the elevated session is used for team operations and cleared when team management is closed.
- Staff with `manager` (supervisor) or `cashier` roles SHALL NOT access team management.

#### Scenario: Owner elevates to manage staff

- **WHEN** the owner opens team management on a tablet that holds no cloud session
- **THEN** the system asks for owner login, performs operations with the resulting short-lived session, and clears that session when leaving team management.

#### Scenario: Non-owner denied

- **WHEN** a staff member with role `cashier` or `manager` attempts to open team management
- **THEN** the system shows "Akses ditolak" and performs no staff operations.

### Requirement: Add Karyawan

The system SHALL let the owner create a staff member with nama and role only — the owner never invents a PIN for someone else.

- Nama: 1-100 characters, used for display everywhere (login list, receipts, order history).
- Role: `cashier` (Kasir) or `manager` (Supervisor) only — owner-role staff cannot be created from the team page.
- The created row SHALL have no PIN (`belum aktif`); the staff member sets their own PIN at device join or tablet activation.
- An invite code SHALL be generated so the owner can share it for the staff member's personal device.

#### Scenario: Owner creates a kasir

- **WHEN** the owner submits nama "Sinta Rahmawati" and role Kasir
- **THEN** the system creates an active PIN-less staff row, generates an invite code, and the new row syncs to all devices of the merchant.

### Requirement: Tablet Activation for PIN-less Staff

The system SHALL let a staff member without a personal phone become active on the store tablet, authorized by an owner or supervisor PIN — the authorizer never learns the staff member's PIN.

- PIN-less staff SHALL appear on the tablet account selector marked "Belum aktif"; tapping one shows an activation prompt instead of a PIN entry.
- Activation SHALL require a correct PIN from an active `owner` or `manager` (supervisor) staff row, verified locally against synced rows (offline-capable), mirroring the order-cancel approval gate.
- After authorization, the staff member SHALL set their own PIN (entry plus confirmation), hashed on-device, written to the local staff row, and synced — the authorizer only vouches.
- A wrong authorizer PIN SHALL count toward the login attempt limit and grant nothing.
- The same gate SHALL serve PIN recovery: "Lupa PIN?" on the tablet PIN pad leads to the same authorization-then-new-PIN flow.

#### Scenario: Kasir activates on the store tablet

- **WHEN** a new kasir taps their "Belum aktif" account and a supervisor enters their PIN
- **THEN** the tablet hands over to the kasir to set a new PIN (entry plus confirmation), then starts their session — the supervisor's PIN is never used as the kasir's credential.

#### Scenario: Wrong authorizer PIN

- **WHEN** the entered owner/supervisor PIN matches no active owner or supervisor row
- **THEN** the system shows an error, stays on the authorization step, and the account remains PIN-less.

#### Scenario: Forgotten PIN recovery

- **WHEN** a staff member with a PIN taps "Lupa PIN?" and a supervisor enters their PIN
- **THEN** the staff member sets a new PIN and logs in with it; their old PIN stops authenticating after sync.

### Requirement: Invite Code Generation from Team Page

The system SHALL let the owner generate and regenerate a per-staff invite code from the team page.

- The code SHALL be shown immediately after generation with its expiry, and the owner shares it themselves (e.g., via WhatsApp).
- Regenerating SHALL invalidate the previously outstanding code for that staff member.
- The team page SHALL indicate whether a staff member already has a device bound.

#### Scenario: Owner generates a code

- **WHEN** the owner taps "Buat Kode Undangan" for a staff member
- **THEN** the system displays a fresh 8-character code with its 24-hour expiry for the owner to share.

#### Scenario: Regeneration supersedes

- **WHEN** the owner generates a new code for a staff member with an outstanding code
- **THEN** the old code stops working and only the new code can bind a device.

### Requirement: Edit, Reset PIN, and Deactivate Staff

The system SHALL let the owner edit staff details, reset a PIN to a new final one, and deactivate staff.

- Editable fields: nama, role (kasir/supervisor only).
- A PIN reset SHALL store a new hashed PIN as the member's final PIN — there is no temporary-PIN concept and no forced change; the owner hands the new PIN over deliberately (e.g., for a phone-less karyawan).
- Deactivation SHALL soft-delete the row (`isActive = false`), removing it from tablet login lists on all devices after sync.

#### Scenario: Owner resets a forgotten PIN remotely

- **WHEN** the owner resets a staff member's PIN from the team page
- **THEN** the staff row gets the new hashed PIN immediately (final, no change flag), and that staff member can log in with it once their device syncs.

#### Scenario: Deactivated staff disappears from login

- **WHEN** the owner deactivates a staff member and devices sync
- **THEN** the staff row no longer appears on any tablet's login list and their PIN stops authenticating.
