# AgriDesk — Agri Equipment Rental Management

A functional Phase 1 MERN ERP for an agricultural equipment rental business. The workspace contains a React/Vite client and a modular Express/Mongoose API. MongoDB is the only application database.

## Run locally

Prerequisites: Node 22.12+ or Node 24.7+ and a running MongoDB instance. Node 24.6.0 has an ESM test-loading issue; a project-local Node 24 runtime is included in development dependencies. `npm` scripts use that runtime after installation.

```powershell
npm.cmd install
npm.cmd run setup
npm.cmd run dev
```

Open **http://127.0.0.1:5173**. Sign in with your internal email and password, then verify the code sent to that email. Configure SMTP in the generated, Git-ignored [`server/.env`](server/.env) first; see [email OTP setup](docs/email-otp.md). Use a real `SEED_OWNER_EMAIL` that you control. Setup generates random secrets; there is no shared default password. It seeds the owner, eight equipment categories, and the four requested service rates. It does not create fake farmers, bookings, revenue, or payments. Running setup again preserves existing credentials and rates and adds missing email settings.

If your MongoDB uses another URI, edit `server/.env` before running `npm.cmd run seed`. Start MongoDB separately; application startup fails clearly when the database is unavailable.

Use `127.0.0.1` consistently. Cookie authentication and mutation Origin checks expect `CLIENT_ORIGIN` to match the frontend origin exactly. Vite proxies `/api` to `127.0.0.1:5000`.

### Sample data

Run `npm.cmd run seed:demo` from the project root after setup to populate the local development database. Sample bookings, invoices, payments and expenses count toward dashboard totals. Booking and invoice numbers start with `DEMO-`. Demo users are disabled, so sign in with your existing account.

Running the command again skips existing sample records. MongoDB automatically removes the expired sample verification records after one day.

## Workflows

1. Register villages, travel distances, and the **local** acres-per-bigha conversion if known.
2. Add farmers and associate them with villages. Farmers are customers and do not gain application accounts.
3. Register each farmer’s fields in acres, or convert bigha using the selected village’s factor.
4. Register equipment, purchase details, category, operating status, location, and engine hours.
5. Configure rental services. Changes to rate or unit require a reason and produce a new historical rate version.
6. Open a rental service profile and choose **Create booking**. Owners/managers may negotiate group pricing by supplying a group reference and reason. Each booking snapshots its rate, unit, and rate version.
7. Open farmer profiles for fields, bookings, payments, invoices, and outstanding balance. Equipment profiles show maintenance history; field profiles show job/booking history.
8. Owners manage team accounts and roles. The dashboard reads live database aggregates and recent audit activity.

## Validation

```powershell
npm.cmd test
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
- [API usage](docs/api.md)
- [Email OTP configuration and login/logout workflow](docs/email-otp.md)
- [Register from the login page and approve team access](docs/registration.md)
- [Phase 1 completion report and Phase 2 scope](docs/phase-1-report.md)

## Scope

The user-approved scope is the pasted Phase 1 requirements. No source PDF was supplied. Phase 1 implements authentication, dashboard, user management, farmers, villages, fields, equipment, and rental services, plus basic booking creation to support negotiated pricing and historical rate snapshots.

All 24 requested Mongoose models exist as the domain foundation. Full scheduling, job execution, invoicing/payment posting, deposits, fuel, inventory, maintenance work orders, expenses, advanced reporting, and event-driven notification creation are Phase 2 workflows. Their operational pages and write APIs are not presented as completed. Existing financial/job/maintenance data is surfaced through read-only histories and dashboard aggregates.

Production requires an HTTPS reverse proxy, the built client, a MongoDB replica set or sharded cluster, real environment secrets, backups, and operational monitoring. Cloudinary uploads require the three Cloudinary environment values; the API returns a clear 503 until configured. Development standalone MongoDB supports Phase 1, with reduced multi-document atomicity as documented.
