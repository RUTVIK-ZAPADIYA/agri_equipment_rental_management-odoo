# Team registration

Choose **Register** at the bottom of the login form. Registration uses the same SMTP settings and OTP controls as sign-in; no new environment variables are required.

## Workflow

1. Enter your full name, email, password, and matching confirmation. Passwords use the same 12–72 character / 72 UTF-8 byte policy as internal accounts.
2. Choose **Register and send code** and verify the six-digit code from your registration email. Resend is available after the configured cooldown.
3. Email verification creates an **inactive Staff account** marked **Pending Approval**. It does not sign you in or grant ERP access.
4. An owner opens **Team members**, finds the pending account, chooses **Edit**, enables **Account active**, and saves. The registration status becomes **Approved**. Only the owner may assign a different role.
5. Sign in with the registered email/password, then verify the normal sign-in OTP. Logout and session restoration work as for other internal accounts.

Farmers remain customer records. This flow requests internal team access and does not automatically associate or convert a farmer into an application user.

## API

| Method / path                               | Payload                                        | Result                                                                          |
| ------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------------------------------- |
| POST `/api/v1/auth/register`                | `name`, `email`, `password`, `confirmPassword` | 202; registration `challengeId`, expiry and resend time; no account/session yet |
| POST `/api/v1/auth/verify-registration`     | `challengeId`, `otp`                           | 201; email verified, inactive account awaiting owner approval                   |
| POST `/api/v1/auth/resend-registration-otp` | `challengeId`                                  | 200; replacement challenge and code after cooldown                              |
| PATCH `/api/v1/users/:id` (owner only)      | `active: true`                                 | Approves and activates an email-verified registration                           |

All mutation requests require the configured `Origin`. Registration payloads cannot supply `role`, `active`, or `registrationStatus`. Duplicate addresses, including inactive accounts, are rejected; registration never overwrites an existing account.

## Storage and verification

An expiring `RegistrationRequest` record holds the name, normalized email, bcrypt password hash, challenge digest, OTP HMAC, attempts, and resend controls. No User is created before email verification. Consumed requests erase their temporary password/code hashes and expire through TTL cleanup after 24 hours. Login and registration challenges are separate and cannot be substituted for each other.

Expiry, maximum attempts, cooldown, and account email caps follow the sign-in controls. Resends rotate the challenge and retain the chosen password. Verification creates the pending user and its audit entry within a MongoDB transaction where supported. Missing/failed SMTP delivery creates no application account and no session.

Tests exercise SMTP delivery, validation, duplicate emails, privilege-field rejection, expiry, replay, resend, attempt locks, concurrent verification, owner approval, and approved sign-in/logout. Desktop and mobile browser checks cover the complete flow. See [email setup](email-otp.md) for real SMTP configuration.
