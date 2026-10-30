# Dashboard Specification Delta

## ADDED Requirements

### Requirement: Home Menu Laporan Entry

The home menu SHALL include a Laporan entry that opens the dedicated reports screen at `/laporan`.

#### Scenario: Laporan entry points to the reports screen

- **WHEN** the home menu renders
- **THEN** the "Laporan" row SHALL link to `/laporan` (previously it linked to `/transactions`)
