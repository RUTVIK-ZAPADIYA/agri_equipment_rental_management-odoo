# Architecture and operation

## Repository analysis

At the start of implementation the workspace had Git metadata and no application source, package manifest, database configuration, frontend, or backend. The original tracked `1.txy` was already deleted in the working tree; it was not restored or overwritten. Node 24.6.0 and a local MongoDB 8 service were available. The source PDF was absent; the user explicitly approved using the pasted Phase 1 requirements.

## Modular monolith

```text
client/src/
  components/       Reusable ERP controls and shadcn-style Radix UI primitives
  hooks/            Cancelable Axios queries
  layouts/          Workspace layout (see design-system.md)
  navigation/       Sidebar groups, breadcrumbs source and quick actions
  modules/          Typed-by-configuration resource definitions and form fields
  modules/landing/  Public website (see website.md)
  pages/            Login, dashboard, CRUD lists, profiles, bookings
  services/         Axios client with HTTP-only cookie credentials
  store/            Zustand session, toasts and per-browser preferences
  styles/           Design tokens and shared styles
  utils/            Currency/date formatting and class utilities
server/src/
  config/           Validated environment, MongoDB/transactions, permissions, OpenAPI
  middleware/       Session, origin, authorization, request IDs, injection guard, errors
  models/           Domain schemas, constraints, references, indexes
  modules/auth/     Authentication service and HTTP handlers
  modules/resources/Resource model map, service, controller, and routes
  modules/bookings/ Booking validation and immutable rate snapshot service
  modules/dashboard/Live aggregate query service
  modules/users/    Individual permissions, employee links and account activity
  modules/automation/ Queue, allocation, messages, reminders (see automation.md)
  modules/public/   Website catalogue and rental requests without sign-in
  modules/portals/  One read endpoint per role dashboard
  services/         Audit logging
  validators/       Strict Zod resource and query contracts
  routes/           API composition and integration endpoints
```

The six Phase 1 master-data resources share a configurable CRUD module instead of copying services and controllers. HTTP controllers validate contracts and format responses; services perform business rules, reference checks, persistence, transactions, and audit writes. Domain schemas are centralized to avoid circular model imports. No microservices or additional application databases are introduced.

## Database collections

Every model has Mongoose timestamps and strict schemas. ObjectId references connect entities.

| Area                           | Models                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------ |
| Identity                       | User, Employee                                                                       |
| Customers and land             | Farmer, Village, Field                                                               |
| Fleet and pricing              | EquipmentCategory, Equipment, RentalService, RentalRate                              |
| Booking and execution          | Booking, MachineAssignment, OperatorAssignment, Job, JobMeasurement                  |
| Operations                     | FuelRecord, MaintenanceRecord, SparePart, InventoryTransaction, PartRequest, Task    |
| Finance                        | Invoice, Payment, Deposit, Expense                                                   |
| Communication and traceability | Notification, AuditLog, SyncOperation                                                |
| Automation                     | Settings, Event, Run, Delivery, Lease, Disruption, RescheduleProposal, PublicRequest |

User email, equipment code/registration, category name, booking/invoice numbers, part SKU, and payment idempotency keys have unique indexes. Villages have a partial unique name/district/state index; fields have a partial unique farmer/identifier index; services have a partial unique name index; rate history has a unique service/version index. Additional indexes support customer histories, scheduling lookups, status lists, and audit/notification ordering. Startup waits for model/index initialization.

Farmers, villages, fields, equipment, services, users, employees, and parts support soft deletion. Exposed master-data reads exclude deleted records. Linked active records prevent unsafe deactivation. Historical references are retained. Categories are seeded reference data, not a separate category management workflow.

Money is stored as safe integer **INR paise**, never floating-point rupees. Inputs and schemas reject fractional paise. UI inputs convert decimal rupees at the API boundary. Field areas are always acres. Conversion is `areaBigha × village.acresPerBigha`; no default bigha factor exists. Farmers can own fields in different villages.

RentalRate is append-only through the API. Each Booking copies `agreedRatePaise`, `rateUnit`, and `rateVersion`. Changes to standard rates never recalculate prior bookings. Negotiated group rates require owner/manager permission, a group reference, and a reason. Creating a booking does not reserve machines. The [automatic queue](automation.md) or a dispatcher locks the chosen resources when the booking is allocated.

## Master data permissions

See [operations](operations.md) for additional role permissions.

| Role     | Access                                                                                |
| -------- | ------------------------------------------------------------------------------------- |
| Owner    | All modules and internal user management                                              |
| Manager  | All master-data reads/writes and archiving; pricing; bookings; read team directory    |
| Staff    | Customer/village/field reads/writes; equipment/service reads; standard-price bookings |
| Operator | None. Own jobs carry the farmer, field and machine details they need                  |
| Mechanic | Equipment reads                                                                       |

These are the starting permissions of each role. The owner can add or withdraw permissions for one person; see [employee portals](portals.md).

UI route/action visibility follows the same permissions, and the server independently checks every protected endpoint. Farmers do not become users. Owners create, activate and manage internal accounts. Public registration verifies an email before creating an inactive Staff account pending owner approval. An owner cannot deactivate their own account or remove their own owner role. See [registration workflow](registration.md).

## Authentication and security

Login requires password validation followed by a single-use email OTP before a session cookie is issued. The separate `LoginChallenge` authentication collection stores only token/code digests, enforces expiry/attempt limits and resend caps, and uses TTL cleanup. Nodemailer delivers through authenticated TLS SMTP. See [email OTP configuration and workflow](email-otp.md). All 24 original business models remain in place.

- bcrypt cost 12; passwords must contain 12–72 characters and at most 72 UTF-8 bytes.
- HS256 JWTs have a fixed issuer/audience, expiry, and per-user token version.
- Tokens exist only in HTTP-only, SameSite Strict cookies; no JWT is stored in Zustand persistence, localStorage, URLs, or API JSON.
- Production uses Secure `__Host-agri_session` cookies. Development uses `agri_session` over local HTTP.
- Every authenticated request reloads active user state. Password, role, status changes, deactivation, and logout invalidate existing tokens. Logout revokes all sessions for that user.
- Mutating API requests require `Origin` to equal `CLIENT_ORIGIN`, protecting cookie-authenticated mutations against CSRF. Command-line clients must provide this header too.
- Helmet headers, allowlisted credentialed CORS, API rate limits, stricter failed-login limits, request size limits, strict Zod contracts, allowlisted query fields, escaped regex searches, and rejection of MongoDB operators protect API boundaries.
- Cloudinary credentials stay on the server. Multer restricts images to 5 MB, accepted MIME types, and recognized binary signatures. Cloudinary reprocesses accepted images.
- Critical changes and login/logout write audit entries without credentials. Errors contain a request ID; internal errors are logged server-side and redacted in responses.

## Transactions and concurrency

On replica sets/sharded clusters, create/update/deactivate master records, append rate history, create bookings, and their audit entries run inside MongoDB transactions. Updates use `updatedAt` conditions to reject concurrent modifications encountered within a request. Production startup refuses standalone MongoDB.

Standalone development supports master data and basic bookings. Commands in the operations module require a transaction-capable deployment. See [operations](operations.md) for transaction boundaries, resource locks and settlement rules.

## Deployment

1. Install a supported Node runtime and MongoDB replica set; provision least-privilege database credentials, backups, and a restore drill.
2. Set `NODE_ENV=production`, `MONGODB_URI`, a random `JWT_SECRET`, `CLIENT_ORIGIN=https://your-domain`, port, and optional Cloudinary credentials through a secret manager. Seed the initial owner once with secure credentials.
3. Run lint, tests, replica tests, audit, and the frontend production build.
4. Serve `client/dist` over HTTPS with SPA history fallback. Proxy `/api` to `127.0.0.1:5000`; preserve host and Origin. Frontend and API should share the same public origin. Run `npm start` under a process supervisor.
5. Restrict direct access to MongoDB/API, monitor `/api/health`, errors, audit growth, and backups. Configure edge request limits. The API trusts loopback proxies for client addresses; the local reverse proxy must overwrite forwarded client-address headers. The built-in rate limiter is process-local and is intended for a single API process; use an edge limiter when scaling.

No deployment, publication, Git commit, or remote push is performed by setup scripts. No live business data is generated by tests or seed.
