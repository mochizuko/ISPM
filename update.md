# DentSync project update

## Current status

DentSync is a working front-end prototype. It runs in a browser and saves
records on that device. It does not have a backend or shared database.

## Completed

- Login with three roles: Dentist / Owner, Business Partner / Secretary, and
  Dental Assistant.
- Patient search, duplicate checks, patient records, and editable details.
- Week, day, and month calendar views with appointment conflict checks and
  configurable buffers.
- Treatment and payment records, discounts, balances, and printable receipts.
- Local data export/import, recovery snapshots, and CSV/JSON chart-import
  checks.
- Consistent button capitalization, distinct appointment status colors, and
  a teal notification bell with an orange count badge.
- Playwright browser tests for important user workflows, with a GitHub Actions
  check. The current suite passes all 10 tests, including notification and
  appointment status styling checks.
- Fixed a backup-import form issue found while testing.

## Still to do

- Check offline app caching and how the app handles blocked browser storage.
- Test accessibility and layouts on desktop, tablet, and phone, including
  current iOS Safari and Android Chrome.
- Run clinic-user acceptance testing and security/privacy reviews.
- Build backend services before adding shared data, cloud sync, migrations, or
  sync-failure recovery.

## Important

This is a demo, not a production dental system. Do not enter real patient
information. Role restrictions run in the browser and do not protect stored
data from someone with access to the device.

For setup and test instructions, see [README.md](README.md).
