# Spec Delta: merchants-outlets

## MODIFIED Requirements

### Requirement: R8: Register Creation

The system SHALL allow creation of registers scoped to an outlet.

#### Scenario: Create a register without pairing codes

- **WHEN** an authenticated user with outlet ownership calls `POST /api/registers/create` with `outletId` and `name` (1-100 chars)
- **THEN** the system SHALL verify outlet ownership via the user's merchant membership
- **AND** create the register with a random `shortId` and no pairing code
- **AND** return the created register

## ADDED Requirements

### Requirement: Device Outlet Context

The system SHALL let any bound device resolve its working outlet and register with only its device token — registers are plumbing (receipt/shift bookkeeping), never a permission.

- `POST /api/devices/context` (device token required) SHALL resolve the outlet in this order: an explicit switcher target (validated against the device's merchant, HTTP 403 on mismatch), the staff row's outlet, the merchant's first active outlet.
- The register SHALL be the outlet's first active register, created on demand as "Register 1" — the device never shows a register picker.
- The response SHALL carry the outlet (id, merchantId, name, timezone) and register (id, outletId, name, shortId) so the device can bind its working context without a cloud session.

#### Scenario: A freshly joined karyawan phone binds its working context

- **WHEN** a staff-bound device calls the context endpoint with no explicit outlet
- **THEN** the server resolves the karyawan's staff row outlet (or the merchant's first outlet) and returns it with the outlet's register auto-bound, creating "Register 1" when none exists.

#### Scenario: Owner switches to another outlet

- **WHEN** an owner or supervisor device requests the context endpoint with another outlet of the same merchant
- **THEN** the server returns that outlet with its register auto-bound and the device rebinding is full operation — the switch changes context only, and existing role permissions decide what the role may do there.

#### Scenario: Cross-merchant outlet target refused

- **WHEN** a device requests an outlet belonging to a different merchant
- **THEN** the server returns HTTP 403 and changes nothing.

### Requirement: Multi-Outlet Switching

The system SHALL let owners and supervisors operate any of the merchant's outlets from one device, while cashiers stay on the outlet recorded on their staff row.

- The home page SHALL expose an outlet switcher for owner and supervisor sessions only, and only when the merchant has more than one active outlet.
- Switching SHALL rebind the device's outlet/register context via the context endpoint, run the new outlet's startup handshake, and refresh outlet-scoped data before the home page re-renders on it.
- A cashier device SHALL NOT see the switcher; their working outlet follows their staff row.

#### Scenario: Owner operates a second outlet from their phone

- **WHEN** an owner switches outlets on a device with several merchant outlets
- **THEN** the home page, drawer, and reports re-anchor to the chosen outlet with full operation — the store tablet and a personal phone behave identically.

#### Scenario: Single-outlet merchant sees no switcher

- **WHEN** the merchant has only one active outlet
- **THEN** the switcher is hidden regardless of role.

## REMOVED Requirements

### Requirement: R11: Register Pairing (Device Pairing)

**Reason**: Pairing codes are replaced by device tokens minted through owner-exchange registration (owner logs in once, picks outlet and register, and the session is exchanged for a device token). Holding a shared secret code no longer has a role now that device registration is owner-mediated and worker devices bind via staff invite codes.

**Migration**: Register a device through the new setup flow (see the `device-auth` capability). The `registers/pair` endpoint is removed and the pairing columns are dropped from both the API and local schemas by migration; registers keep their `shortId`.
