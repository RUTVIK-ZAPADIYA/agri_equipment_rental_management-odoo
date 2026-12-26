import { createHash, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { connectDatabase } from './config/db.js';
import * as M from './models/index.js';
import { LoginChallenge } from './modules/auth/model.js';
import { RegistrationRequest } from './modules/auth/registration-model.js';
import { Attendance } from './modules/operations/accounts.js';
import { seedCatalog } from './seed-catalog.js';

const hour = 3600000;
const now = Date.now();
const days = (offset) => new Date(now + offset * 24 * hour);
let inserted = 0;

// Stable keys let interrupted runs resume without replacing edited records.
async function add(model, key, data) {
  const id = createHash('sha256')
    .update(`agri-demo-v1/${model.modelName}/${key}`)
    .digest('hex')
    .slice(0, 24);
  const existing = await model.findById(id);
  if (existing) return existing;
  const record = await model.create({ _id: id, ...data });
  inserted++;
  return record;
}

async function seedTeam() {
  const employees = [];
  for (const [index, [name, role]] of [
    ['Asha Desai', 'Manager'],
    ['Vijay Joshi', 'Operator'],
    ['Ravi Parmar', 'Operator'],
    ['Meera Shah', 'Mechanic'],
    ['Nisha Patel', 'Staff'],
  ].entries()) {
    const email = `demo-${index}@example.invalid`;
    const user = await add(M.User, index, {
      name: `${name} (Demo)`,
      email,
      role,
      active: false,
      passwordHash: 'disabled-' + randomUUID(),
    });
    employees.push(
      await add(M.Employee, index, {
        user,
        name: user.name,
        phone: `000000010${index}`,
        hourlyRatePaise: [18000, 12000, 11000, 14000, 10000][index],
        jobTitle: role,
      }),
    );
  }
  const manager = await M.User.findById(employees[0].user);
  const consumed = {
    state: 'consumed',
    expiresAt: days(-1),
    lastSentAt: days(-1.01),
    windowStartedAt: days(-1.01),
    sendCount: 1,
    purgeAt: days(1),
  };
  await add(LoginChallenge, 'expired', {
    ...consumed,
    user: manager,
    email: manager.email,
    tokenVersion: 0,
    tokenHash: randomUUID(),
    credentialVerifiedAt: days(-1.01),
  });
  await add(RegistrationRequest, 'expired', {
    ...consumed,
    name: manager.name,
    email: manager.email,
    tokenHash: randomUUID(),
    startedAt: days(-1.01),
  });
  return {
    manager,
    employees,
    operators: employees.slice(1, 3),
    mechanic: employees[3],
  };
}

async function seedFarms() {
  const farms = [];
  for (const [i, name] of [
    'Boriavi',
    'Karamsad',
    'Mogar',
    'Vasad',
    'Ode',
    'Bakrol',
  ].entries()) {
    const village = await add(M.Village, i, {
      name,
      district: 'Anand',
      state: 'Gujarat',
      distanceKm: 4 + 3 * i,
      acresPerBigha: 0.4,
      notes: 'Demo village',
    });
    for (const [j, first] of ['Kiran', 'Ramesh', 'Gita'].entries()) {
      const key = i * 3 + j;
      const farmer = await add(M.Farmer, key, {
        name:
          first +
          ' ' +
          ['Patel', 'Solanki', 'Shah', 'Rathod', 'Desai', 'Chauhan'][i],
        village,
        phone: `00000020${String(key).padStart(2, '0')}`,
        alternatePhone: `00000030${String(key).padStart(2, '0')}`,
        groupName: j === 2 ? undefined : `${name} growers group`,
        createdAt: days(-200 + key * 6),
        email: `farmer-${key}@example.invalid`,
        address: `Plot ${key + 1}, ${name}`,
        notes: 'Demo farmer',
      });
      const field = await add(M.Field, key, {
        identifier: `DEMO-F${101 + key}`,
        village,
        farmer,
        areaAcres: 4 + (key % 6),
        location: `${name} canal road`,
        crop: ['Wheat', 'Potato', 'Mustard', 'Tobacco'][key % 4],
        soilType: ['Loam', 'Clay', 'Sandy loam'][j],
        notes: 'Demo field',
      });
      farms.push({ farmer, field });
    }
  }
  return farms;
}

async function seedFleet(mechanic, manager) {
  const fleet = [];
  const machines = [
    ['Tractor', 'Mahindra 575 DI', 'In Use', 72000000],
    ['Rotavator', 'Shaktiman 6 ft', 'In Use', 11500000],
    ['Seed Drill', 'Nine-row seed drill', 'Reserved', 6500000],
    ['Combine Harvester', 'Preet 987', 'Available', 230000000],
    ['Battery Sprayer', '16 L sprayer', 'Available', 450000],
    ['Water Pump', 'Kirloskar 5 HP', 'Under Maintenance', 2800000],
    ['Straw Reaper', 'Straw reaper 7 ft', 'Out of Service', 34000000],
    ['Tractor', 'Swaraj 744 FE', 'Available', 71000000],
    ['Tractor', 'John Deere 5050 D', 'Available', 84000000],
    ['Rotavator', 'Fieldking 5 ft', 'Available', 9800000],
    ['Water Pump', 'Honda 3 inch pump', 'In Use', 3200000],
    ['Other', 'Power weeder', 'Available', 5500000],
  ];
  for (const [i, [category, name, status, cost]] of machines.entries()) {
    fleet.push(
      await add(M.Equipment, i, {
        code: `DEMO-E${101 + i}`,
        name,
        status,
        category: await M.EquipmentCategory.findOne({ name: category }),
        registrationNumber: /Tractor|Combine/.test(category)
          ? `DEMO-REG-${101 + i}`
          : undefined,
        currentLocation: status === 'In Use' ? 'Boriavi' : 'Anand depot',
        purchaseDate: days(-540 - i * 20),
        purchaseCostPaise: cost,
        engineHours: 420 + i * 15,
        notes: 'Demo machine',
      }),
    );
  }
  const services = [
    // machine, kind, work, status, started or due (days ago), cost
    [7, 'Preventive', 'Replace diesel filter', 'Completed', 5, 60000],
    [3, 'Breakdown', 'Replace drive belt', 'Completed', 12, 145000],
    [5, 'Breakdown', 'Replace pump seal', 'In Progress', 1, 0],
    [6, 'Breakdown', 'Repair cutter bar', 'Planned', 2, 0],
    [8, 'Preventive', 'Engine oil change', 'Planned', -10, 0],
    [0, 'Preventive', 'Engine oil and filter change', 'Completed', 45, 185000],
    [1, 'Preventive', 'Replace rotavator blades', 'Completed', 70, 220000],
    [2, 'Breakdown', 'Repair seed metering unit', 'Completed', 95, 90000],
  ];
  const records = [];
  for (const [i, row] of services.entries()) {
    const [machine, kind, description, status, ago, costPaise] = row;
    const completed = status === 'Completed';
    records.push(
      await add(M.MaintenanceRecord, i, {
        equipment: fleet[machine],
        mechanic,
        kind,
        description,
        status,
        costPaise,
        dueAt: days(-ago),
        startedAt: status === 'Planned' ? undefined : days(-ago),
        completedAt: completed ? days(-ago + 0.25) : undefined,
        downtimeMinutes: completed ? 360 : 0,
        work: completed ? `${description}, tested and returned` : undefined,
        createdAt: days(-Math.abs(ago) - 2),
      }),
    );
  }
  for (const [i, [name, unitCostPaise, stock, record]] of [
    ['Diesel filter', 65000, 7, 0],
    ['Drive belt', 95000, 2, 1],
    ['Pump seal', 32000, 4, 2],
    ['Engine oil 5 L', 185000, 6, 5],
    ['Rotavator blade', 18000, 24, 6],
    ['Seed metering disc', 45000, 1, 7],
  ].entries()) {
    const maintenance = records[record];
    const part = await add(M.SparePart, i, {
      sku: `DEMO-P${101 + i}`,
      name,
      stock,
      reorderLevel: 3,
      unitCostPaise,
    });
    const movement = { part, unitCostPaise, performedBy: manager };
    await add(M.InventoryTransaction, i + '-buy', {
      ...movement,
      type: 'Purchase',
      quantity: stock + 1,
      createdAt: days(-120 + i * 3),
    });
    await add(M.InventoryTransaction, i + '-use', {
      ...movement,
      type: 'Consumption',
      quantity: -1,
      maintenance,
      equipment: maintenance.equipment,
      createdAt: maintenance.startedAt,
    });
  }
  return fleet;
}

const seasonOf = (date) => {
  const month = date.getMonth() + 1;
  const year = date.getFullYear();
  if (month >= 6 && month <= 10) return `Kharif ${year}`;
  if (month >= 4 && month <= 5) return `Zaid ${year}`;
  return `Rabi ${month <= 3 ? year - 1 : year}`;
};

// The first bookings show today's work; later ones are history, then future requests.
const today = [
  { status: 'In Progress', start: -1 / 24 },
  { status: 'Confirmed', start: 1, allocated: true },
  { status: 'Pending', start: 2 },
  { status: 'In Progress', start: -4 / 24 },
  { status: 'Cancelled', start: -1 },
  { status: 'Awaiting confirmation', start: -1 },
];
const completedUntil = 36;
const total = 46;
function plan(i) {
  if (today[i]) return today[i];
  if (i < completedUntil)
    return { status: 'Completed', start: -7 - (i - 6) * 6 };
  // A tool booking that is ready to check out today.
  if (i === 39) return { status: 'Confirmed', start: -1 / 24 };
  return {
    status: i < 41 ? 'Confirmed' : 'Pending',
    start: i - completedUntil + 2,
  };
}

async function seedRentals(farms, fleet, { manager, operators }) {
  const services = await Promise.all(
    [
      'Tractor + Rotavator',
      'Seed Drill',
      'Combine Harvester',
      'Small Tools',
    ].map((name) =>
      M.RentalService.findOne({ name, deletedAt: null }).orFail(),
    ),
  );
  const machines = [[fleet[0], fleet[1]], [fleet[2]], [fleet[3]], [fleet[4]]];
  // Work is added newest first, so meter readings count down from today's reading.
  const meters = new Map();
  for (let i = 0; i < total; i++) {
    const { farmer, field } = farms[i % farms.length];
    const { status, start, allocated } = plan(i);
    const kind = i % 4;
    const tool = kind === 3;
    const service = services[kind];
    const acres = field.areaAcres;
    const hours = tool ? 24 : [3 + (i % 3), acres, acres / 2][kind];
    const area = kind === 0 ? hours : acres;
    const quantity = { Hour: hours, Acre: area, Day: 1 }[service.unit];
    const startAt = days(start);
    const endAt = new Date(+startAt + hours * hour);
    const worked = ['Completed', 'Awaiting confirmation'].includes(status);
    const running = status === 'In Progress';
    const requestedAt = new Date(Math.min(+startAt, now) - 72 * hour);
    const confirmed = !['Pending', 'Cancelled'].includes(status);
    const discountPaise = i % 9 === 8 ? 20000 : 0;
    const history = [];
    if (confirmed)
      history.push({
        action: 'confirm',
        actor: manager,
        at: new Date(+requestedAt + 4 * hour),
      });
    if (status === 'Cancelled')
      history.push({
        action: 'cancel',
        reason: 'Rain made the field too wet',
        actor: manager,
        at: days(-1.5),
      });
    const booking = await add(M.Booking, i, {
      number: `DEMO-B${101 + i}`,
      farmer,
      field,
      service,
      startAt,
      endAt,
      status: status === 'Awaiting confirmation' ? 'In Progress' : status,
      agreedRatePaise: service.currentRatePaise,
      rateUnit: service.unit,
      rateVersion: service.rateVersion,
      quantity,
      discountPaise,
      source: ['Phone', 'WhatsApp', 'Walk-in', 'Missed call'][(i >> 1) % 4],
      priority: 1 + (i % 3),
      season: seasonOf(startAt),
      groupReference: i >= 41 && i <= 43 ? 'DEMO village group' : undefined,
      allocated: running || Boolean(allocated),
      history,
      createdBy: manager,
      createdAt: requestedAt,
    });
    if (!worked && !running && !allocated) continue;

    const equipment = tool ? fleet[running ? 10 : 4] : machines[kind][0];
    for (const machine of tool ? [equipment] : machines[kind])
      await add(M.MachineAssignment, i + '-' + machine.code, {
        booking,
        equipment: machine,
        startAt,
        endAt,
        status: worked ? 'Released' : 'Assigned',
      });
    const bill = {
      number: `DEMO-INV${101 + i}`,
      farmer,
      booking,
      equipment,
      agreedRatePaise: booking.agreedRatePaise,
      unit: service.unit,
      quantity,
      discountPaise,
    };
    let chargesPaise = 0;
    if (tool) {
      // Tools are checked out against a deposit and have no field job.
      const damaged = i === 15;
      chargesPaise = damaged ? 5000 : 0;
      await add(M.Deposit, i, {
        booking,
        farmer,
        equipment,
        method: i % 8 === 3 ? 'Cash' : 'UPI',
        condition: 'Clean and working',
        checkedOutAt: startAt,
        dueAt: endAt,
        amountPaise: 20000,
        ...(worked && {
          returnedAt: endAt,
          returnCondition: damaged ? 'Nozzle cracked' : 'Good',
          damagePaise: chargesPaise,
          latePaise: 0,
          deductionPaise: chargesPaise,
          refundedPaise: 20000 - chargesPaise,
          status: damaged ? 'Adjusted' : 'Refunded',
        }),
      });
    } else {
      const employee = operators[i % 2];
      await add(M.OperatorAssignment, i, {
        booking,
        employee,
        startAt,
        endAt,
        status: worked ? 'Released' : 'Assigned',
      });
      const endReading = meters.get(equipment.id) ?? equipment.engineHours;
      const startReading = worked ? endReading - hours : endReading;
      if (worked) meters.set(equipment.id, startReading);
      const litres = Math.round(hours * [4.5, 4, 11][kind]);
      const job = await add(M.Job, i, {
        booking,
        field,
        employee,
        equipment,
        status: allocated ? 'Scheduled' : status,
        notes: 'Demo field service',
        createdAt: new Date(+requestedAt + 5 * hour),
        ...(!allocated && { startedAt: startAt, startReading }),
        ...(worked && {
          completedAt: endAt,
          endReading,
          workingHours: hours,
          areaAcres: area,
          fuelLitres: litres,
        }),
      });
      if (!worked) continue;
      const measurement = await add(M.JobMeasurement, i, {
        job,
        quantity,
        unit: service.unit,
        recordedBy: manager,
        recordedAt: endAt,
        ...(status === 'Completed' && {
          confirmedAt: new Date(+endAt + hour),
          confirmedByName: farmer.name,
        }),
      });
      await add(M.FuelRecord, i, {
        job,
        equipment,
        employee,
        litres,
        engineHours: startReading,
        costPaise: litres * 9200,
        recordedBy: manager,
        date: startAt,
      });
      Object.assign(bill, { job, measurement });
    }
    if (status !== 'Completed') continue;

    const subtotalPaise = Math.round(quantity * booking.agreedRatePaise);
    const totalPaise = subtotalPaise - discountPaise + chargesPaise;
    const issuedAt = new Date(+endAt + hour);
    const partly = [9, 14].includes(i);
    const unpaid = [6, 13, 18].includes(i);
    const paidPaise = unpaid ? 0 : partly ? totalPaise / 2 : totalPaise;
    const invoice = await add(M.Invoice, i, {
      ...bill,
      chargesPaise,
      subtotalPaise,
      totalPaise,
      paidPaise,
      status: unpaid ? 'Issued' : partly ? 'Partially Paid' : 'Paid',
      issuedAt,
      dueAt: new Date(+issuedAt + 7 * 24 * hour),
      createdAt: issuedAt,
    });
    const receipt = { invoice, farmer, receivedBy: manager };
    if (chargesPaise)
      await add(M.Payment, i + '-deposit', {
        ...receipt,
        amountPaise: chargesPaise,
        method: 'Deposit',
        idempotencyKey: `demo-payment-${i}-deposit`,
        paidAt: endAt,
      });
    if (paidPaise)
      await add(M.Payment, i, {
        ...receipt,
        amountPaise: paidPaise - chargesPaise,
        method: ['Cash', 'UPI', 'UPI', 'Bank Transfer', 'Card'][i % 5],
        reference: `DEMO-PAY-${i}`,
        idempotencyKey: `demo-payment-${i}`,
        paidAt: new Date(+issuedAt + (i % 4) * 24 * hour),
      });
  }
}

async function seedAccounts(fleet, { manager, employees }) {
  for (let month = 0; month < 6; month++) {
    const date = days(-3 - month * 30);
    const entry = { date, recordedBy: manager };
    await add(M.Expense, 'emi-' + month, {
      ...entry,
      category: 'Tractor EMI',
      description: `Demo instalment for ${fleet[0].name}`,
      equipment: fleet[0],
      amountPaise: 1450000,
      method: 'Bank Transfer',
    });
    await add(M.Expense, 'machine-' + month, {
      ...entry,
      category: 'Machine expense',
      description: ['Tyre repair', 'Insurance premium', 'Greasing'][month % 3],
      equipment: fleet[[3, 7, 0][month % 3]],
      amountPaise: [180000, 420000, 60000][month % 3],
      method: 'UPI',
    });
    await add(M.Expense, 'other-' + month, {
      ...entry,
      category: 'Other',
      description: 'Demo depot electricity',
      amountPaise: 210000 + month * 9000,
      method: 'Cash',
    });
  }
  await add(M.Expense, 'subsidy', {
    category: 'Subsidy',
    description: 'Demo equipment subsidy received',
    equipment: fleet[2],
    amountPaise: 2500000,
    method: 'Bank Transfer',
    date: days(-60),
    recordedBy: manager,
  });
  for (let ago = 1; ago <= 14; ago++) {
    // Work dates are days in India.
    const date = new Date(+days(-ago) + 5.5 * hour);
    if (date.getUTCDay() === 0) continue;
    const day = date.toISOString().slice(0, 10);
    for (const [i, employee] of employees.entries()) {
      const minutes = 420 + ((ago + i) % 4) * 30;
      const wagesPaise = Math.round((employee.hourlyRatePaise * minutes) / 60);
      const paidAt = ago > 7 ? days(-ago + 3) : undefined;
      const attendance = await add(Attendance, `${i}-${ago}`, {
        employee,
        day,
        minutes,
        wagesPaise,
        recordedBy: manager,
        paidAt,
      });
      if (paidAt)
        await add(M.Expense, `wages-${i}-${ago}`, {
          category: 'Wages',
          description: 'Attendance ' + day,
          employee,
          attendance,
          amountPaise: wagesPaise,
          method: 'Cash',
          date: paidAt,
          recordedBy: manager,
        });
    }
  }
}

async function seedMessages({ manager, employees }) {
  // Notifications are personal, so each owner who can sign in gets a set.
  const owners = await M.User.find({
    role: 'Owner',
    active: true,
    deletedAt: null,
  });
  for (const user of [manager, ...owners])
    for (const [i, [title, message]] of [
      ['Payment follow-up · DEMO-INV107', 'Demo: the invoice is unpaid.'],
      ['Reorder DEMO-P106', 'Demo: Seed metering disc, 1 left in stock.'],
      ['New job assignment', 'Demo: DEMO-B102 is scheduled for tomorrow.'],
      ['Service assigned', 'Demo: Breakdown · Repair cutter bar'],
      ['Payment follow-up · DEMO-INV119', 'Demo: the invoice is overdue.'],
    ].entries())
      await add(M.Notification, `${user.id}-${i}`, {
        user,
        title,
        message,
        readAt: i > 2 ? days(-1) : undefined,
        createdAt: days(-0.1 - i * 0.6),
      });
  for (const [i, [action, resource, summary]] of [
    ['start', 'jobs', 'Demo: DEMO-B101 started'],
    ['checkout', 'deposits', 'Demo: tool checked out for DEMO-B104'],
    ['payment', 'payments', 'Demo: payment for DEMO-INV108'],
    ['finish', 'jobs', 'Demo: DEMO-B106 measured'],
    ['cancel', 'bookings', 'Demo: DEMO-B105 cancelled'],
    ['allocate', 'bookings', 'Demo: DEMO-B102 allocated'],
    ['confirm', 'bookings', 'Demo: DEMO-B102 confirmed'],
    ['beginRepair', 'maintenance', 'Demo: pump seal replacement started'],
    ['attendance', 'attendance', 'Demo: attendance recorded'],
    ['stock', 'inventory', 'Demo: stock received'],
  ].entries())
    await add(M.AuditLog, 'event-' + i, {
      actor: i % 3 ? manager : employees[1].user,
      action,
      resource,
      summary,
      createdAt: days(-0.02 - i * 0.12),
    });
}

try {
  const uri = new URL(env.MONGODB_URI);
  if (
    env.NODE_ENV !== 'development' ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(uri.hostname) ||
    !uri.pathname.slice(1)
  )
    throw new Error('Demo data requires a named local development database.');
  await connectDatabase();
  const team = await seedTeam();
  await seedCatalog(team.manager);
  const farms = await seedFarms();
  const fleet = await seedFleet(team.mechanic, team.manager);
  await seedRentals(farms, fleet, team);
  await seedAccounts(fleet, team);
  await seedMessages(team);
  console.log(
    `Demo data ready in ${mongoose.connection.name}. Added ${inserted} demo records plus any missing catalog entries.`,
  );
} finally {
  await mongoose.disconnect();
}
