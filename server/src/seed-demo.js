import { createHash, randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { connectDatabase } from './config/db.js';
import * as M from './models/index.js';
import * as A from './modules/automation/models.js';
import { FarmerAccess } from './modules/farmer/model.js';
import { Attendance } from './modules/operations/accounts.js';
import { seedCatalog } from './seed-catalog.js';

/**
 * Fills a local development database with about 550 believable records and the
 * jobs, bills and payments that belong to them. Nobody here exists: the email
 * addresses cannot receive mail and no Indian mobile number starts with 5.
 * With --add, everything already in the database stays and this comes on top.
 * With --replace, the previous business records are removed first.
 */
const replace = process.argv.includes('--replace');
const alongside = !replace && process.argv.includes('--add');
const minute = 60000;
const hour = 60 * minute;
const day = 24 * hour;
const india = 5.5 * hour;
const now = Date.now();
const midnight = Math.floor((now + india) / day) * day - india;
/** A clock time in India, some days from today. */
const at = (offset, clock) => new Date(midnight + offset * day + clock * hour);
const past = (date) => new Date(Math.min(+date, now - 5 * minute));
const digest = (text) => createHash('sha256').update(text).digest('hex');
const code = (text, length) => digest(text).slice(0, length).toUpperCase();
const half = (value) => Math.round(value * 2) / 2;
const pick = (list, i) => list[i % list.length];

// Everything is prepared and validated here, then written in one transaction.
const rows = new Map();
function add(model, key, data) {
  const record = new model({
    _id: digest(`agri-sample-v2/${model.modelName}/${key}`).slice(0, 24),
    ...data,
  });
  if (!rows.has(model)) rows.set(model, []);
  rows.get(model).push(record);
  return record;
}
/** What --add finds and continues to use, so nothing exists twice. */
const known = { users: new Map(), employees: new Map(), villages: new Map() };
const adopted = [];
function adopt(record, data) {
  adopted.push(record.set(data));
  return record;
}
const placeKey = (name, district) => `${name}/${district}`.toLowerCase();
const phone = (key) =>
  `5${8 - (key % 4)}${String(parseInt(digest('phone' + key).slice(0, 10), 16)).slice(-8)}`;
const email = (name) => name.toLowerCase().replace(' ', '.') + '@example.com';

const team = [
  ['Asha Desai', 'Manager', 18000],
  ['Vijay Joshi', 'Operator', 12000],
  ['Ravi Parmar', 'Operator', 11000],
  ['Meera Shah', 'Mechanic', 14000],
  ['Nisha Patel', 'Staff', 10000],
  ['Bharat Solanki', 'Operator', 11500],
  ['Mahesh Thakor', 'Operator', 12500],
  ['Imran Malek', 'Mechanic', 13000],
  ['Pooja Trivedi', 'Staff', 9500],
  ['Hardik Rana', 'Operator', 12000],
  ['Jignesh Bhoi', 'Operator', 11800],
  ['Farida Vohra', 'Staff', 9800],
];
// The first five keep the IDs of the earlier sample team: the audit trail,
// which nobody can change, refers to them.
const userId = (i) =>
  digest(`agri-${i < 5 ? 'demo-v1' : 'sample-v2'}/User/${i}`).slice(0, 24);

async function buildTeam() {
  const people = await Promise.all(
    team.map(async ([name, role, hourlyRatePaise], i) => {
      const contact = { name, phone: phone(900 + i), jobTitle: role };
      const active = { active: true, deletedAt: null };
      const account = {
        ...contact,
        ...active,
        email: email(name),
        role,
        // Nobody knows these passwords.
        passwordHash: await bcrypt.hash(randomUUID(), 12),
        city: 'Anand',
        state: 'Gujarat',
      };
      const createdAt = at(-700 + i * 25, 11);
      const before = known.users.get(userId(i));
      const user = before
        ? adopt(before, account)
        : add(M.User, i, { ...account, _id: userId(i), createdAt });
      const work = { ...contact, ...active, hourlyRatePaise };
      const employee = known.employees.get(userId(i));
      return employee
        ? adopt(employee, work)
        : add(M.Employee, i, { ...work, user, createdAt });
    }),
  );
  const having = (role) => people.filter((p) => p.jobTitle === role);
  return {
    people,
    manager: people[0].user,
    clerk: people[4].user,
    operators: having('Operator'),
    mechanics: having('Mechanic'),
  };
}

const villages = [
  // name, district, km from the yard
  ['Boriavi', 'Anand', 9],
  ['Karamsad', 'Anand', 6],
  ['Mogar', 'Anand', 11],
  ['Vasad', 'Anand', 17],
  ['Ode', 'Anand', 24],
  ['Bakrol', 'Anand', 7],
  ['Sarsa', 'Anand', 14],
  ['Samarkha', 'Anand', 5],
  ['Napad', 'Anand', 13],
  ['Chikhodra', 'Anand', 4],
  ['Vaso', 'Kheda', 22],
  ['Alina', 'Kheda', 31],
  ['Valasan', 'Anand', 12],
  ['Sojitra', 'Anand', 27],
  ['Petlad', 'Anand', 21],
  ['Mahudha', 'Kheda', 35],
];
const firstNames =
  'Kiran Ramesh Gita Jayesh Hansa Dinesh Bhavesh Kanti Manisha Suresh Alpesh Lalji Ranjan Naresh Hitesh Kokila Mukesh Prakash Savita Ashok Girish Daksha Rajesh Natvar Vipul Chetan Jyoti Nilesh Hasmukh Ila Paresh Bharti Sanjay Kalpesh Urmila Mansukh Dipak Rekha Ketan Arvind Jagdish Varsha Chandrakant Tejal Mahendra Pravin Sarla Vinod Kamlesh Ramila Dahya Jitendra Nayna Ghanshyam Yogesh'.split(
    ' ',
  );
const surnames =
  'Patel Solanki Parmar Chauhan Thakor Rathod Vaghela Makwana Shah Gohil Padhiyar Desai Dabhi Raval Prajapati Panchal Bhatt Zala Jadeja Amin Chavda Parekh'.split(
    ' ',
  );
const crops = [
  'Wheat',
  'Potato',
  'Paddy',
  'Tobacco',
  'Mustard',
  'Cotton',
  'Castor',
];

const farmerCount = 110;
function buildFarms() {
  const places = villages.map(
    ([name, district, distanceKm], i) =>
      known.villages.get(placeKey(name, district)) ||
      add(M.Village, i, {
        name,
        district,
        state: 'Gujarat',
        distanceKm,
        acresPerBigha: 0.4,
        createdAt: at(-500 + i, 11),
      }),
  );
  const farmers = Array.from({ length: farmerCount }, (_, i) => {
    const name = `${pick(firstNames, i)} ${pick(surnames, i * 3 + Math.floor(i / firstNames.length))}`;
    const village = pick(places, i * 5);
    return add(M.Farmer, i, {
      name,
      village,
      phone: phone(i),
      alternatePhone: i % 4 === 1 ? phone(1000 + i) : undefined,
      email: i % 3 === 0 ? email(name) : undefined,
      language: i % 3 === 2 ? 'Hindi' : 'English',
      groupName:
        i % 6 === 0 ? `${village.name} Kheti Sahakari Mandali` : undefined,
      address: `${pick(['Mota Faliya', 'Station Road', 'Near Panchayat Office', 'Dairy Road', 'Navi Vasahat'], i)}, ${village.name}`,
      notes: {
        3: 'Prefers a call after 6 pm.',
        10: 'Narrow approach road. Send the smaller tractor.',
        22: 'Pays after the dairy settlement on the 10th.',
        37: 'Son Mehul handles the bookings.',
      }[i],
      createdAt: at(-480 + i * 2, 10 + (i % 7)),
    });
  });
  // Every fourth farmer has a second field.
  const owners = [...farmers, ...farmers.filter((_, i) => i % 4 === 0)];
  const fields = owners.map((farmer, i) => {
    return add(M.Field, i, {
      identifier: `Survey ${112 + ((i * 37) % 420)}${i % 3 ? '' : '/' + (1 + (i % 4))}`,
      farmer,
      village: farmer.village,
      areaAcres: 4 + ((i * 7) % 15) / 2,
      crop: pick(crops, i),
      soilType: pick(['Goradu loam', 'Sandy loam', 'Black clay'], i),
      location: pick(
        [
          'Canal side',
          'Behind the milk dairy',
          'Highway side',
          'Near the pond',
        ],
        i,
      ),
      createdAt: farmer.createdAt,
    });
  });
  // Some have already looked at their bookings on the phone.
  for (const [i, farmer] of farmers.entries())
    if (i % 8 === 2)
      add(FarmerAccess, i, {
        farmer,
        version: 0,
        lastLoginAt: at(-1 - (i % 23), 20),
        createdAt: at(-60 - i, 12),
      });
  return { farmers, fields };
}

const machines = [
  // code, category, name, cost in rupees, meter
  ['TR-01', 'Tractor', 'Mahindra 575 DI', 720000, 1842],
  ['TR-02', 'Tractor', 'Swaraj 744 FE', 710000, 1376],
  ['TR-03', 'Tractor', 'John Deere 5050 D', 840000, 964],
  ['TR-04', 'Tractor', 'Sonalika DI 745', 695000, 1129],
  ['TR-05', 'Tractor', 'New Holland 3630', 865000, 612],
  ['RT-01', 'Rotavator', 'Shaktiman Regular 6 ft', 115000, 0],
  ['RT-02', 'Rotavator', 'Fieldking 5 ft', 98000, 0],
  ['RT-03', 'Rotavator', 'Maschio Virat 6 ft', 124000, 0],
  ['RT-04', 'Rotavator', 'Shaktiman Semi Champion 7 ft', 132000, 0],
  ['SD-01', 'Seed Drill', 'Khedut 9-row seed drill', 65000, 418],
  ['SD-02', 'Seed Drill', 'Fieldking 11-row seed drill', 82000, 366],
  ['SD-03', 'Seed Drill', 'National zero-till drill', 74000, 291],
  ['CH-01', 'Combine Harvester', 'Preet 987', 2300000, 1508],
  ['CH-02', 'Combine Harvester', 'Kartar 4000', 2150000, 1187],
  ['SR-01', 'Straw Reaper', 'Dasmesh straw reaper', 340000, 703],
  ['SP-01', 'Battery Sprayer', 'Neptune 16 L sprayer', 4500, 0],
  ['SP-02', 'Battery Sprayer', 'Aspee 18 L sprayer', 5200, 0],
  ['WP-01', 'Water Pump', 'Kirloskar 5 HP diesel pump', 28000, 0],
  ['WP-02', 'Water Pump', 'Honda WB30 3 inch pump', 32000, 0],
  ['PW-01', 'Other', 'VST power weeder', 55000, 0],
  ['TR-06', 'Tractor', 'Mahindra 475 DI', 655000, 1204],
  ['TR-07', 'Tractor', 'Massey Ferguson 241 DI', 690000, 887],
  ['TR-08', 'Tractor', 'Eicher 485', 640000, 1533],
  ['RT-05', 'Rotavator', 'Sonalika Smart 6 ft', 109000, 0],
  ['RT-06', 'Rotavator', 'Landforce Supremo 7 ft', 128000, 0],
  ['SD-04', 'Seed Drill', 'Dasmesh 9-row seed drill', 71000, 334],
  ['CH-03', 'Combine Harvester', 'Dasmesh 9100', 2250000, 932],
  ['SP-03', 'Battery Sprayer', 'Kisankraft 16 L sprayer', 4800, 0],
  ['WP-03', 'Water Pump', 'Kirloskar 3 HP diesel pump', 23500, 0],
  ['PW-02', 'Other', 'Honda F300 power tiller', 62000, 0],
];
const buildFleet = (categories) =>
  new Map(
    machines.map(([number, category, name, rupees, engineHours], i) => [
      number,
      add(M.Equipment, number, {
        code: number,
        name,
        category: categories.get(category),
        registrationNumber: /^(TR|CH)/.test(number)
          ? `GJ-23-ZZ-${4100 + i * 137}`
          : undefined,
        currentLocation: 'Anand yard',
        purchaseDate: at(-1800 + i * 44, 12),
        purchaseCostPaise: rupees * 100,
        engineHours,
        serviceIntervalHours: /^(TR|CH)/.test(number) ? 250 : undefined,
        status: {
          'SR-01': 'Out of Service',
          'WP-01': 'Under Maintenance',
          'TR-08': 'Under Maintenance',
        }[number],
        createdAt: at(-490, 12),
      }),
    ]),
  );

const kinds = {
  tractor: [
    'Tractor + Rotavator',
    ['TR-01', 'TR-02', 'TR-03', 'TR-04', 'TR-05', 'TR-06', 'TR-07', 'TR-08'],
    1,
    3.2,
  ],
  drill: ['Seed Drill', ['SD-01', 'SD-02', 'SD-03', 'SD-04'], 1.2, 2.8],
  combine: ['Combine Harvester', ['CH-01', 'CH-02', 'CH-03'], 2, 8.5],
  tool: [
    'Small Tools',
    ['SP-01', 'WP-02', 'SP-02', 'PW-01', 'SP-03', 'WP-03', 'PW-02'],
    0,
    0,
  ],
}; // service, machines, acres per hour, litres per hour
const rotavators = ['RT-01', 'RT-02', 'RT-03', 'RT-04', 'RT-05', 'RT-06'];
/** What farmers around Anand ask for in each month. */
function kindFor(date, i) {
  const month = new Date(+date + india).getUTCMonth() + 1;
  if ([3, 4, 10].includes(month))
    return pick(['combine', 'tractor', 'combine', 'tool'], i);
  if ([6, 7, 11, 12].includes(month))
    return pick(['tractor', 'drill', 'tool', 'drill', 'tractor'], i);
  return pick(['tractor', 'tool', 'tractor'], i);
}
function seasonOf(date) {
  const local = new Date(+date + india);
  const month = local.getUTCMonth() + 1;
  const year = local.getUTCFullYear();
  if (month >= 6 && month <= 10) return `Kharif ${year}`;
  if (month >= 4 && month <= 5) return `Zaid ${year}`;
  return `Rabi ${month <= 3 ? year - 1 : year}`;
}

/** 144 bookings: this week's work first, then a year of history. */
function plans() {
  const soon = (kind, minutesAgo) => ({
    kind,
    state: 'running',
    // On the quarter hour, like a real start.
    startAt: new Date(
      Math.floor((now - minutesAgo * minute) / (15 * minute)) * 15 * minute,
    ),
  });
  const list = [
    soon('tractor', 60),
    soon('drill', 45),
    soon('tool', 120),
    soon('tractor', 90),
    soon('tool', 45),
    { kind: 'tractor', state: 'unconfirmed', startAt: at(-1, 8) },
    { kind: 'drill', state: 'unconfirmed', startAt: at(-1, 13) },
    { kind: 'tractor', state: 'unconfirmed', startAt: at(-1, 9) },
    // Sent late from the field, so a manager looks at it before it is billed.
    { kind: 'drill', state: 'unverified', startAt: at(-2, 8) },
    { kind: 'tractor', state: 'unverified', startAt: at(-2, 10) },
  ];
  for (const [i, kind] of [
    'tractor',
    'drill',
    'tractor',
    'tool',
    'tractor',
    'drill',
    'tractor',
    'tool',
    'drill',
    'tractor',
  ].entries())
    list.push({ kind, state: 'planned', startAt: at(1 + i, 8 + (i % 3) * 2) });
  for (const [i, kind] of [
    'tractor',
    'drill',
    'tool',
    'tractor',
    'drill',
    'tractor',
  ].entries())
    list.push({ kind, state: 'requested', startAt: at(4 + i * 2, 9) });
  for (const [i, ago] of [6, 23, 41, 68, 97, 144, 190].entries())
    list.push({
      kind: pick(['drill', 'tractor'], i),
      state: 'cancelled',
      startAt: at(-ago, 9),
    });
  const finished = 111;
  for (let i = 0; i < finished; i++) {
    const startAt = at(
      -Math.round(2 + 338 * (i / finished) ** 1.6),
      7 + ((i * 3) % 8),
    );
    list.push({ kind: kindFor(startAt, i), state: 'done', startAt });
  }
  return list;
}

function buildRentals({ fields }, fleet, services, staff) {
  const { manager, clerk, operators } = staff;
  const calendar = new Map();
  const free = (key, startAt, endAt) =>
    !(calendar.get(key) || []).some(
      // Half an hour in between for the way there.
      ([from, to]) => startAt - hour / 2 < to && endAt > from - hour / 2,
    );
  const hold = (key, startAt, endAt) =>
    calendar.set(key, [...(calendar.get(key) || []), [+startAt, +endAt]]);
  // Work the team already has, days off, and machines in the workshop.
  for (const duty of known.duties || [])
    hold(String(duty.employee), duty.startAt, duty.endAt);
  hold(operators[1].id, at(-20, 0), at(-18, 0));
  for (const [machine, , , status, ago] of repairs)
    if (['Completed', 'In Progress', 'Awaiting approval'].includes(status))
      hold(machine, at(-ago, 9), at(status === 'Completed' ? -ago : 30, 16));
    else if (machine === 'SR-01') hold(machine, at(-ago, 0), at(30, 0));
  const byArea = fields.filter((f) => f.areaAcres <= 10);
  const grain = fields.filter((f) => ['Wheat', 'Paddy'].includes(f.crop));
  const jobs = [];

  const prepared = plans().map((plan, i) => {
    const [name, codes, speed, burn] = kinds[plan.kind];
    const tool = plan.kind === 'tool';
    const field = pick(plan.kind === 'combine' ? grain : byArea, i * 11 + 3);
    const hours = tool
      ? pick([24, 48, 24, 8], i)
      : Math.max(2, half(field.areaAcres / speed));
    let { startAt } = plan;
    let endAt;
    let chosen;
    // An earlier day when everything is taken; planned work goes later instead.
    const step = ['planned', 'requested', 'running'].includes(plan.state)
      ? 1
      : -1;
    for (let tries = 0; !chosen; tries++) {
      if (tries > 60) throw new Error(`No free machine for booking ${i}.`);
      if (tries) startAt = new Date(+startAt + step * day);
      endAt = new Date(+startAt + hours * hour);
      if (plan.state === 'done' && endAt > now - day) continue;
      const first = (list) =>
        list
          .map((_, j) => pick(list, i + j))
          .find((key) => free(key.id || key, startAt, endAt));
      const machine = first(codes);
      const implement = plan.kind === 'tractor' ? first(rotavators) : null;
      const operator = tool ? null : first(operators);
      if (machine && implement !== undefined && operator !== undefined)
        chosen = { machine, implement, operator };
    }
    if (!['cancelled', 'requested'].includes(plan.state))
      for (const key of [chosen.machine, chosen.implement, chosen.operator?.id])
        if (key) hold(key, startAt, endAt);
    return {
      ...plan,
      ...chosen,
      i,
      tool,
      burn,
      field,
      hours,
      startAt,
      endAt,
      service: services.get(name),
    };
  });

  // Newest first, so meter readings count down from what the meter shows now.
  prepared.sort((a, b) => b.startAt - a.startAt);
  const meters = new Map();
  let bill = 0;
  for (const p of prepared) {
    const { i, state, tool, field, hours, startAt, endAt, service } = p;
    const { farmer } = field;
    const machine = fleet.get(p.machine);
    const allocated = !['cancelled', 'requested'].includes(state);
    const worked = ['done', 'unconfirmed', 'unverified'].includes(state);
    const requestedAt = new Date(
      Math.min(+startAt - (2 + (i % 4)) * day, now - (3 + i) * hour),
    );
    const confirmedAt = past(+requestedAt + (1 + (i % 5)) * hour);
    const discountPaise = state === 'done' && !tool && i % 11 === 5 ? 20000 : 0;
    const source = pick(
      ['Phone', 'WhatsApp', 'Phone', 'Walk-in', 'Website', 'Missed call'],
      i,
    );
    const booking = add(M.Booking, i, {
      number: `BK-${code('booking' + i, 8)}-${code('b' + i, 3)}`,
      farmer,
      field: tool ? undefined : field,
      service,
      startAt,
      endAt,
      status: {
        running: 'In Progress',
        unconfirmed: 'In Progress',
        unverified: 'In Progress',
        planned: 'Confirmed',
        requested: 'Pending',
        cancelled: 'Cancelled',
        done: 'Completed',
      }[state],
      agreedRatePaise: service.currentRatePaise,
      rateUnit: service.unit,
      rateVersion: service.rateVersion,
      quantity: hours,
      estimatedHours: hours,
      estimatePaise:
        Math.round(hours * service.currentRatePaise) - discountPaise,
      toolHire: tool,
      discountPaise,
      pricingReason: discountPaise ? 'Regular customer' : undefined,
      source,
      priority: pick([2, 2, 1, 2, 3], i),
      season: seasonOf(startAt),
      allocated: allocated && !worked,
      requestedAt,
      createdAt: requestedAt,
      // Farmers confirm website requests themselves.
      createdBy: source === 'Website' ? undefined : clerk,
      history: [
        ...(allocated
          ? [{ action: 'confirm', actor: manager, at: confirmedAt }]
          : []),
        ...(state === 'cancelled'
          ? [
              {
                action: 'cancel',
                reason: pick(
                  [
                    'Rain made the field too wet',
                    'Farmer arranged a machine in the village',
                    'Sowing postponed by two weeks',
                    'Family function on the same day',
                  ],
                  i,
                ),
                actor: clerk,
                at: new Date(+startAt - 14 * hour),
              },
            ]
          : []),
      ],
    });
    if (!allocated) continue;
    for (const key of [p.machine, p.implement])
      if (key)
        add(M.MachineAssignment, `${i}-${key}`, {
          booking,
          equipment: fleet.get(key),
          startAt,
          endAt,
          status: worked ? 'Released' : 'Assigned',
          createdAt: confirmedAt,
        });
    if (state === 'running')
      for (const key of [p.machine, p.implement])
        if (key)
          fleet.get(key).set({
            status: 'In Use',
            currentLocation: farmer.village.name,
          });

    const invoice = {
      farmer,
      booking,
      equipment: machine,
      agreedRatePaise: booking.agreedRatePaise,
      unit: service.unit,
      quantity: hours,
      discountPaise,
      chargesPaise: 0,
    };
    if (tool) {
      const out = state !== 'planned';
      const back = state === 'done';
      const damagePaise = back && i % 9 === 4 ? 5000 : 0;
      if (damagePaise)
        Object.assign(invoice, {
          chargesPaise: damagePaise,
          chargesNote: 'Damaged nozzle',
        });
      if (out)
        add(M.Deposit, i, {
          booking,
          farmer,
          equipment: machine,
          method: pick(['UPI', 'Cash'], i),
          condition: 'Clean and working',
          amountPaise: 50000,
          checkedOutAt: startAt,
          dueAt: endAt,
          createdAt: startAt,
          ...(back && {
            returnedAt: endAt,
            returnCondition: damagePaise ? 'Damaged nozzle' : 'Good',
            damagePaise,
            latePaise: 0,
            deductionPaise: damagePaise,
            refundedPaise: 50000 - damagePaise,
            status: damagePaise ? 'Adjusted' : 'Refunded',
          }),
        });
    } else {
      const endReading = meters.get(p.machine) ?? machine.engineHours;
      const startReading = worked ? endReading - hours : endReading;
      if (worked) meters.set(p.machine, startReading);
      const litres = half(hours * p.burn * (0.92 + (i % 5) * 0.04));
      const acknowledgedAt = past(+confirmedAt + 40 * minute);
      const job = add(M.Job, i, {
        booking,
        field,
        employee: p.operator,
        equipment: machine,
        status: {
          running: 'In Progress',
          unconfirmed: 'Awaiting confirmation',
          unverified: 'Awaiting verification',
          planned: 'Scheduled',
          done: 'Completed',
        }[state],
        instructions:
          i % 5 === 0 ? 'Call the farmer before leaving the yard.' : undefined,
        createdAt: confirmedAt,
        ...(state === 'unverified' && {
          recordedOffline: true,
          requiresVerification: true,
        }),
        ...(state !== 'planned' && { startedAt: startAt, startReading }),
        ...(worked && {
          completedAt: endAt,
          endReading,
          workingHours: hours,
          areaAcres: field.areaAcres,
          fuelLitres: litres,
          notes: pick(
            [
              undefined,
              'Finished on time.',
              undefined,
              'Soil was damp near the canal.',
            ],
            i,
          ),
        }),
      });
      add(M.OperatorAssignment, i, {
        number: `DT-${code('duty' + i, 8)}-${code('d' + i, 3)}`,
        booking,
        job,
        employee: p.operator,
        startAt,
        endAt,
        status: worked ? 'Released' : 'Assigned',
        duty: worked
          ? 'Completed'
          : state === 'running'
            ? 'In Progress'
            : 'Acknowledged',
        acknowledgedAt,
        closedAt: worked ? endAt : undefined,
        createdAt: confirmedAt,
      });
      if (!worked) continue;
      const measurement = add(M.JobMeasurement, i, {
        job,
        quantity: hours,
        unit: service.unit,
        recordedBy: p.operator.user,
        recordedAt: endAt,
        createdAt: endAt,
        ...(state !== 'unconfirmed' && {
          confirmedAt: new Date(+endAt + hour),
          confirmedByName: farmer.name,
        }),
      });
      add(M.FuelRecord, i, {
        job,
        equipment: machine,
        employee: p.operator,
        litres,
        engineHours: startReading,
        costPaise: Math.round(litres * 9240),
        recordedBy: clerk,
        date: startAt,
        createdAt: startAt,
      });
      jobs.push({ machine: p.machine, endAt, endReading, startReading });
      Object.assign(invoice, { job, measurement });
    }
    if (state !== 'done') continue;

    const subtotalPaise = Math.round(hours * booking.agreedRatePaise);
    const totalPaise = subtotalPaise - discountPaise + invoice.chargesPaise;
    const issuedAt = new Date(+endAt + 2 * hour);
    // Newest first: recent bills are often open, and three old ones are overdue.
    const position = bill++;
    const open = [0, 2, 5, 17, 24, 33, 47, 62].includes(position);
    const partly = [3, 8, 20, 41, 55].includes(position);
    const fromDeposit = invoice.chargesPaise;
    const paid = open
      ? 0
      : partly
        ? Math.round((totalPaise - fromDeposit) / 20000) * 10000
        : totalPaise - fromDeposit;
    const paidPaise = paid + fromDeposit;
    const row = add(M.Invoice, i, {
      ...invoice,
      number: 'INV-' + code('invoice' + i, 8) + '-' + code('n' + i, 3),
      subtotalPaise,
      totalPaise,
      paidPaise,
      status:
        paidPaise >= totalPaise
          ? 'Paid'
          : paidPaise
            ? 'Partially Paid'
            : 'Issued',
      issuedAt,
      dueAt: new Date(+issuedAt + 15 * day),
      createdAt: issuedAt,
    });
    const receipt = { invoice: row, farmer, receivedBy: clerk };
    if (fromDeposit)
      add(M.Payment, i + '-deposit', {
        ...receipt,
        amountPaise: fromDeposit,
        method: 'Deposit',
        idempotencyKey: `sample-${i}-deposit`,
        paidAt: issuedAt,
        createdAt: issuedAt,
      });
    if (paid) {
      const online = i % 9 === 4;
      const method = online
        ? 'Online'
        : pick(['UPI', 'Cash', 'UPI', 'Bank Transfer', 'Cash'], i);
      const paymentId = `pay_Sample${code('pay' + i, 8)}`;
      const paidAt = past(+issuedAt + ((i * 5) % 13) * day + 3 * hour);
      add(M.Payment, i, {
        ...receipt,
        ...(online && { receivedBy: undefined }),
        amountPaise: paid,
        method,
        reference: {
          Online: paymentId,
          UPI: String(parseInt(digest('upi' + i).slice(0, 12), 16))
            .padStart(12, '4')
            .slice(0, 12),
          'Bank Transfer': `NEFT${code('neft' + i, 10)}`,
        }[method],
        idempotencyKey: online ? `razorpay:${paymentId}` : `sample-${i}`,
        paidAt,
        createdAt: paidAt,
      });
      if (online)
        add(M.PaymentOrder, i, {
          orderId: `order_Sample${code('order' + i, 8)}`,
          invoice: row,
          amountPaise: paid,
          paymentId,
          status: 'Paid',
          checks: 1,
          createdAt: paidAt,
        });
    }
  }
  return jobs;
}
const repairs = [
  // machine, kind, work, status, days ago, cost in rupees, part, quantity
  [
    'TR-01',
    'Preventive',
    'Engine oil and filter change',
    'Completed',
    38,
    600,
    'OIL-15W40',
    2,
  ],
  [
    'TR-02',
    'Preventive',
    'Regular service and diesel filter',
    'Completed',
    64,
    750,
    'FLT-DSL',
    1,
  ],
  [
    'TR-03',
    'Preventive',
    'Regular service and air filter',
    'Completed',
    21,
    700,
    'FLT-AIR',
    1,
  ],
  [
    'TR-04',
    'Preventive',
    'Engine oil change',
    'Completed',
    83,
    550,
    'OIL-15W40',
    2,
  ],
  [
    'TR-05',
    'Preventive',
    'Regular service and oil filter',
    'Completed',
    112,
    500,
    'FLT-OIL',
    1,
  ],
  [
    'CH-01',
    'Preventive',
    'Pre-harvest service and belts',
    'Completed',
    92,
    4200,
    'BLT-B68',
    2,
  ],
  [
    'CH-02',
    'Preventive',
    'Pre-harvest service',
    'Completed',
    95,
    3800,
    'FLT-DSL',
    2,
  ],
  [
    'RT-01',
    'Breakdown',
    'Replace worn blades',
    'Completed',
    47,
    900,
    'BLD-ROT',
    12,
  ],
  [
    'CH-01',
    'Breakdown',
    'Replace cutter bar knives',
    'Completed',
    71,
    2600,
    'KNF-CB',
    6,
  ],
  [
    'SD-02',
    'Breakdown',
    'Repair seed metering unit',
    'Completed',
    29,
    850,
    'DSC-SEED',
    1,
  ],
  [
    'TR-04',
    'Breakdown',
    'Replace clutch plate',
    'Completed',
    150,
    3400,
    'CLT-PLT',
    1,
  ],
  [
    'WP-01',
    'Breakdown',
    'Replace leaking pump seal',
    'In Progress',
    1,
    0,
    'SEL-PMP',
    1,
  ],
  ['SR-01', 'Breakdown', 'Replace blower shaft bearing', 'Planned', 3, 0],
  ['TR-05', 'Preventive', 'Engine oil and filter change', 'Planned', -12, 0],
  [
    'TR-08',
    'Breakdown',
    'Repair hydraulic lift leak',
    'Awaiting approval',
    2,
    1850,
    'SEL-HYD',
    2,
  ],
  ['SD-04', 'Breakdown', 'Seed tube blocked on two rows', 'Reported', 1, 0],
  [
    'TR-06',
    'Preventive',
    'Regular service and air filter',
    'Completed',
    54,
    700,
    'FLT-AIR',
    1,
  ],
  [
    'TR-07',
    'Preventive',
    'Regular service and diesel filter',
    'Completed',
    76,
    750,
    'FLT-DSL',
    1,
  ],
  [
    'CH-03',
    'Preventive',
    'Pre-harvest service',
    'Completed',
    98,
    3900,
    'BLT-B68',
    1,
  ],
  [
    'RT-04',
    'Breakdown',
    'Replace gearbox oil seal',
    'Completed',
    33,
    650,
    'SEL-GBX',
    1,
  ],
  [
    'TR-02',
    'Breakdown',
    'Replace fan belt',
    'Completed',
    119,
    400,
    'BLT-FAN',
    1,
  ],
  ['TR-06', 'Preventive', 'Brake adjustment and greasing', 'Planned', -9, 0],
];
const parts = [
  // code, name, rupees, in stock, reorder at
  ['OIL-15W40', 'Engine oil 15W-40, 5 L', 1850, 5, 4],
  ['FLT-DSL', 'Diesel filter', 420, 7, 4],
  ['FLT-OIL', 'Oil filter', 310, 6, 4],
  ['FLT-AIR', 'Air filter element', 780, 3, 3],
  ['BLT-B68', 'V-belt B-68', 540, 2, 4],
  ['BLD-ROT', 'Rotavator blade', 145, 38, 24],
  ['KNF-CB', 'Cutter bar knife section', 95, 26, 20],
  ['DSC-SEED', 'Seed metering disc', 450, 1, 3],
  ['CLT-PLT', 'Clutch plate 11 inch', 4650, 1, 1],
  ['SEL-PMP', 'Pump mechanical seal', 320, 5, 2],
  ['BRG-6206', 'Ball bearing 6206', 260, 0, 4],
  ['GRS-EP2', 'Grease EP2, 1 kg', 380, 11, 5],
  ['SEL-HYD', 'Hydraulic lift seal kit', 690, 3, 2],
  ['SEL-GBX', 'Gearbox oil seal', 240, 6, 3],
  ['BLT-FAN', 'Fan belt', 360, 5, 3],
  ['OIL-HYD', 'Hydraulic oil, 20 L', 4200, 2, 2],
  ['TUB-1328', 'Tractor tube 13.6-28', 1650, 4, 2],
  ['NZL-SPR', 'Sprayer nozzle set', 180, 14, 6],
];
function buildWorkshop(fleet, jobs, { manager, mechanics, clerk, operators }) {
  const stock = new Map(
    parts.map(([sku, name, rupees, left, reorderLevel]) => [
      sku,
      add(M.SparePart, sku, {
        sku,
        name,
        stock: left,
        reorderLevel,
        unitCostPaise: rupees * 100,
        createdAt: at(-385, 12),
      }),
    ]),
  );
  const used = new Map();
  const meter = (machine, date) => {
    const own = jobs.filter((j) => j.machine === machine);
    const before = own.filter((j) => j.endAt <= date);
    if (before.length) return Math.max(...before.map((j) => j.endReading));
    return own.length
      ? Math.min(...own.map((j) => j.startReading))
      : fleet.get(machine).engineHours;
  };
  const records = repairs.map((row, i) => {
    const [machine, kind, description, status, ago, rupees, sku, count] = row;
    const equipment = fleet.get(machine);
    const mechanic = pick(mechanics, i);
    const done = status === 'Completed';
    const submitted = status === 'Awaiting approval';
    const reported = status === 'Reported';
    const startedAt = ['Planned', 'Reported'].includes(status)
      ? undefined
      : at(-ago, 10);
    const completedAt = done ? at(-ago, 15) : undefined;
    const record = add(M.MaintenanceRecord, i, {
      equipment,
      mechanic: reported ? undefined : mechanic,
      kind,
      description,
      status,
      costPaise: rupees * 100,
      machineDown: kind === 'Breakdown' && !done && !reported,
      ...(reported || submitted
        ? { reportedBy: operators[0].user, requiresApproval: true }
        : {}),
      submittedAt: submitted ? at(-ago, 17) : undefined,
      activity: startedAt && [
        {
          kind: 'Inspection',
          note: `Checked before the work: ${description.toLowerCase()}.`,
          by: mechanic.user,
          at: startedAt,
        },
        ...(done || submitted
          ? [
              {
                kind: 'Repair',
                note: 'Work done, test run without problems.',
                by: mechanic.user,
                at: at(-ago, 14),
              },
            ]
          : []),
      ],
      // The bearing has to be ordered first.
      dueAt: reported ? undefined : ago === 3 ? at(4, 10) : at(-ago, 10),
      startedAt,
      completedAt,
      completedHours: done ? meter(machine, completedAt) : undefined,
      downtimeMinutes: done ? 300 : 0,
      work:
        done || submitted ? `${description}. Tested and returned.` : undefined,
      createdAt: at(reported ? -ago : -Math.abs(ago) - 2, 11),
    });
    if (sku) {
      const part = stock.get(sku);
      used.set(sku, (used.get(sku) || 0) + count);
      add(M.InventoryTransaction, 'use-' + i, {
        part,
        type: 'Consumption',
        quantity: count,
        maintenance: record,
        equipment,
        performedBy: mechanic.user,
        unitCostPaise: part.unitCostPaise,
        createdAt: startedAt,
      });
    }
    return record;
  });
  for (const [i, [sku, , , left]] of parts.entries()) {
    const quantity = left + (used.get(sku) || 0);
    if (quantity)
      add(M.InventoryTransaction, 'buy-' + sku, {
        part: stock.get(sku),
        type: 'Purchase',
        quantity,
        performedBy: manager,
        unitCostPaise: stock.get(sku).unitCostPaise,
        createdAt: at(-200 - i * 2, 12),
      });
  }
  add(M.PartRequest, 'bearing', {
    part: stock.get('BRG-6206'),
    quantity: 2,
    maintenance: records[12],
    equipment: records[12].equipment,
    note: 'Both ends of the blower shaft',
    requestedBy: mechanics[0].user,
    createdAt: at(-1, 11),
  });
  add(M.PartRequest, 'seal', {
    part: stock.get('SEL-PMP'),
    quantity: 1,
    maintenance: records[11],
    equipment: records[11].equipment,
    status: 'Issued',
    requestedBy: mechanics[1].user,
    decidedBy: clerk,
    decidedAt: at(-1, 10),
    createdAt: at(-1, 9),
  });
}

function buildAccounts(fleet, { operators, mechanics, manager, clerk }) {
  for (let month = 0; month < 12; month++) {
    const spend = (
      key,
      ago,
      rupees,
      category,
      description,
      method,
      machine,
    ) => {
      const date = past(at(-ago - month * 30, 12));
      add(M.Expense, `${key}-${month}`, {
        category,
        description,
        equipment: fleet.get(machine),
        amountPaise: rupees * 100,
        method,
        date,
        createdAt: date,
        recordedBy: manager,
      });
    };
    spend(
      'emi',
      5,
      6500,
      'Tractor EMI',
      'Monthly instalment, New Holland 3630',
      'Bank Transfer',
      'TR-05',
    );
    spend(
      'power',
      8,
      900 + ((month * 370) % 600),
      'Other',
      'Yard electricity bill',
      'UPI',
    );
    if (month % 3 === 0)
      spend(
        'machine',
        12,
        pick([1800, 8600, 2400, 5200], month / 3),
        'Machine expense',
        pick(
          [
            'Tyre puncture and tube',
            'Insurance renewal',
            'Hydraulic hose',
            'Battery replacement',
          ],
          month / 3,
        ),
        'UPI',
        pick(['TR-02', 'CH-01', 'TR-03', 'TR-01'], month / 3),
      );
  }
  const received = at(-140, 12);
  add(M.Expense, 'subsidy', {
    category: 'Subsidy',
    description: 'Farm mechanisation subsidy, zero-till drill',
    equipment: fleet.get('SD-03'),
    amountPaise: 2500000,
    method: 'Bank Transfer',
    date: received,
    createdAt: received,
    recordedBy: manager,
  });
  for (let ago = 1; ago <= 14; ago++) {
    const date = new Date(+at(-ago, 0) + india);
    if (date.getUTCDay() === 0) continue;
    const worked = date.toISOString().slice(0, 10);
    // The office is paid monthly; the field and workshop crew by the hour.
    for (const [i, employee] of [...operators, ...mechanics].entries()) {
      // Now and then somebody has a day off.
      if ((ago * 5 + i * 3) % 17 === 0) continue;
      const minutes = 450 + ((ago + i) % 4) * 30;
      const wagesPaise = Math.round((employee.hourlyRatePaise * minutes) / 60);
      const paidAt = ago > 8 ? at(-ago + 6, 18) : undefined;
      const attendance = add(Attendance, `${i}-${ago}`, {
        employee,
        day: worked,
        minutes,
        wagesPaise,
        recordedBy: clerk,
        paidAt,
        createdAt: at(-ago, 19),
      });
      if (paidAt)
        add(M.Expense, `wages-${i}-${ago}`, {
          category: 'Wages',
          description: 'Attendance ' + worked,
          employee,
          attendance,
          amountPaise: wagesPaise,
          method: pick(['Cash', 'UPI'], i),
          date: paidAt,
          createdAt: paidAt,
          recordedBy: manager,
        });
    }
  }
}

function buildDesk({ farmers }, { people, manager, clerk, operators }, owners) {
  const invoices = rows.get(M.Invoice);
  const unpaid = invoices.filter((v) => v.status !== 'Paid' && v.dueAt < now);
  const nameOf = (v) =>
    farmers.find((f) => f._id.equals(v.farmer._id || v.farmer)).name;
  const task = (key, data) =>
    add(M.Task, key, { createdBy: manager, assignee: clerk, ...data });
  for (const [i, invoice] of unpaid.entries())
    task('collect-' + i, {
      kind: 'Payment collection',
      title: `Collect payment for ${invoice.number}`,
      details: `${nameOf(invoice)} has an open balance.`,
      farmer: invoice.farmer,
      invoice,
      dueAt: at(1 + i, 17),
      createdAt: at(-2, 12),
    });
  task('inquiry-1', {
    kind: 'Farmer inquiry',
    title: 'Wants the seed drill for 6 acres of mustard',
    channel: 'WhatsApp',
    farmer: farmers[14],
    dueAt: at(1, 11),
    createdAt: at(-1, 18),
  });
  task('inquiry-2', {
    kind: 'Farmer inquiry',
    title: 'Asked for the combine rate for the wheat harvest in March',
    channel: 'Phone',
    farmer: farmers[27],
    dueAt: at(2, 11),
    createdAt: at(-1, 12),
  });
  task('follow-up', {
    kind: 'Follow-up',
    title: 'Ask whether the rotavator work was satisfactory',
    farmer: farmers[8],
    dueAt: at(-6, 12),
    status: 'Done',
    outcome: 'Satisfied. Will book again for the summer crop.',
    completedAt: at(-6, 11),
    createdAt: at(-8, 12),
  });
  task('papers', {
    title: 'Renew the insurance of tractor TR-03',
    dueAt: at(9, 12),
    createdAt: at(-3, 10),
  });
  buildWebsiteRequests(clerk);
  buildProposals(manager);
  add(A.Disruption, 'rain', {
    kind: 'Rain',
    startAt: at(-168, 6),
    endAt: at(-166, 20),
    reason: 'Heavy rain, fields too wet to enter',
    status: 'Ended',
    recordedBy: manager,
    endedBy: manager,
    endedAt: at(-166, 18),
    createdAt: at(-168, 7),
  });
  add(A.Disruption, 'leave', {
    kind: 'Absence',
    employee: operators[1],
    startAt: at(-20, 0),
    endAt: at(-18, 0),
    reason: 'Family wedding',
    status: 'Ended',
    recordedBy: manager,
    endedBy: manager,
    endedAt: at(-18, 9),
    createdAt: at(-25, 11),
  });
  const next = rows
    .get(M.Booking)
    .filter((b) => b.status === 'Confirmed')
    .sort((a, b) => a.startAt - b.startAt)[0];
  const messages = [
    ['Stock is low', 'Ball bearing 6206 is out of stock.', '/inventory'],
    [
      'Farmer request',
      `${next.number} is planned for tomorrow.`,
      `/bookings?find=${next.number}`,
    ],
  ];
  // The people who collect payments are told by the reminders.
  const overdue = unpaid.map((v) => [
    'Payment still open',
    `${v.number} · ${nameOf(v)} · ₹${((v.totalPaise - v.paidPaise) / 100).toLocaleString('en-IN')}`,
    `/billing?find=${v.number}`,
  ]);
  for (const user of [people[0].user, clerk, ...owners])
    for (const [i, [title, message, path]] of [
      ...messages,
      ...(owners.includes(user) ? overdue : []),
    ].entries())
      add(M.Notification, `${user._id}-${i}`, {
        user,
        title,
        message,
        path,
        readAt: i > 2 ? at(-1, 20) : undefined,
        createdAt: past(at(-i, 6)),
      });
}

/** Requests from the public website: some became bookings, some wait for a call. */
function buildWebsiteRequests(clerk) {
  const booked = rows
    .get(M.Booking)
    .filter((b) => b.source === 'Website' && b.status !== 'Cancelled')
    .slice(0, 12);
  for (const [i, booking] of booked.entries()) {
    const { farmer, service, startAt } = booking;
    const createdAt = new Date(booking.requestedAt - 3 * hour);
    const task = add(M.Task, 'website-' + i, {
      kind: 'Farmer inquiry',
      title: `Website request: ${service.name}`,
      details: `${farmer.name}, ${farmer.phone} · ${farmer.village.name}`,
      channel: 'Website',
      farmer,
      booking,
      assignee: clerk,
      status: 'Done',
      outcome: `The farmer confirmed online: ${booking.number}`,
      completedAt: booking.requestedAt,
      createdAt,
    });
    add(A.PublicRequest, 'booked-' + i, {
      name: farmer.name,
      phone: farmer.phone,
      village: farmer.village.name,
      service,
      startAt,
      farmer,
      booking,
      task,
      status: 'Booked',
      createdAt,
    });
  }
  // People who are not customers yet.
  for (const [i, [name, village, machine, notes]] of [
    ['Hiren Savaliya', 'Tarapur', 'Combine Harvester', 'About 14 acres paddy.'],
    ['Sangita Vasava', 'Borsad', 'Rotavator', 'Two fields near the canal.'],
    ['Yusuf Malek', 'Umreth', 'Water Pump', 'Needs it for three days.'],
    ['Mitesh Brahmbhatt', 'Khambhat', 'Seed Drill', 'What is the hourly rate?'],
  ].entries()) {
    const createdAt = past(at(-i, 7));
    const task = add(M.Task, 'website-new-' + i, {
      kind: 'Farmer inquiry',
      title: `Website request: ${machine}`,
      details: `${name}, ${phone(1200 + i)} · ${village} · ${notes}`,
      channel: 'Website',
      createdAt,
    });
    add(A.PublicRequest, 'new-' + i, {
      name,
      phone: phone(1200 + i),
      village,
      machine,
      notes,
      task,
      status: 'Inquiry',
      createdAt,
    });
  }
}

/** Times that automation proposed for finished work, and what became of them. */
function buildProposals(manager) {
  const jobs = rows
    .get(M.Job)
    .filter((j) => j.status === 'Completed')
    .slice(12, 15);
  for (const [i, job] of jobs.entries()) {
    const { booking } = job;
    const status = ['Accepted', 'Rejected', 'Expired'][i];
    const accepted = status === 'Accepted';
    const other = (date) => new Date(+date + (accepted ? -day : day));
    const current = { startAt: booking.startAt, endAt: booking.endAt };
    const moved = {
      startAt: other(current.startAt),
      endAt: other(current.endAt),
    };
    const [from, to] = accepted ? [moved, current] : [current, moved];
    const decidedAt = new Date(from.startAt - 20 * hour);
    add(A.RescheduleProposal, i, {
      number: `RP-${code('proposal' + i, 8)}-${code('p' + i, 3)}`,
      booking,
      job,
      cause: 'Rain',
      reason: 'Rain is recorded for the village at that time.',
      currentStart: from.startAt,
      currentEnd: from.endAt,
      startAt: to.startAt,
      endAt: to.endAt,
      machines: [job.equipment],
      employee: job.employee,
      status,
      ...(status !== 'Expired' && { decidedBy: manager }),
      decisionNote: { Rejected: 'The farmer kept the first time.' }[status],
      decidedAt,
      createdAt: new Date(decidedAt - 3 * hour),
    });
    if (accepted)
      booking.history.push({
        action: 'reschedule',
        reason: 'Rain is recorded for the village at that time.',
        actor: manager,
        at: decidedAt,
        previousStart: from.startAt,
        previousEnd: from.endAt,
      });
  }
}

/**
 * What --replace removes. Sign-in accounts of real people, their photos and
 * employee entries, the catalog, settings, and the append-only audit trail and
 * automation history stay.
 */
async function clear(session, keptServices) {
  let removed = 0;
  const drop = async (model, filter = {}) => {
    removed += (await model.deleteMany(filter, { session })).deletedCount;
  };
  const sample = await M.User.find({
    $or: [
      { email: /^demo-\d+@example\.invalid$/ },
      { email: { $in: team.map(([name]) => email(name)) } },
    ],
  }).session(session);
  const kept = await M.User.find({ _id: { $nin: sample } }).session(session);
  for (const model of [
    M.Booking,
    M.MachineAssignment,
    M.OperatorAssignment,
    M.Job,
    M.JobMeasurement,
    M.FuelRecord,
    M.Invoice,
    M.Payment,
    M.PaymentOrder,
    M.Deposit,
    M.Expense,
    Attendance,
    M.Equipment,
    M.MaintenanceRecord,
    M.SparePart,
    M.InventoryTransaction,
    M.PartRequest,
    M.Task,
    M.Notification,
    M.SyncOperation,
    M.Field,
    M.Farmer,
    M.Village,
    A.Delivery,
    A.AutomationEvent,
    A.RescheduleProposal,
    A.PublicRequest,
    A.Disruption,
    FarmerAccess,
  ])
    await drop(model);
  await drop(M.Employee, { user: { $nin: kept } });
  await drop(M.User, { _id: { $in: sample } });
  await drop(M.RentalService, { _id: { $nin: keptServices } });
  await drop(M.RentalRate, { service: { $nin: keptServices } });
  return removed;
}

async function findKnown() {
  const ids = team.map((_, i) => userId(i));
  for (const user of await M.User.find({ _id: { $in: ids } }))
    known.users.set(user.id, user);
  for (const employee of await M.Employee.find({ user: { $in: ids } }))
    known.employees.set(String(employee.user), employee);
  for (const village of await M.Village.find({ deletedAt: null }))
    known.villages.set(placeKey(village.name, village.district), village);
  known.duties = await M.OperatorAssignment.find({
    employee: { $in: [...known.employees.values()] },
    duty: { $nin: ['Cancelled', 'Reassigned'] },
  });
}

try {
  const uri = new URL(env.MONGODB_URI);
  if (
    env.NODE_ENV !== 'development' ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(uri.hostname) ||
    !uri.pathname.slice(1)
  )
    throw new Error('Sample data requires a named local development database.');
  await connectDatabase();
  if (!mongoose.connection.supportsTransactions)
    throw new Error('Sample data needs a replica set. Use npm run seed:demo.');
  if (!replace && !alongside && (await M.Farmer.exists({})))
    throw new Error(
      'This database already has farmers. "npm run seed:demo:add" keeps them and adds the sample. "npm run seed:demo:replace" removes the current business records first; back them up if you need them.',
    );
  const owners = await M.User.find({
    role: 'Owner',
    active: true,
    deletedAt: null,
  });
  if (!owners.length)
    throw new Error('Create the owner first with npm run seed.');
  await seedCatalog(owners[0]);
  const categories = new Map(
    (await M.EquipmentCategory.find()).map((c) => [c.name, c]),
  );
  const services = new Map(
    (
      await M.RentalService.find({
        name: { $in: Object.values(kinds).map(([name]) => name) },
        deletedAt: null,
      })
    ).map((s) => [s.name, s]),
  );
  if (alongside) await findKnown();
  const staff = await buildTeam();
  const farms = buildFarms();
  const fleet = buildFleet(categories);
  const jobs = buildRentals(farms, fleet, services, staff);
  buildWorkshop(fleet, jobs, staff);
  buildAccounts(fleet, staff);
  buildDesk(farms, staff, owners);

  if (
    alongside &&
    (await M.Farmer.exists({ _id: { $in: farms.farmers.map((f) => f._id) } }))
  )
    throw new Error('This sample was already added. Nothing was changed.');

  let removed = 0;
  await mongoose.connection.transaction(async (session) => {
    if (replace) removed = await clear(session, [...services.values()]);
    for (const record of adopted) await record.save({ session });
    for (const [model, list] of rows)
      await model.insertMany(
        list.map((row) => row.toObject({ depopulate: true })),
        { session },
      );
    // The trail says once that this data is invented; it never pretends more.
    await M.AuditLog.create(
      [
        {
          action: 'seed demo',
          resource: 'system',
          summary: 'Loaded sample farms, rentals and financial records.',
        },
      ],
      { session },
    );
  });
  if (replace) console.log(`Removed ${removed} previous records.`);
  const count = (model) => rows.get(model).length;
  const main = [
    M.Village,
    M.Farmer,
    M.Field,
    M.Employee,
    M.Equipment,
    M.SparePart,
    M.MaintenanceRecord,
    M.Booking,
  ].reduce((sum, model) => sum + count(model), 0);
  const all = [...rows.keys()].reduce((sum, model) => sum + count(model), 0);
  console.log(
    `Added ${main} main records and ${all - main} that belong to them to ${mongoose.connection.name}:`,
  );
  for (const model of rows.keys())
    console.log(`  ${model.modelName}: ${count(model)}`);
} finally {
  await mongoose.disconnect();
}
