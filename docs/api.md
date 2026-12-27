# API usage

Base: `/api/v1`. Interactive contracts are served at `/api/docs`; the full OpenAPI document is at `/api/v1/openapi.json`.

## Envelopes

```json
{
  "success": true,
  "data": {
    "items": [],
    "pagination": { "page": 1, "limit": 15, "total": 0, "pages": 1 }
  }
}
```

```json
{
  "success": false,
  "error": {
    "message": "Please check the form fields.",
    "details": [{ "field": "name", "message": "This field is required." }],
    "requestId": "request-uuid"
  }
}
```

Creation returns 201; reads, updates, deactivation and logout return 200. Invalid input returns 422 (malicious operator keys/malformed JSON: 400), missing authentication 401, insufficient permission/disallowed origin 403, missing record 404, duplicates/relationship conflicts 409, oversized uploads 413, rate limits 429, and unavailable image integration 503.

## Endpoints

| Endpoint                       | Methods            | Behavior                                                                                     |
| ------------------------------ | ------------------ | -------------------------------------------------------------------------------------------- |
| `/auth/login`                  | POST               | Validate password, email OTP, return challenge; no session yet                               |
| `/auth/verify-otp`             | POST               | Verify single-use code and set the HTTP-only cookie                                          |
| `/auth/resend-otp`             | POST               | Send replacement code after the cooldown                                                     |
| `/auth/me`                     | GET                | Current user and permissions                                                                 |
| `/auth/logout`                 | POST               | Revoke sessions and clear cookie                                                             |
| `/users`                       | GET, POST          | Team directory / owner-only account creation                                                 |
| `/users/:id`                   | GET, PATCH, DELETE | Read/update/deactivate account                                                               |
| `/farmers`                     | GET, POST          | Search, village filter, paginate / create                                                    |
| `/villages`                    | GET, POST          | Search and paginate / create                                                                 |
| `/fields`                      | GET, POST          | Search, farmer/village filters, paginate / create                                            |
| `/equipment`                   | GET, POST          | Search, category/status filters, paginate / create                                           |
| `/rental-services`             | GET, POST          | Search, active filter, paginate / create                                                     |
| `/<resource>/:id`              | GET, PATCH, DELETE | Read / update / guarded soft deactivation                                                    |
| `/<resource>/:id/history`      | GET                | Related histories for the five non-user resources                                            |
| `/equipment-categories`        | GET                | Seeded category reference list                                                               |
| `/equipment/:id/image`         | POST               | Multipart `image` field to Cloudinary                                                        |
| `/dashboard`                   | GET                | Live statistics, six-month payment trend, fleet status, upcoming bookings and audit activity |
| `/bookings`                    | GET, POST          | Paginated reads / standard or negotiated-rate booking creation                               |
| `/attention`                   | GET                | Counts of waiting work, limited to what the user may do                                      |
| `/notifications`               | GET                | Current user’s latest 30 notifications                                                       |
| `/notifications/:id/read`      | PATCH              | Mark own notification as read                                                                |
| `/notifications/read-all`      | POST               | Mark all own notifications as read                                                           |
| `/push/key`                    | GET                | Public key for push notifications, or null while they are off                                |
| `/push/devices`                | POST               | Register the caller's browser for push notifications                                         |
| `/users/:id/permissions`       | PUT                | Permissions added to (`grants`) or withdrawn from (`revokes`) the role                       |
| `/users/:id/activity`          | GET                | Recent actions of one account; needs `audit:read`                                            |
| `/portal/<role>`               | GET                | Dashboard data of the manager, staff, operator or mechanic portal                            |
| `/portal/engine-hours`         | GET                | Meter readings of one machine (`equipment`)                                                  |
| `/automation/queue`            | GET                | Waiting requests in order, and those that need a decision                                    |
| `/automation/overview`         | GET                | State and counts; needs `automation:read`                                                    |
| `/automation/bookings/:id`     | GET                | Decisions, duties and emails of one booking                                                  |
| `/automation/settings`         | GET, PUT           | Rules with their version / replace them (`automation:manage`)                                |
| `/automation/stream`           | GET                | Server-sent events: the caller's new notifications                                           |
| `/automation/<kind>/:id/retry` | POST               | Run a failed one of `events` or `deliveries` again                                           |
| `/public/requests`             | POST               | Website request; `/preview` and `/confirm` take the emailed token                            |
| `/users/me`                    | PATCH              | Own profile: name, phone, bio, address and similar                                           |
| `/users/me/photo`              | POST, DELETE       | Own picture as multipart `image`; `GET /users/:id/photo` returns it                          |
| `/business`                    | GET, PUT           | Company details on bills; changing them needs `accounts:write`                               |
| `/operations/invoices/:id/pdf` | GET                | The bill as PDF; `/link` returns its private payment page                                    |
| `/operations/emailInvoice`     | POST               | Email a bill with its PDF                                                                    |
| `/public/bills/<step>`         | POST               | `view`, `pdf`, `pay` and `paid` for the farmer; all take the `token` of the link             |
| `/farmer/auth/<step>`          | POST               | `code`, `verify` or `link` sign a farmer in; `logout` ends the sessions                      |
| `/farmer/<view>`               | GET                | `me`, `home`, `services`, `bookings`, `bookings/:id`, `bills`: only the farmer's own records |
| `/farmer/bookings`             | POST               | Request a machine; `/:id/cancel` and `/:id/confirm-work` act on an own booking               |
| `/farmer/messages`             | POST               | A message becomes an inquiry for the office                                                  |
| `/farmers/:id/portal-access`   | GET, POST, DELETE  | State, new sign-in link, sign out everywhere; needs `farmers:write`                          |
| `/payments/razorpay/webhook`   | POST               | Signed reports from Razorpay                                                                 |

Every `/operations/<command>` request and job photograph accepts an `X-Operation-Id` header with a UUID. Repeating a request with the same ID returns the first result instead of applying it again. See [employee portals](portals.md#working-without-a-connection).

Master-data list query parameters: `page` (default 1), `limit` (default 15, max 100), `search` (max 100 characters). Supported resource filters include `village`, `farmer`, `category`, `status`, and `active`. Lists of people can be limited to those who fit the next step: `/users?role=Operator` or `/users?can=tasks:work`, and `/operations/employees?jobTitle=Mechanic&active=true&unlinked=true`. Search is escaped literal matching, not user-controlled regular expressions. Lists are ordered by creation time and ID descending. History sections return at most 50 recent records; all outstanding invoices contribute to balance calculation regardless of the history display limit.

## Sign in from PowerShell

Use your configured owner credentials; never commit them in example scripts.

```powershell
$credentials = @{ email = 'owner@example.com'; password = '<password from server/.env>' } | ConvertTo-Json
$headers = @{ Origin = 'http://127.0.0.1:5173' }
$challenge = Invoke-RestMethod -Uri 'http://127.0.0.1:5000/api/v1/auth/login' -Method Post -Headers $headers -ContentType 'application/json' -Body $credentials -SessionVariable agriSession
$code = Read-Host 'Enter the six-digit code from your email'
$verification = @{ challengeId = $challenge.data.challengeId; otp = $code } | ConvertTo-Json
Invoke-RestMethod -Uri 'http://127.0.0.1:5000/api/v1/auth/verify-otp' -Method Post -Headers $headers -ContentType 'application/json' -Body $verification -WebSession $agriSession
Invoke-RestMethod -Uri 'http://127.0.0.1:5000/api/v1/farmers?page=1&limit=15' -WebSession $agriSession
```

## Payload examples

Village:

```json
{
  "name": "Rampur",
  "district": "Anand",
  "state": "Gujarat",
  "distanceKm": 12.5,
  "acresPerBigha": 0.4
}
```

The conversion above is an example configuration, not a claim about any region’s standard bigha size. Use a verified local value.

Field (provide one of `areaAcres` or `areaBigha`):

```json
{
  "identifier": "PLOT-01",
  "farmer": "<farmer ObjectId>",
  "village": "<village ObjectId>",
  "areaAcres": 2.5
}
```

Rate change (owner/manager):

```json
{ "currentRatePaise": 110000, "rateReason": "New season operating costs" }
```

Group booking (owner/manager, dates must be in the future):

```json
{
  "farmer": "<farmer ObjectId>",
  "field": "<optional owned field ObjectId>",
  "service": "<service ObjectId>",
  "startAt": "2027-06-10T09:00:00+05:30",
  "endAt": "2027-06-10T11:00:00+05:30",
  "quantity": 2,
  "negotiatedRatePaise": 90000,
  "groupReference": "Village collective",
  "pricingReason": "Group agreement"
}
```

Omit `negotiatedRatePaise`, `groupReference`, and `pricingReason` to use the current standard price. The caller cannot supply or overwrite persisted `agreedRatePaise`, `rateUnit`, `rateVersion`, booking number, or creator. Confirm the booking and allocate equipment through the [operations API](operations.md).
