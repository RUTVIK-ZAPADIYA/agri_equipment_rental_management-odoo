# Email OTP login and logout

Login now requires **password + a six-digit email OTP** for every internal role. Password-only login is no longer supported. Farmers remain customers; OTPs are sent only to a registered, active internal user’s email address.

New team members can choose **Register** on the login page, verify their email, and wait for owner approval. Registration uses its own verification code and creates no active session. See [registration and approval](registration.md).

## Configure email

The existing `server/.env` has been extended with missing email settings without overwriting any existing values or secrets. New installations get these values from `npm run setup`. A complete reference is in `server/.env.example`.

```dotenv
# Required: your provider's authenticated SMTP endpoint and allowed sender
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM_EMAIL=
SMTP_FROM_NAME=AgriDesk

# Optional bounded controls; these are the defaults
OTP_EXPIRES_MINUTES=5
OTP_RESEND_SECONDS=60
OTP_MAX_ATTEMPTS=5
```

Set `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM_EMAIL` to real values. `SMTP_FROM_EMAIL` must be an email address authorized by your provider. Use an SMTP credential or app password where your provider requires one. Keep credentials only in server-side environment configuration.

For port **587**, use `SMTP_SECURE=false`: the application requires a STARTTLS upgrade before authenticating. For implicit TLS on port **465**, use `SMTP_SECURE=true`. TLS certificate verification remains enabled. See the [Nodemailer SMTP configuration](https://nodemailer.com/smtp).

The SMTP sender and login recipient are independent. The code is delivered to the email stored on the user account. The seed address `owner@example.com` is a placeholder and cannot receive your codes. For the initial real owner, set `SEED_OWNER_EMAIL` to an address you control, keep/set a strong `SEED_OWNER_PASSWORD`, and run `npm.cmd run seed`. If that address is new, seed creates a new owner; it preserves existing accounts and credentials. Existing owners can edit team email addresses in the team management screen.

After editing `.env`, restart the backend. Check connection/authentication with:

```powershell
npm.cmd run email:verify
npm.cmd run dev
```

The verification command does not send email and cannot prove sender acceptance or inbox delivery. If SMTP is missing or delivery fails, login returns a clear 503 and creates no session. There is no console OTP, fixed code, password-only fallback, or development login bypass.

## Browser workflow

1. Enter your internal account’s email and password; choose **Send verification code**.
2. Open the email sent to that address. Check spam if necessary.
3. Enter the six-digit code and choose **Verify and sign in**. The server creates an HTTP-only session cookie only at this point.
4. If needed, choose **Resend code** once its countdown finishes. Use the newest email; resending invalidates the previous verification request. Choose **Back to sign in** to use another account or restart.
5. Refreshing the authenticated page restores the session via `/auth/me`. An expired/revoked session returns you to sign-in.
6. **Sign out** revokes all sessions for that user and clears the browser cookie. Logout is safe to retry with missing, expired, or revoked cookies. A successfully verified user can sign in again immediately, subject to the account email cap and IP rate limits.

Verification progress is kept only in memory. Refreshing before verification restarts the password step; the per-account resend cooldown still applies.

## API workflow

All mutations require the configured `Origin` header. No JWT or OTP is returned in JSON.

```text
POST /api/v1/auth/login
{ "email": "registered@example.com", "password": "your password" }
→ { success: true, data: { requiresOtp: true, challengeId, expiresAt, resendAvailableAt, message } }

POST /api/v1/auth/verify-otp
{ "challengeId": "value from login", "otp": "six digits from email" }
→ { success: true, data: { user, permissions } } + HTTP-only cookie

POST /api/v1/auth/resend-otp
{ "challengeId": "current challenge" }
→ replacement challengeId, expiresAt, resendAvailableAt

GET /api/v1/auth/me
POST /api/v1/auth/logout
```

Wrong codes return 422, exhausted attempts/cooldowns/send caps return 429, and expired/used/invalidated challenges return 410. An account change can invalidate a pending challenge; restart sign-in in that case. Session cookies use the existing SameSite Strict policy and are Secure in production.

## Storage and controls

`LoginChallenge` is a separate authentication collection alongside the original 24 business models. It stores a digest of the random challenge token and an HMAC of the code scoped to that token. Raw codes and passwords are never stored in it or logged. The HMAC is keyed by the server JWT secret with a separate OTP context; no additional email/OTP secret is needed.

Codes expire after five minutes by default. There are five attempts by default, a 60-second resend cooldown, and a cap of five emails per account in a 15-minute window. Password verification must be repeated after 15 minutes regardless of resends. MongoDB atomically reserves attempts, rotates challenges, and consumes codes; concurrent correct submissions can create only one session. TTL cleanup removes challenge metadata after 24 hours; expiry checks do not depend on TTL timing.

Changing email, password, role, active state, or deleting a user invalidates pending challenges through the current account state/token version. The same changes revoke existing sessions. Email delivery failures mark the challenge unusable and erase its code digest. Password and OTP endpoints also have IP rate limits.

## Verification

The automated API suite uses Nodemailer against a private loopback SMTP sink. It verifies actual SMTP delivery, not an email-provider mock, without sending mail outside the machine. Tests cover expiry, wrong attempts, replay, concurrent consumption, resend rotation/cooldown, account caps, account changes, missing configuration, delivery failures, session restoration, logout and every Phase 1 CRUD resource. Real provider/inbox delivery requires your SMTP credentials and a real registered user address.
