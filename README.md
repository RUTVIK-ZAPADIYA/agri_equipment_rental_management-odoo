<div align="center">

<p><img src="docs/images/banner.webp" alt="AgriDesk: farm machinery rental, from request to receipt" width="100%"></p>

![React 19](https://img.shields.io/badge/React-19-123d2a?style=for-the-badge&logo=react&logoColor=bef476)
![Vite 7](https://img.shields.io/badge/Vite-7-123d2a?style=for-the-badge&logo=vite&logoColor=bef476)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind-4-123d2a?style=for-the-badge&logo=tailwindcss&logoColor=bef476)
![Express 5](https://img.shields.io/badge/Express-5-123d2a?style=for-the-badge&logo=express&logoColor=bef476)
![MongoDB](https://img.shields.io/badge/MongoDB-replica_set-123d2a?style=for-the-badge&logo=mongodb&logoColor=bef476)
![Node.js 22.12+](https://img.shields.io/badge/Node.js-22.12+-123d2a?style=for-the-badge&logo=nodedotjs&logoColor=bef476)

**[Features](#features)** &nbsp;·&nbsp; **[Portals](#six-portals)** &nbsp;·&nbsp; **[Screenshots](#screenshots)** &nbsp;·&nbsp; **[Quick start](#quick-start)** &nbsp;·&nbsp; **[Architecture](#architecture)** &nbsp;·&nbsp; **[Documentation](#documentation)**

</div>

<br>

AgriDesk runs an agricultural equipment rental business. Farmers ask for a tractor, seed drill, combine harvester or small tool. AgriDesk finds a free machine and operator, follows the job in the field, bills the measured hours and records the payment.

It is one web application with a public website, a workspace for the office, and phone portals for operators and farmers.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-dark.webp">
  <img src="docs/images/dashboard-light.webp" alt="Owner dashboard with outstanding bills, work that needs attention, today's bookings and revenue" width="100%">
</picture>

## Features

| Area                      | What it covers                                                                                                      |
| :------------------------ | :------------------------------------------------------------------------------------------------------------------ |
| **Bookings**              | Requests from the website, phone, WhatsApp, walk-ins and the farmer portal, with a calendar and group pricing       |
| **Automatic allocation**  | Serves requests in order of arrival and reserves a machine and operator, allowing for travel time                   |
| **Dispatch board**        | Day and week schedule of machines and operators, with replanning for breakdowns, absence, rain and delays           |
| **Field work**            | Engine-hour readings, photographs, diesel, and the farmer's own confirmation of the hours                           |
| **Billing**               | PDF bills by email, cash and UPI receipts, optional online payment through Razorpay, and payment reminders          |
| **Fleet and maintenance** | Machine profiles with costs and earnings, breakdown reports, repairs, and services due by date or meter             |
| **Stock and tools**       | Spare parts with low-stock alerts, diesel, tool check-out and return, deposits and late fees                        |
| **Accounts and reports**  | Attendance and wages, expenses, and reports by day, week, month or season with CSV export                           |
| **Team and permissions**  | Six roles, permissions that can be adjusted for one person, and an audit trail                                      |
| **Public website**        | Live rates and availability, an equipment showroom, a coverage map, rental requests and an animated tractor opening |

## Six portals

Everyone uses the same application. After signing in, each person sees only what their role needs.

| Portal       | Address     | Made for                                                                |
| :----------- | :---------- | :---------------------------------------------------------------------- |
| **Owner**    | `/owner`    | The complete business, including money, team and automation rules       |
| **Manager**  | `/manager`  | Requests, dispatch, checking finished work, breakdowns and reports      |
| **Staff**    | `/staff`    | Farmers, requests, inquiries and collections on one page                |
| **Mechanic** | `/mechanic` | Breakdowns, own repairs, services due and spare parts                   |
| **Operator** | `/operator` | Own field jobs on a phone, recorded without a connection and sent later |
| **Farmer**   | `/farmer`   | Own bookings, bills and requests, in Hindi or English                   |

<p><img src="docs/images/phones.webp" alt="Operator portal with today's job and job list, and farmer portal in Hindi with bookings, machines and bills" width="100%"></p>

<table>
  <tr>
    <td width="33%"><img src="docs/images/portal-manager.webp" alt="Manager portal"></td>
    <td width="33%"><img src="docs/images/portal-staff.webp" alt="Staff portal"></td>
    <td width="33%"><img src="docs/images/portal-mechanic.webp" alt="Mechanic portal"></td>
  </tr>
  <tr>
    <td align="center"><b>Manager</b><br>Today's operations</td>
    <td align="center"><b>Staff</b><br>Requests and collections</td>
    <td align="center"><b>Mechanic</b><br>The workshop</td>
  </tr>
</table>

## From request to receipt

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 24, "rankSpacing": 26, "padding": 12}}}%%
flowchart LR
    A([Request]) --> B[Queue]
    B --> C[Machine and<br/>operator]
    C --> D[Field<br/>work]
    D --> E[Farmer<br/>confirms]
    E --> H[Bill]
    E -. if needed .-> G[Manager<br/>checks]
    G --> H
    H --> I([Payment])

    classDef ends fill:#bef476,stroke:#123d2a,color:#123d2a
    classDef step fill:#123d2a,stroke:#5fa877,color:#ffffff
    class A,I ends
    class B,C,D,E,G,H step
```

- **Every rental is charged by the hour.** Machines use the engine-hour meter. Tools use the time between check-out and return.
- **An agreed price stays agreed.** Each booking keeps its own rate, so a later price change never alters it.
- **Nothing is booked twice.** Automatic and manual allocation go through the same database transaction.
- **Unconfirmed work is never billed.** Work recorded late, or far from what was booked, waits for a manager.

Every step can also be done by hand. The rules are described in [automation](docs/automation.md).

## Screenshots

<table>
  <tr>
    <td colspan="2">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/images/dispatch-dark.webp">
        <img src="docs/images/dispatch-light.webp" alt="Dispatch board showing a week of bookings for each machine">
      </picture>
    </td>
  </tr>
  <tr><td colspan="2" align="center"><b>Dispatch board</b> · a week of work for every machine</td></tr>
  <tr>
    <td width="50%"><img src="docs/images/bookings.webp" alt="Booking list with status and allocation"></td>
    <td width="50%"><img src="docs/images/billing.webp" alt="Invoices with amounts and payment status"></td>
  </tr>
  <tr>
    <td align="center"><b>Bookings</b></td>
    <td align="center"><b>Billing and payments</b></td>
  </tr>
  <tr>
    <td><img src="docs/images/equipment.webp" alt="Equipment list with status, engine hours and location"></td>
    <td><img src="docs/images/maintenance.webp" alt="Repairs and services with mechanic and due date"></td>
  </tr>
  <tr>
    <td align="center"><b>Equipment</b></td>
    <td align="center"><b>Maintenance</b></td>
  </tr>
  <tr>
    <td><img src="docs/images/website.webp" alt="Public website with a tractor working in a green field"></td>
    <td><img src="docs/images/services.webp" alt="Services on the public website with hourly rates"></td>
  </tr>
  <tr>
    <td align="center"><b>Public website</b></td>
    <td align="center"><b>Services and rates</b></td>
  </tr>
</table>

<sub>All people and figures in these screenshots are invented <a href="#sample-data">sample data</a>. The farm pictures are <a href="docs/landing-assets.md">generated illustrations</a>.</sub>

## Quick start

You need:

- **Node.js** 22.12 or newer (except 24.6)
- **MongoDB** installed and running on this computer, or an Atlas address
- **An SMTP mailbox**, because every sign-in is confirmed with a code sent by email

**1. Install and prepare**

```bash
git clone https://github.com/RUTVIK-ZAPADIYA/agri_equipment_rental_management-odoo.git
cd agri_equipment_rental_management-odoo
npm install
npm run setup
```

If PowerShell blocks `npm`, write `npm.cmd` instead. Setup creates `server/.env` with random secrets and adds the equipment categories and rental services.

**2. Fill in `server/.env`**

```dotenv
SEED_OWNER_EMAIL=you@your-domain.com   # an inbox you can open
SMTP_HOST=smtp.your-provider.com
SMTP_USER=your-smtp-user
SMTP_PASS=your-smtp-password
SMTP_FROM_EMAIL=no-reply@your-domain.com
```

The owner's first password is already in that file as `SEED_OWNER_PASSWORD`.

**3. Create the owner and start**

```bash
npm run seed
npm run email:verify
npm run dev
```

Open **http://127.0.0.1:5173**, choose **ERP Login**, and enter the code from your email. Use `127.0.0.1`, not `localhost`: sign-in accepts only the configured address.

> [!WARNING]
> Automation is on by default. Once SMTP is configured, AgriDesk confirms new requests and sends email to real addresses by itself. Read [before switching it on](docs/automation.md#before-switching-it-on) before you enter real farmers.

> [!NOTE]
> Bookings, billing and stock use database transactions, which a standalone MongoDB does not support. `npm run dev` then starts its own replica set on port 27029, keeps its data in `server/.local-data`, and copies your existing records on the first start. After that, the copy is the working database.

<details>
<summary><b>First steps after signing in</b></summary>

<br>

1. Add **villages** with their distance and local acres-per-bigha value.
2. Add **farmers** and their fields.
3. Add **equipment** with category, status, location and engine hours.
4. Check the hourly rates and equipment categories under **Equipment → Rental services**.
5. Create accounts for the team under **Team → Enroll staff**.
6. Open a rental service and choose **Create booking**.

</details>

### Sample data

| Command                     | What it does                                                                         |
| :-------------------------- | :----------------------------------------------------------------------------------- |
| `npm run seed:demo`         | Fills an empty database                                                              |
| `npm run seed:demo:add`     | Adds the same data next to your records. Removes nothing and refuses to run twice    |
| `npm run seed:demo:replace` | **Deletes all current business records first.** Back up the database before using it |

This adds about 500 main records (farmers, fields, machines, bookings and more) and about 1,100 jobs, bills, payments and other entries that belong to them.

The people are invented. They cannot receive email and nobody knows their passwords, so sign in with your own account. While the invented manager is active, manager alerts go to that account instead of the owner.

## Configuration

All server settings are in `server/.env`, which Git ignores. [`server/.env.example`](server/.env.example) lists every one.

| Setting                                      | Needed for                                        | Notes                                                   |
| :------------------------------------------- | :------------------------------------------------ | :------------------------------------------------------ |
| `MONGODB_URI`, `JWT_SECRET`, `CLIENT_ORIGIN` | Running the application                           | Created by setup                                        |
| `SMTP_*`                                     | Sign-in codes, bills and messages                 | [Email setup](docs/email-otp.md)                        |
| `CLOUDINARY_*`                               | Equipment, job and profile photographs            | Optional                                                |
| `RAZORPAY_*`                                 | Online payment. Without keys the button is hidden | [Payments](docs/operations.md#bills-and-online-payment) |
| `VAPID_*`                                    | Job notifications on operators' phones            | Created by setup, or `npm run push:keys`                |
| `VITE_BUSINESS_*` in `client/.env.local`     | Phone, email and address on the public website    | Optional                                                |

## Architecture

```mermaid
flowchart TB
    subgraph Browser
        W[Public website]
        O[Office workspace]
        P[Operator and farmer portals]
    end
    subgraph Server[Express API]
        R[Sign-in and permissions] --> M[Bookings · Operations<br/>Billing · Resources]
        M <--> Q[Automation<br/>queue, rules, reminders]
    end
    W & O & P --> R
    M --> D[(MongoDB<br/>replica set)]
    Q --> D
    Q --> S[Email and web push]
    M --> X[Razorpay and Cloudinary<br/>optional]
```

| Layer        | Built with                                                                          |
| :----------- | :---------------------------------------------------------------------------------- |
| **Client**   | React 19, Vite 7, Tailwind CSS 4, Radix UI, Zustand, Recharts, Leaflet              |
| **Website**  | React Three Fiber, Three.js, GSAP and Framer Motion                                 |
| **Server**   | Node.js, Express 5, Mongoose 9, Zod, PDFKit, Nodemailer, Web Push                   |
| **Database** | MongoDB. It also holds the automation queue, so no separate queue service is needed |
| **Quality**  | Jest, Testing Library, Supertest, ESLint and Prettier                               |

```text
client/src/
  modules/landing/   Public website
  portals/           One portal per role
  pages/             Dashboards, lists, profiles and bookings
  components/        Shared forms, tables, charts and controls
  pwa/               Offline work and notifications for operators
server/src/
  modules/           Sign-in, bookings, operations, billing, automation, portals
  models/            Schemas, constraints and indexes
  config/            Environment, permissions, transactions and OpenAPI
  middleware/        Sessions, origin check, permissions and errors
docs/                Guides for each part
```

### Security

- Sign-in takes a password and a one-time code sent by email. Sessions are kept in HTTP-only cookies.
- The server checks permissions on every request, whatever the interface shows.
- Passwords are hashed with bcrypt. Sign-in attempts, codes and API requests are limited.
- Changes to important records are written to an audit trail that the application cannot edit.
- An online payment counts only after the server has checked it with Razorpay.

## Commands

| Command                                | Purpose                                                             |
| :------------------------------------- | :------------------------------------------------------------------ |
| `npm run dev`                          | Start the API and the website for development                       |
| `npm run build` then `npm start`       | Build and run the application; see [Going live](#going-live)        |
| `npm test`                             | Server tests on local MongoDB, in a temporary database              |
| `npm run test:replica`                 | Server tests including transactions, on their own temporary MongoDB |
| `npm run test:client`                  | Interface tests                                                     |
| `npm run lint`, `npm run format:check` | Code checks                                                         |

`test:replica` looks for MongoDB 8.0 in its usual Windows folder. Set `MONGOD_BINARY` to use another version or location.

With the API running, its documentation is at **http://127.0.0.1:5000/api/docs** and its health check at `/api/health`.

### Going live

Production needs a MongoDB replica set or Atlas, HTTPS, and `NODE_ENV=production`. The Express server also serves the built website and sits behind a reverse proxy. Follow the [deployment steps](docs/architecture.md#deployment).

## Documentation

| Guide                                  | Contents                                            |
| :------------------------------------- | :-------------------------------------------------- |
| [Operations](docs/operations.md)       | Workflows, billing rules, payments and deployment   |
| [Portals](docs/portals.md)             | Roles, permissions, farmer sign-in and offline work |
| [Automation](docs/automation.md)       | Queue, allocation, messages and rules               |
| [Architecture](docs/architecture.md)   | Data model, security and transactions               |
| [API](docs/api.md)                     | Endpoints, formats and errors                       |
| [Email and sign-in](docs/email-otp.md) | SMTP setup and one-time codes                       |
| [Accounts](docs/registration.md)       | Farmer registration and enrolling the team          |
| [Website](docs/website.md)             | Tractor animation and replacing pictures and texts  |
| [Design system](docs/design-system.md) | Colours, themes and shared components               |

<br>

<div align="center">
  <img src="client/public/agri/mark.svg" alt="" width="44">
  <br>
  <b>AgriDesk</b>
  <br>
  <sub>Moving agriculture forward.</sub>
</div>
