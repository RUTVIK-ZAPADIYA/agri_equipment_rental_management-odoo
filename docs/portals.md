# Employee portals

One application and one sign-in serve every internal role. After sign-in each role opens its own portal. Farmers do not have accounts.

| Role     | Address       | Made for                                                                     |
| -------- | ------------- | ---------------------------------------------------------------------------- |
| Owner    | `/owner/*`    | The complete workspace, unchanged                                            |
| Manager  | `/manager/*`  | Requests, dispatch, delays, verification, breakdowns and operational reports |
| Staff    | `/staff/*`    | Farmers, requests, inquiries and collections from one page                   |
| Operator | `/operator/*` | Own field jobs on a phone, with or without a connection                      |
| Mechanic | `/mechanic/*` | Breakdowns, own repairs, services due, engine hours and spare parts          |

Addresses from before the portals, such as `/bookings`, open inside the portal of whoever is signed in. An address that belongs to another portal shows **Access denied**. This is only convenience: the API checks every request.

## Permissions

`server/src/config/permissions.js` lists every permission and what each role starts with. The owner opens **Team members**, chooses a person and then **Permissions** to add or withdraw single permissions. Only the differences from the role are stored on the account. A change applies to the person's next request.

- The owner always has every permission.
- Someone given **Change permissions** can pass on only what they hold themselves, never to themselves or to an owner. The rights to manage accounts, change permissions and read the audit trail can be given by the owner only.
- A new role removes earlier individual changes and unlinks the employee record.

Default access that differs from earlier versions:

| Role     | No longer included                                                        |
| -------- | ------------------------------------------------------------------------- |
| Manager  | Accounts and payroll, the owner's financial dashboard and hourly wages    |
| Staff    | The financial dashboard, archiving farmers, villages and fields           |
| Operator | Lists of farmers, bookings and equipment. Their jobs carry what they need |
| Mechanic | Villages                                                                  |

## Accounts and employees

Operators and mechanics need an employee record before work can be assigned to them. An active operator or mechanic account gets one by itself: the unlinked record with the same phone number, or a new one. **Add team member** can also link a chosen one. An employee record is linked to one account at most. Like all operations, this needs a MongoDB replica set.

## From job to invoice

1. The [automatic queue](automation.md) or a manager allocates a machine and an operator. The operator acknowledges the duty and can report being on the way, also offline. Optional settings: an instruction, required photographs, and verification by the office.
2. The operator starts the job inside its booked time and enters engine hours, records progress and photographs, then completes it.
3. The farmer confirms with the one-day link.
4. Without verification the invoice is issued now. Otherwise the job is **Awaiting verification**: a manager approves it, which issues the invoice, or returns it with a note. The operator corrects a returned job and the farmer confirms again.

Work that reaches the server more than 15 minutes after it was recorded always needs verification. The person who did a job cannot verify it.

## Repairs

Anyone with **Report breakdowns** can report one. A mechanic accepts it, or a manager assigns it. The mechanic begins, records inspections and work, requests parts and completes the repair. Reported breakdowns need a manager's approval before the machine is available again. Stock changes only when the office issues a requested part.

## Working without a connection

The operator portal can be installed from the browser menu or from **Account**. It needs HTTPS (or `localhost`). Under `npm run dev` the service worker runs without stored files, so opening the portal offline needs a production build.

- Jobs are stored on the phone at every successful sync. API answers are not cached anywhere else.
- Every entry is written to IndexedDB first and then sent. Until the server accepts it, the portal shows **Saved on this device · not sent yet**.
- Entries are sent in order. Each has an operation ID (`X-Operation-Id`). The server stores that ID in the same transaction as the change, so a repeated send returns the first result. IDs are remembered for 90 days.
- A phone's clock may be wrong. The server uses only the time that passed between recording and sending. Entries older than seven days are refused.
- If the office changed a job in the meantime, the entry is refused and nothing is overwritten. The operator checks the job, then sends the entry again or discards it.
- Signing out removes the stored jobs but keeps unsent entries. They are sent when the same person signs in on that phone again.
- Sending happens when the portal is open and connected. Browsers with Background Sync (Chrome and Edge on Android) also send after it is closed. iPhones do not support this.

A session lasts at most `JWT_EXPIRES_IN` (12 hours at most). The operator can keep recording offline after that, but must sign in again before the entries are sent.

## Notifications and audit trail

A new job shows a banner in the operator portal until it is opened or put off. After **Turn on new job notifications**, the device also shows it while the portal is in the background or closed. The closed portal is reached by web push, which needs `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` in `server/.env` (`npm run push:keys` creates them), HTTPS (or `localhost`) and, on iPhones, the installed portal. A push is queued in the same transaction as the assignment and repeated after a failure for up to a day. Signing out, a new password or deactivation stops it for that person's devices.

Open pages receive new notifications live. Notifications are created from real events: new requests, assignments, instructions, delays, breakdowns, services due, part requests and approvals. Each API process checks for delayed jobs and services due every five minutes. Repeated checks do not create duplicates.

The audit trail (**Administration → Audit trail**) records the person, role, action, record, previous and new values, and time. Entries cannot be changed or removed through the application. A database administrator still can.
