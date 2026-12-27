# Rental operations

## Local setup and deployment

`npm.cmd run dev` works with any database in `server/.env`. A replica set or Atlas is used directly. For a standalone MongoDB on this computer, `server/scripts/dev.js` starts a private replica set on 127.0.0.1 port 27029 and copies the records into `server/.local-data` on the first start. The original database is only read. `npm.cmd run seed`, `npm.cmd run seed:demo` and `npm.cmd run seed:demo:add` use the same working database. Back up `server/.local-data` while the server is stopped; it is Git-ignored. To start again from the original database, stop the server and move that folder away.

The launcher uses the newest installed `mongod` on Windows, or `MONGOD_BINARY`. `LOCAL_DATA_PORT` and `LOCAL_DATA_DIR` change the port and folder. `node server/scripts/dev.js --check` prepares the database and stops.

At every start the server completes records from earlier versions: the time a booking was requested, the approval of older accounts, which equipment of a service is an implement, employee records for operators and mechanics, and hourly rates for services once charged by area or day. It logs what it changed and finds nothing the second time. Configure SMTP and the owner email before first use.

For deployment, provision a transaction-capable MongoDB cluster with backups. Configure `NODE_ENV=production`, `MONGODB_URI`, `JWT_SECRET`, the HTTPS `CLIENT_ORIGIN`, and SMTP and Cloudinary settings through the deployment environment. Run `npm ci`, `npm run build`, seed the owner and catalog once with `npm run seed`, then use `npm start`. The Express process serves the built client with SPA fallback and binds to loopback. Route the public HTTPS origin through a local reverse proxy to port 5000 or the configured `PORT`. Check `/api/health` and test a real email and photo upload on the deployment. Review existing duplicate UPI references, employee account links, and job invoice references before introducing the new unique indexes.

## Hourly charging

Every machine and tool is charged by the hour. Machines use the difference between the engine-hour readings. Tools use the time between check-out and return, in started hours.

Services priced earlier by acre or day were converted once, at the first start: an acre rate is multiplied by the acres the service covers per hour, a day rate is divided by 24. Open bookings were converted with the same agreed total. Finished work, work in progress and existing bills keep the unit they were agreed in. Check the converted rates under **Rental services**.

## Bills and online payment

A bill opens under **Billing & payments**. **Download PDF** saves it, **Email invoice** sends it with the PDF attached, and **Copy payment link** gives a private page on which the farmer sees and pays the bill. New bills are emailed by themselves when automation is on and the farmer has an address. The company name, address, GSTIN and bank details on them come from **Settings → Company details**.

To accept online payment with Razorpay:

1. Copy the key ID and secret from the Razorpay dashboard into `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in `server/.env`. Test keys start with `rzp_test_` and take no real money.
2. Choose a long random `RAZORPAY_WEBHOOK_SECRET`. In Razorpay add a webhook to `https://<your server>/api/v1/payments/razorpay/webhook` with the same secret and the events `payment.captured`, `payment.authorized` and `order.paid`.
3. Restart the server.

A bill is marked as paid only after the server has checked the signature and the payment with Razorpay. The webhook covers farmers who close the page too early; it needs a public address. Without it, a payment is found when the bill is opened again. A payment that no longer fits the bill, for example a second one, is kept for the office to review and is not refunded automatically. Without keys the **Pay online** button is hidden.

Links in email start with `CLIENT_ORIGIN`, so farmers can open them only when that is a public address.

## Roles and workflows

This describes the steps as people do them. With [automation](automation.md) running, confirming, allocating, reminding and most billing happen without a click; every step remains available by hand.

- Each role works in its own portal; see [employee portals](portals.md) for access, offline work and approvals. Owner manages users and handles accounts. Owner and Manager can configure prices, assign employees, dispatch equipment, verify operational records and run reports. Managers see operational reports; financial ones need the accounts permission.
- Staff can create and manage bookings at standard prices, record cash and UPI receipts, handle tools, and send reminders. Operators and mechanics see work linked to their own active employee profile. An employee can also be recorded without a user account for office-managed work.
- Add employees under **Dispatch**. Choose the corresponding active team account for operators and mechanics who need to sign in. Set the hourly wage here or under **Accounts & payroll**.
- Open a rental service and choose **Create booking**. A shared group reference links individual farmer bookings for group work. Each farmer retains an individual booking and bill. Rates, units, discounts and rate versions are captured at booking. Choose a season, source and priority. The booking calendar uses the browser’s local dates. **Details** shows status actions and history. Release existing assignments before cancelling or rescheduling. Enter the reason, including rain delays.
- Use the dispatch queue in **Bookings** for confirmed, unallocated work. Lower priority numbers come first. Enter travel minutes from the preceding location before choosing equipment and an operator. Availability includes that time. A second implement is optional. Service categories define the eligible equipment. The server writes each equipment and employee record in the same transaction as its interval checks, assignments and scheduled job. Touching interval endpoints are permitted. Overrunning work blocks a new start on the same machine or operator. Cancelling an allocated booking that has not started frees its machine and operator in the same step.
- Open the booking during the scheduled window. Record the initial meter reading, photographs during work, the final reading and fuel. **Work to check** under **Bookings** lists work that waits for approval. Share the generated one-day confirmation link with the farmer. Generating another link replaces the earlier one. Anyone holding the link can enter a representative name and attest to the measurement. It records the name and timestamp without an independent identity check. Confirmation consumes the link and posts the invoice in one transaction. A job that requires verification is invoiced only after a manager approves it. Attachments require Cloudinary and accept JPEG, PNG and WebP up to 5 MB each.
- **Billing & payments** shows invoices and separate receipts. Engine-hour differences determine charges; tools are charged by started hour. Calculations use millionths of the billing unit and round once to integer paise. Discounts are capped at the base rental subtotal. GST is zero by project specification. A receipt has a unique retry key. The invoice update serializes concurrent payments and rejects overpayment. UPI also requires a unique transaction reference. Posting records a collection that took place externally. **Create follow-up** creates an internal notification. **Email reminder** sends the outstanding balance and the bill to the farmer at most once per hour per invoice.
- For tool rentals use **Check out tool** on a confirmed tool booking. Record deposit and condition, add condition photographs before closing the return, and enter any assessed late fee or damage. Late charges require an overdue rental. Return charges are invoiced, the deposit covers charges up to its value, and staff record the remainder as refunded. The base rental and any uncovered charges remain payable. Damage takes the tool out of service.
- **Fuel & inventory** tracks diesel fills and operator or job references. Stock receipts update weighted average unit cost. Usage is charged to equipment at that cost and prevents negative stock. Low stock triggers an internal alert. **Maintenance** lists planned work and services due by date or meter. Release reservations before starting repairs. Breakdowns begin downtime immediately. Enter repair costs excluding parts already taken from stock.
- **Accounts & payroll** calculates wages from attendance minutes and the hourly rate on the date of entry. A separate wage action records disbursement once. Enter EMIs, other spending and subsidies as separate entries. Fuel, repairs, purchases and wages flow into totals automatically. Held deposits and subsidies are separate from rental receipts.
- **Reports** uses inclusive Indian calendar dates. Receipts use payment date, booking counts use scheduled start, and balances show the current unpaid amount for invoices issued in the selected period. Season groups use the booking label. Fleet utilization is verified engine hours divided by the full hours in the period. Machine margin uses invoiced amounts less fuel fills, repairs, consumed stock and directly recorded operating costs. It excludes loan payments and unallocated wages. Dashboard utilization uses the current share of machines in use. CSV exports include every row of the selected report.

## API and checks

All paths below are relative to `/api/v1`. Use the existing HTTP-only session cookie and send the configured Origin on every mutation. See `/api/docs` for operation payloads.

- POST `/auth/forgot-password` takes email. POST `/auth/reset-password` takes challengeId (returned by the first call), otp, password and confirmPassword.
- POST `/bookings/:id/transition` accepts confirm, cancel and reschedule. GET `/bookings` supports farmer, status, season, from, to and queue.
- GET `/operations/available` takes booking, travelMinutes and kind (operator or equipment). POST `/operations/allocate` rechecks availability inside the transaction.
- POST `/operations/jobs/:id/confirmation-link` returns a token. Public POST `/field-confirmation/preview` and `/field-confirmation/confirm` use the token in the body. Confirm also requires name and accepted set to true.
- POST `/operations/jobs/:id/photos` and `/operations/deposits/:id/photos` take one multipart image field. POST `/operations/emailReminder` takes invoice.
- GET `/operations/reports` takes report (revenue, bookings, farmers, operators or machines), period (day, week, month or season), from and to in YYYY-MM-DD format. GET `/operations/summary` returns financial totals.

Run `npm run test:replica` for transactional workflows and concurrency tests, `npm run test:client` for form interactions, and `npm test` for standalone compatibility. Test mail goes to a loopback SMTP sink. Dashboards refresh when a notification arrives, and every minute while visible. SMS and WhatsApp are currently request-source labels or manual sharing channels. Automated delivery through them requires a selected provider and account.
