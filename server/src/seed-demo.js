import { createHash, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { connectDatabase } from './config/db.js';
import * as M from './models/index.js';
import { LoginChallenge } from './modules/auth/model.js';
import { RegistrationRequest } from './modules/auth/registration-model.js';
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
  return { manager, operators: employees.slice(1, 3), mechanic: employees[3] };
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
        soilType: ['Loam', 'Clay', 'Sandy loam'][j],
      });
      farms.push({ farmer, field });
    }
  }
  return farms;
}

async function seedFleet(mechanic, manager) {
  const fleet = [];
  const machines = [
    ['Tractor', 'Mahindra 575 DI', 'In Use'],
    ['Rotavator', 'Shaktiman 6 ft', 'In Use'],
    ['Seed Drill', 'Nine-row seed drill', 'Reserved'],
    ['Combine Harvester', 'Preet 987', 'Available'],
    ['Battery Sprayer', '16 L sprayer', 'Available'],
    ['Water Pump', 'Kirloskar 5 HP', 'Under Maintenance'],
    ['Straw Reaper', 'Straw reaper 7 ft', 'Out of Service'],
    ['Tractor', 'Swaraj 744 FE', 'Available'],
  ];
  for (const [i, [category, name, status]] of machines.entries()) {
    fleet.push(
      await add(M.Equipment, i, {
        code: `DEMO-E${101 + i}`,
        name,
        status,
        category: await M.EquipmentCategory.findOne({ name: category }),
        currentLocation: status === 'In Use' ? 'Boriavi' : 'Anand depot',
        purchaseDate: days(-540),
        engineHours: 420 + i * 15,
      }),
    );
  }
  for (const [i, [name, unitCostPaise, stock]] of [
    ['Diesel filter', 65000, 7],
    ['Drive belt', 95000, 2],
    ['Pump seal', 32000, 4],
  ].entries()) {
    const maintenance = await add(M.MaintenanceRecord, i, {
      equipment: [fleet[7], fleet[3], fleet[5]][i],
      mechanic,
      description: `Demo: replace ${name.toLowerCase()}`,
      status: i === 2 ? 'In Progress' : 'Completed',
      costPaise: unitCostPaise + 50000,
      dueAt: days(i === 2 ? 1 : -4),
      completedAt: i === 2 ? undefined : days(-5),
    });
    const part = await add(M.SparePart, i, {
      sku: `DEMO-P${101 + i}`,
      name,
      stock,
      reorderLevel: 3,
      unitCostPaise,
    });
    await add(M.InventoryTransaction, i + '-buy', {
      part,
      type: 'Purchase',
      quantity: stock + 1,
      unitCostPaise,
      performedBy: manager,
    });
    await add(M.InventoryTransaction, i + '-use', {
      part,
      type: 'Consumption',
      quantity: -1,
      maintenance,
      unitCostPaise,
      performedBy: manager,
    });
  }
  return fleet;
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
  for (const [i, { farmer, field }] of farms.entries()) {
    const status =
      ['In Progress', 'Confirmed', 'Pending', 'Confirmed', 'Cancelled'][i] ||
      'Completed';
    const startAt =
      i === 0 ? new Date(now - hour) : days(i < 4 ? i : -1 - (i - 4) * 12);
    const service = services[i % 4];
    const quantity =
      service.unit === 'Day'
        ? 1
        : service.unit === 'Hour'
          ? 3
          : field.areaAcres;
    const endAt = new Date(
      startAt.getTime() + hour * (service.unit === 'Day' ? 24 : quantity),
    );
    const booking = await add(M.Booking, i, {
      number: `DEMO-B${101 + i}`,
      farmer,
      field,
      service,
      startAt,
      endAt,
      status,
      agreedRatePaise: service.currentRatePaise,
      rateUnit: service.unit,
      rateVersion: service.rateVersion,
      quantity,
      createdBy: manager,
    });
    if (status === 'Pending') continue;
    const completed = status === 'Completed';
    const job = await add(M.Job, i, {
      booking,
      field,
      status: status === 'Confirmed' ? 'Scheduled' : status,
      startedAt: completed || i === 0 ? startAt : undefined,
      completedAt: completed ? endAt : undefined,
      notes: 'Demo field service',
    });
    if (status === 'Cancelled') continue;
    for (const equipment of machines[i % 4])
      await add(M.MachineAssignment, i + '-' + equipment.code, {
        booking,
        equipment,
        startAt,
        endAt,
        status: completed ? 'Released' : 'Assigned',
      });
    await add(M.OperatorAssignment, i, {
      booking,
      employee: operators[i % 2],
      startAt,
      endAt,
    });
    await add(M.Deposit, i, {
      booking,
      farmer,
      amountPaise: 20000,
      refundedPaise: completed ? 20000 : 0,
      status: completed ? 'Refunded' : 'Held',
    });
    if (!completed) continue;
    await add(M.JobMeasurement, i, {
      job,
      quantity,
      unit: service.unit,
      recordedBy: manager,
      recordedAt: endAt,
    });
    if (i % 4 !== 3) {
      const litres = quantity * 3;
      const costPaise = litres * 9200;
      await add(M.FuelRecord, i, {
        job,
        equipment: machines[i % 4][0],
        litres,
        costPaise,
        recordedBy: manager,
        date: startAt,
      });
      await add(M.Expense, i, {
        category: 'Fuel',
        description: `Diesel for ${booking.number}`,
        amountPaise: costPaise,
        date: startAt,
        recordedBy: manager,
      });
    }
    const totalPaise = quantity * booking.agreedRatePaise;
    const paidPaise = i === 5 ? 0 : i === 6 ? totalPaise / 2 : totalPaise;
    const invoice = await add(M.Invoice, i, {
      number: `DEMO-INV${101 + i}`,
      farmer,
      booking,
      subtotalPaise: totalPaise,
      totalPaise,
      paidPaise,
      status:
        paidPaise === 0
          ? 'Issued'
          : paidPaise === totalPaise
            ? 'Paid'
            : 'Partially Paid',
      issuedAt: endAt,
      dueAt: new Date(endAt.getTime() + 7 * 24 * hour),
    });
    if (paidPaise)
      await add(M.Payment, i, {
        invoice,
        farmer,
        amountPaise: paidPaise,
        method: ['Cash', 'UPI', 'Bank Transfer', 'Card'][i % 4],
        reference: `DEMO-PAY-${i}`,
        idempotencyKey: `demo-payment-${i}`,
        receivedBy: manager,
        paidAt: endAt,
      });
  }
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
  await add(M.Notification, 'booking', {
    user: team.manager,
    title: 'Demo booking confirmed',
    message: 'DEMO-B102 is scheduled for seed drilling.',
  });
  await add(M.AuditLog, 'demo', {
    action: 'seed',
    resource: 'demo',
    summary: 'Loaded sample farms, rentals and financial records.',
  });
  console.log(
    `Demo data ready in ${mongoose.connection.name}. Added ${inserted} demo records plus any missing catalog entries.`,
  );
} finally {
  await mongoose.disconnect();
}
