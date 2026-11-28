# DentSync

DentSync is a browser-based prototype for managing a dental clinic. It is
built with HTML, CSS, and JavaScript. It saves data in the current browser and
does not need a backend or database.

> **Demo only:** Use sample data, not real patient information. Data is not
> encrypted or automatically backed up, and the role restrictions are not
> security protection.

## Run the app

From the project folder, start a local web server:

```powershell
py -m http.server 8000 --directory src
```

Open <http://localhost:8000>. If `py` is not available, use
`python -m http.server 8000 --directory src`. Running on localhost enables
password hashing and offline app-shell caching.

## Demo accounts

Choose the matching role on the login screen:

| Role | Email | Password |
|---|---|---|
| Dentist / Owner | `owner@dentsync.local` | `DentSyncOwner!2026` |
| Business Partner / Secretary | `secretary@dentsync.local` | `DentSyncSecretary!2026` |
| Dental Assistant | `assistant@dentsync.local` | `DentSyncAssistant!2026` |

These public demo accounts are stored in the app code. Do not use them for
real accounts. The owner can add local users and reset their passwords in
Settings. Password-reset help tells users to contact the owner; it does not
send email.

## What works

- **Accounts and roles:** Sign in, restore a local session, and use role-based
  screens. The owner can add users and reset passwords.
- **Patients:** Search, check for possible duplicates, create and edit records,
  and view medical details, treatments, and notes according to role.
- **Calendar:** View the week, day, or month; create and update appointments;
  set appointment buffers and prevent conflicts. Appointment statuses have
  distinct colors, and pending appointments show an orange notification count.
- **Billing:** Track treatments, discounts, payments, and balances. Payments
  are applied to the oldest outstanding treatment first. Receipts use the
  browser's print dialog.
- **Local data:** Save records in the browser, export or import a backup, and
  restore a recovery snapshot. CSV/JSON chart imports can be checked before
  adding records.
- **Offline mode:** The app shell can be cached, but records are read-only
  while offline.

The app includes clearly marked sample records for demonstrations. All
records in the browser are local to that browser and are not shared between
devices.

## Automated tests

The Playwright browser tests use synthetic accounts and records. They cover
sign-in, account management, patient records, billing, appointments, assistant
screen restrictions, backups, notification and appointment status styling,
offline write blocking, quota errors, and malformed saved data.

Install dependencies and Chromium, then run the tests:

```powershell
npm ci
npx playwright install chromium
npm test
```

Use Node.js 20 or newer. GitHub Actions also runs the tests on pushes and pull
requests. These tests do not replace manual accessibility, device, or clinic
acceptance testing.

## Current limitations and next steps

- This is a prototype, not a production clinical system. There is no backend,
  shared database, cloud sync, or server-side account security.
- Browser data is not encrypted at rest. Manual backups are available, but
  they are not automatic or secure cloud backups.
- Role restrictions only control the interface; someone with browser access
  can inspect or change local data.
- Offline mode does not support editing or syncing changes.
- Confirm offline caching, blocked-storage recovery, accessibility, and
  responsive behavior across desktop and mobile browsers.
- Complete security/privacy reviews and clinic-user acceptance testing before
  any real clinical data is considered.
- Cloud hosting, migrations, and sync-failure recovery require future backend
  work.

## Project progress

The patient, calendar, billing, backup, chart-import, and role-based interface
workflows are implemented. Button labels use consistent capitalization, and
the notification bell and appointment statuses have clear colors. The
automated browser suite has 10 passing tests and runs in GitHub Actions.
Backend, security, full device/accessibility testing, and clinic acceptance
work remain.
