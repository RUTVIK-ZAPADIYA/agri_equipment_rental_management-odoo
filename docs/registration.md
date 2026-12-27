# Accounts: farmers register, the team is enrolled

Everyone who registers on the website becomes a **Farmer**. Accounts for staff, operators, mechanics and managers are made only by the owner, on **Team > Enroll staff**. Registration uses the same SMTP settings and OTP controls as sign-in.

## Enroll the team

1. Open **Team > Enroll staff** (permission `users:write`; only the owner has it at first).
2. Choose the role: Staff, Operator, Mechanic or Manager. **Farmer** is there for a customer who cannot register alone and needs a farmer record.
3. Enter the name, phone and email address. The phone is required for operators and mechanics, because their employee record is found or created with it. For staff and managers an employee record is optional; it is needed for attendance and wages.
4. A strong first password is filled in. Keep it or type another one.
5. After saving, copy the sign-in details and pass them on. The password is not shown again. The person can choose another one with **Forgot password?**.

The account works at once. Edit, deactivate and permissions stay under **Team members**. An additional owner is made by editing the role there.

## A farmer registers

1. Choose **Create an account** on the login page or the farmer sign-in page. Enter name, email, mobile number, village and password.
2. Enter the six-digit code from the email.
3. The account gets the role **Farmer**:

| Situation                                                                                               | Result                                                                                                               |
| ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| The email address belongs to exactly one farmer record without an account                               | The account opens that record. The farmer is signed in.                                                              |
| Neither the email address nor the phone number is known, and the village is in the list                 | A farmer record is created and the farmer is signed in. People who edit farmers get a notification.                  |
| The phone number belongs to a customer, the village is not in the list, or the email address is unclear | The account waits as **Pending Approval**. The office gets a task, and whoever manages accounts gets a notification. |

Only the email address is proven, so a phone number alone never opens a customer's bookings and bills. To approve a waiting account: check with the person, find or add the farmer, then open **Team members**, choose **Edit**, select the farmer record and tick **Account active**. If a team member registered by mistake, change the role there.

Someone who registers with a customer's phone number sees that the office has to check the account. It takes a verified email address for each attempt, and the attempts are limited.

Staff registrations that were already waiting before this change keep their role and still need approval.

## API

| Method / path                               | Payload                                                                                  | Result                                                                             |
| ------------------------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| POST `/api/v1/auth/register`                | `name`, `email`, `phone`, `village` (id) or `villageName`, `password`, `confirmPassword` | 202; registration `challengeId`, expiry and resend time; no account or session yet |
| POST `/api/v1/auth/verify-registration`     | `challengeId`, `otp`                                                                     | 201; `portal` and a farmer session, or `approvalRequired` without a session        |
| POST `/api/v1/auth/resend-registration-otp` | `challengeId`                                                                            | 200; replacement challenge and code after the cooldown                             |
| POST `/api/v1/users`                        | `name`, `email`, `password`, `role`, optional `phone`, `employee`, `farmer`              | 201; the enrolled account                                                          |
| PATCH `/api/v1/users/:id`                   | `active: true`, `farmer`                                                                 | Approves and activates a waiting farmer account                                    |

All mutation requests require the configured `Origin`. Registration cannot supply `role`, `active`, `farmer` or `registrationStatus`. An email address with an account, even an inactive one, is rejected; registration never overwrites an account.

## Storage and verification

An expiring `RegistrationRequest` holds the entered details, a bcrypt password hash, challenge digest, OTP HMAC, attempts and resend controls. No account or farmer exists before the email is verified. Consumed requests erase their password and code hashes and are removed after 24 hours. Login and registration challenges cannot replace each other.

Expiry, attempts, cooldown and email limits follow the sign-in controls. The farmer record, account, task and audit entries are saved together in a MongoDB transaction where supported.

`server/tests/registration.test.js` and `client/tests/enroll.test.jsx` cover these rules. See [email setup](email-otp.md) for SMTP.
