# AgriDesk — Agri Equipment Rental Management

A MERN ERP for an agricultural equipment rental business. The workspace contains a React/Vite client and a modular Express/Mongoose API. MongoDB is the only application database.

## Run locally

Prerequisites: Node 22.12+ or Node 24.7+ and a running MongoDB instance. Node 24.6.0 has an ESM test-loading issue; a project-local Node 24 runtime is included in development dependencies. `npm` scripts use that runtime after installation.

```powershell
npm.cmd install
npm.cmd run setup
npm.cmd run dev
```

Allocation, billing and stock need database transactions, which a standalone MongoDB refuses. When `MONGODB_URI` points to a standalone server on this computer, `npm run dev` therefore starts its own replica set on port 27029 with the data in `server/.local-data`. The first start copies every record from the configured database. After that the copy is the working database, and the original is only a backup that no longer changes. A replica set or Atlas address in `MONGODB_URI` is used directly. See the [operating guide](docs/operations.md) for workflows, financial conventions and deployment.

Open **http://127.0.0.1:5173**. Sign in with your internal email and password, then verify the code sent to that email. Configure SMTP in the generated, Git-ignored [`server/.env`](server/.env) first; see [email OTP setup](docs/email-otp.md). Use a real `SEED_OWNER_EMAIL` that you control. Setup generates random secrets; there is no shared default password. It seeds the owner, eight equipment categories, and the four requested service rates. It does not create fake farmers, bookings, revenue, or payments. Running setup again preserves existing credentials and rates and adds missing email settings.

If your MongoDB uses another URI, edit `server/.env` before running `npm.cmd run seed`. Start MongoDB separately; application startup fails clearly when the database is unavailable.

Use `127.0.0.1` consistently. Cookie authentication and mutation Origin checks expect `CLIENT_ORIGIN` to match the frontend origin exactly. Vite proxies `/api` to `127.0.0.1:5000` during development.

### Sample data

`npm.cmd run seed:demo` fills an empty local database with 250 linked records: villages, farmers, fields, employees, machines, spare parts, repairs and a year of bookings, plus the jobs, bills, payments, stock movements, attendance and expenses that belong to them. It uses the same database as `npm.cmd run dev` and needs the owner account from `npm.cmd run seed`.

`npm.cmd run seed:demo:replace` first **removes all current business records**, including your own, and then adds the same data. Back up the database before you run it. Real sign-in accounts, the four standard rental services and their rates, settings, the audit trail and the automation history stay.

The people are invented. Their email addresses cannot receive mail, their phone numbers are not valid Indian mobile numbers, and nobody knows their passwords, so sign in with your own account. While the invented manager is active, alerts for managers go to that account instead of the owner.

## Workflows

1. Register villages, travel distances, and the **local** acres-per-bigha conversion if known.
2. Add farmers and associate them with villages. Farmers are customers, not team members. They can use the [farmer portal](docs/portals.md#farmer-portal) at `/farmer`.
3. Add each farmer’s fields on the farmer’s page. Enter acres, or bigha with the village’s factor.
4. Register equipment, purchase details, category, operating status, location, and engine hours.
5. Configure rental services. Every service is charged by the hour. A changed rate needs a reason and starts a new rate version.
6. Open a rental service profile and choose **Create booking**. Owners/managers may negotiate group pricing by supplying a group reference and reason. Each booking keeps its agreed rate and rate version.
7. Open farmer profiles for fields, bookings, payments, invoices, and outstanding balance. Equipment profiles show maintenance history. The field work of a booking is shown and recorded in that booking.
8. Bills can be downloaded as PDF, are emailed to the farmer, and can be [paid online](docs/operations.md#bills-and-online-payment).
9. Owners manage team accounts, roles and individual permissions. Each role signs in to its own [portal](docs/portals.md); operators can work offline.
10. On a MongoDB replica set, requests are confirmed, allocated, announced and billed [automatically](docs/automation.md). It is on by default and sends real email, so read that page before the first start. The dashboard reads live database aggregates and recent audit activity.

## Validation

```powershell
npm.cmd test
npm.cmd run test:client
npm.cmd run test:replica
npm.cmd run lint
npm.cmd run build
npm.cmd run format:check
npm.cmd audit
```

`npm test` uses a newly named `agri_test_*` database on local MongoDB and drops only that isolated database afterward. For another deployment, set `AGRI_TEST_MONGODB_URI` to a dedicated test database whose name starts with `agri_test_`. Never point it at an application database.

`test:replica` launches an isolated, temporary single-node replica set, runs the same suite plus rollback verification, and shuts it down. It requires `mongod` (`C:\Program Files\MongoDB\Server\8.0\bin\mongod.exe` by default on Windows). Set `MONGOD_BINARY` for another location. It does not modify the running MongoDB service.

## API and architecture

- API: `http://127.0.0.1:5000/api/v1`
- Swagger UI: `http://127.0.0.1:5000/api/docs`
- OpenAPI JSON: `http://127.0.0.1:5000/api/v1/openapi.json`
- Database health: `http://127.0.0.1:5000/api/health`
- [Architecture, schemas, permissions, and production operation](docs/architecture.md)
- [Employee portals, permissions and offline work](docs/portals.md)
- [Automation: queue, allocation, messages and rules](docs/automation.md)
- [API usage](docs/api.md)
- [Workspace design system and shared components](docs/design-system.md)
- [Public website, tractor animation and content replacement](docs/website.md)
- [Email OTP configuration and login/logout workflow](docs/email-otp.md)
- [Farmers create their own account; the owner enrolls the team](docs/registration.md)
- [Historical Phase 1 report](docs/phase-1-report.md)
