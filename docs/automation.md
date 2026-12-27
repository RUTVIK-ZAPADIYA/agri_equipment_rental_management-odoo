# Automation

AgriDesk places rental requests, assigns operators, sends messages and prepares bills by itself, and hands a case to a person when a decision or a fact is missing. The code is in `server/src/modules/automation`.

It needs a MongoDB replica set, which `npm run dev` provides by itself. On a standalone server a warning is logged at startup and people do every step.

It works in the background and has no menu entry. The Owner can open its page at `/automation` and its rules at `/automation/settings`. What needs a person appears where the work is done: requests under **Bookings**, new times on the **Dispatch** board.

## Before switching it on

Automation is **on** by default. New requests are confirmed, and email is sent to real addresses, as soon as the server runs on a replica set with SMTP configured. Check these first:

1. **Rental services**: give each service its equipment categories. If a tractor is listed with other equipment, one of each is reserved together. Otherwise any one of the listed machines is used. Tools go out without an operator. The API accepts `implementCategories` and `withOperator` for exceptions.
2. **Operators**: add an employee record for each operator and link the account, or the operator sees no duties.
3. **Villages**: enter coordinates or the distance. Unknown distances use a fixed travel time.
4. **Farmers**: an email address and language. Farmers without an address have to be called.
5. **Automation rules** (Owner only): working day, travel speed, limits, reminders, message wording.

Bookings made before automation was installed are not touched. A manager can add one with **Find a free machine** in the booking.

## From request to payment

1. Staff save a request, or a registered farmer confirms one from the website link. The server records the time of arrival.
2. The next queue pass reserves machines and an operator and confirms the booking, or keeps it waiting with a reason and the next free time.
3. The operator is told at once and acknowledges the duty. An unanswered duty is escalated to managers.
4. The operator starts, records progress and photographs, and completes the job.
5. The farmer confirms the measurement in the farmer portal or through a private link.
6. The bill is issued if nothing needs a second look. Work recorded late, work that differs too much from the booking, and jobs marked for verification wait for a manager. No bill is made from unconfirmed measurements, and there is no GST.
7. Staff record the payment after receiving it. Automation never marks anything as paid; it only sends the receipt and reminders.

## Queue and choice of resources

The queue is ordered by arrival time on the server. Booking priority does not change it. Only a manager can move a request to the front, and the reason is recorded.

A machine is possible when it belongs to the right category, is available, has no repair, disruption or overlapping reservation, and can travel there in time and reach its next job. An operator must also be active, not absent and within the daily hours. Among the possible ones, the rules choose the machine with the fewest engine hours or the shortest travel, and the operator with the least planned work or the shortest travel.

With **Strict order of arrival** a younger request never takes time that an older one is waiting for. This can leave a machine idle; switch it off to fill such gaps.

### Why nothing is booked twice

- One allocation pass runs at a time, held by a lease in the database, also with several servers.
- Each reservation is a transaction that writes the machine and operator records and repeats every check inside it. Two reservations for one resource conflict, and the loser runs again against the new state.
- Manual allocation uses the same function, `operations/reservations.js`, so people and automation cannot collide.
- If anything fails, the whole reservation rolls back and the request keeps its place.

## When a plan breaks

Breakdowns, recorded absence, rain and late jobs are compared with the reservations of the coming hours.

- Another machine or operator at the **same time** is used automatically and the farmer keeps the appointment.
- A **new time** becomes a proposal above the schedule board under **Dispatch & operators**. Nothing moves until a manager accepts it, unless the Owner changed that rule.
- If nothing fits, managers are told.

Rain is recorded by a person with **Stop field work for rain** under **Dispatch & operators**. No weather service is connected.

## Messages

Messages are written in the same transaction as the change and sent afterwards, so a mail failure never undoes a booking. Failed attempts are repeated with growing pauses. When the attempts are used up, the message is listed under **Automation → Messages** and can be sent again.

Farmers get email in English or Hindi. The team gets in-app notifications, updated live through `/automation/stream`, and email copies with a line in Hindi. The Owner can switch off each message and channel and rewrite the farmer texts.

Email is delivered at least once: if the server stops between sending a message and recording it, that message is sent again.

## Tracing a decision

**Automation → Decisions** lists what was decided, why, for which record and which machines and operators were compared. The application offers no way to change or delete these entries. Changes made by people are in the audit trail as before.

## Permissions

| Permission          | Starts with    | Allows                                       |
| ------------------- | -------------- | -------------------------------------------- |
| `bookings:read`     | Manager, Staff | The queue and the automation of one booking  |
| `dispatch:write`    | Manager        | Proposals, absence, rain, reassigning, moves |
| `automation:read`   | Manager        | Decisions, messages and internal steps       |
| `automation:retry`  | Manager        | Sending or running failed ones again         |
| `automation:manage` | Owner          | The rules                                    |

The Owner holds all of them.

## How it is built

| File                                                   | Purpose                                                       |
| ------------------------------------------------------ | ------------------------------------------------------------- |
| `eventDispatcher.js`, `workflowManager.js`             | Events stored with the change, and what follows from each     |
| `automationEngine.js`                                  | Timers: events, email, the schedule, reminders and summaries  |
| `allocationEngine.js`, `availabilityCalendar.js`       | Queue, checks, choice and next free time                      |
| `schedulingEngine.js`, `commands.js`                   | Repairing plans, proposals and manual changes                 |
| `notificationEngine.js`, `messages.js`, `templates.js` | Message texts, preferences and delivery                       |
| `reminderEngine.js`, `reportEngine.js`                 | Duty, payment, tool and service reminders; periodic summaries |
| `retryManager.js`, `auditManager.js`, `settings.js`    | Leases and retries, decision records, validated rules         |
| `stream.js`                                            | Live in-app notifications                                     |

Every timer reads the current state, so a restart or a repeated event changes nothing twice. There is no extra queue server: the collections `AutomationEvent` and `Delivery` are the queues.

Behind a reverse proxy, switch off response buffering and allow long connections for `/api/v1/automation/stream`. Without them the pages still refresh by themselves, only later.
