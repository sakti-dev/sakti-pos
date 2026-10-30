# Spec Delta: orders

## MODIFIED Requirements

### Requirement: R6: Order Status

The system SHALL assign each order a status of either `completed` or `cancelled`.

#### Scenario: Checkout creates completed order

- **WHEN** an order is created via checkout
- **THEN** the system SHALL set the status to `completed`.

#### Scenario: Manager or owner cancels directly

- **WHEN** a manager or owner cancels an order
- **THEN** the system SHALL update the order status to `cancelled`, record the cancelling staff, set `is_synced = false`, and enqueue a sync outbox entry (operation: `update`).

#### Scenario: Cashier cancels with supervisor approval

- **WHEN** a cashier taps cancel on an order and a supervisor's or owner's 6-digit PIN is entered from an active `manager` or `owner` row
- **THEN** the order SHALL be cancelled, recording both the cancelling cashier and the approving staff member, and the cancellation syncs with that attribution.

#### Scenario: Cancel without valid approval

- **WHEN** the approval PIN is invalid, belongs to no active manager/owner, or the dialog is dismissed
- **THEN** the order SHALL remain `completed` and nothing is enqueued.
