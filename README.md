# AgriDesk — Agri Equipment Rental Management

A MERN ERP for an agricultural equipment rental business. The workspace contains a React/Vite client and a modular Express/Mongoose API. MongoDB is the only application database.

## Run locally

Prerequisites: Node 22.12+ or Node 24.7+ and a running MongoDB instance. Node 24.6.0 has an ESM test-loading issue; a project-local Node 24 runtime is included in development dependencies. `npm` scripts use that runtime after installation.

```powershell
npm.cmd install
npm.cmd run dev:replica
```

The local replica command uses a persistent, separate database on port 27028 in `server/.local-replica`. It seeds the catalog and owner from the local environment. It leaves the MongoDB service on port 27017 alone. For an existing replica set or Atlas deployment, configure `MONGODB_URI`, run `npm.cmd run setup` and use `npm.cmd run dev`. Operations that post transactions require a replica set. See the [operating guide](docs/operations.md) for workflows, financial conventions and deployment.

Open **http://127.0.0.1:5174** for the local replica or **http://127.0.0.1:5173** for standard development. Sign in with your internal email and password, then verify the code sent to that email. Configure SMTP in the generated, Git-ignored [`server/.env`](server/.env) first; see [email OTP setup](docs/email-otp.md). Use a real `SEED_OWNER_EMAIL` that you control. Setup generates random secrets; there is no shared default password. It seeds the owner, eight equipment categories, and the four requested service rates. It does not create fake farmers, bookings, revenue, or payments. Running setup again preserves existing credentials and rates and adds missing email settings.

If your MongoDB uses another URI, edit `server/.env` before running `npm.cmd run seed`. Start MongoDB separately; application startup fails clearly when the database is unavailable.

Use `127.0.0.1` consistently. Cookie authentication and mutation Origin checks expect `CLIENT_ORIGIN` to match the frontend origin exactly. Vite proxies `/api` to `127.0.0.1:5000` during standard development. The replica launcher uses port 5001 for the API and 5174 for Vite.

### Sample data

The demo script fills every collection with linked sample records. It uses `server/.env` and its configured database. Run `npm.cmd run seed:demo` from the project root after setup to populate the local development database. Sample bookings, invoices, payments and expenses count toward dashboard totals. Booking and invoice numbers start with `DEMO-`. Demo users are disabled, so sign in with your existing account.

Running the command again skips existing sample records. It never changes your own records. MongoDB automatically removes the expired sample verification records after one day.

To fill the replica database used by `dev:replica`, keep it running and set `$env:MONGODB_URI='mongodb://127.0.0.1:27028/agri_rental?replicaSet=agriDev'` before the command.

## Workflows

1. Register villages, travel distances, and the **local** acres-per-bigha conversion if known.
2. Add farmers and associate them with villages. Farmers are customers and do not gain application accounts.
3. Register each farmer’s fields in acres, or convert bigha using the selected village’s factor.
4. Register equipment, purchase details, category, operating status, location, and engine hours.
5. Configure rental services. Changes to rate or unit require a reason and produce a new historical rate version.
6. Open a rental service profile and choose **Create booking**. Owners/managers may negotiate group pricing by supplying a group reference and reason. Each booking snapshots its rate, unit, and rate version.
7. Open farmer profiles for fields, bookings, payments, invoices, and outstanding balance. Equipment profiles show maintenance history; field profiles show job/booking history.
8. Owners manage team accounts, roles and individual permissions. Each role signs in to its own [portal](docs/portals.md); operators can work offline.
9. On a MongoDB replica set, requests are confirmed, allocated, announced and billed [automatically](docs/automation.md). It is on by default and sends real email, so read that page before the first start. The dashboard reads live database aggregates and recent audit activity.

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
- [Register from the login page and approve team access](docs/registration.md)
- [Historical Phase 1 report](docs/phase-1-report.md)
