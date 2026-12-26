import { beforeAll, afterAll, describe, test, expect } from '@jest/globals';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { app } from '../src/app.js';
import * as M from '../src/models/index.js';
import { connectDatabase } from '../src/config/db.js';
import { atomic } from '../src/config/db.js';
import { definitions } from '../src/modules/resources/model.js';
let owner, staff, manager, operator, mechanic;
let village,
  secondVillage,
  farmer,
  field,
  equipment,
  service,
  category,
  booking;
const origin = process.env.CLIENT_ORIGIN;
const password = 'Test-strong-password-2026';
const mutate = (agent, method, path, payload) =>
  agent[method](`/api/v1${path}`).set('Origin', origin).send(payload);
const create = (path, data, agent = owner) => mutate(agent, 'post', path, data);
const patch = (path, data, agent = owner) => mutate(agent, 'patch', path, data);
const remove = (path, agent = owner) => mutate(agent, 'delete', path);
const get = (path, agent = owner) => agent.get(`/api/v1${path}`);
beforeAll(async () => {
  await connectDatabase();
  if (!mongoose.connection.name.startsWith('agri_test_'))
    throw new Error(
      'Test database name must start with agri_test_; refusing to run.',
    );
  await Promise.all(
    Object.values(M)
      .filter((model) => model?.init)
      .map((model) => model.init()),
  );
  for (const role of ['Owner', 'Manager', 'Staff', 'Operator', 'Mechanic'])
    await M.User.create({
      name: `${role} User`,
      email: `${role.toLowerCase()}@agri.test`,
      role,
      passwordHash: await bcrypt.hash(password, 4),
    });
  [owner, manager, staff, operator, mechanic] = await Promise.all(
    ['owner', 'manager', 'staff', 'operator', 'mechanic'].map(async (role) => {
      const agent = request.agent(app);
      const response = await mutate(agent, 'post', '/auth/login', {
        email: `${role}@agri.test`,
        password,
      });
      expect(response.status).toBe(200);
      return agent;
    }),
  );
  category = await M.EquipmentCategory.create({ name: 'Tractor' });
}, 30000);
afterAll(async () => {
  if (
    mongoose.connection.readyState === 1 &&
    mongoose.connection.name.startsWith('agri_test_')
  )
    await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
describe('Authentication and HTTP security', () => {
  test('health reflects real MongoDB connection', async () => {
    expect((await request(app).get('/api/health')).body.data.database).toBe(
      'connected',
    );
  });
  test('rejects anonymous API access', async () => {
    expect((await request(app).get('/api/v1/farmers')).status).toBe(401);
  });
  test('sets HTTP-only SameSite cookie without returning JWT/hash', async () => {
    const result = await mutate(request(app), 'post', '/auth/login', {
      email: 'owner@agri.test',
      password,
    });
    expect(result.status).toBe(200);
    expect(result.headers['set-cookie'][0]).toContain('HttpOnly');
    expect(result.headers['set-cookie'][0]).toContain('SameSite=Strict');
    expect(result.body.data.token).toBeUndefined();
    expect(result.body.data.user.passwordHash).toBeUndefined();
  });
  test('rejects wrong password and unknown account consistently', async () => {
    for (const email of ['owner@agri.test', 'missing@agri.test']) {
      const r = await mutate(request(app), 'post', '/auth/login', {
        email,
        password: 'wrong',
      });
      expect(r.status).toBe(401);
      expect(r.body.error.message).toBe('Email or password is incorrect.');
    }
  });
  test('rejects wrong origin and absent origin on mutations', async () => {
    expect(
      (
        await owner
          .post('/api/v1/villages')
          .set('Origin', 'https://evil.example')
          .send({})
      ).status,
    ).toBe(403);
    expect((await owner.post('/api/v1/villages').send({})).status).toBe(403);
  });
  test('rejects MongoDB operators and unknown fields', async () => {
    expect((await create('/farmers', { name: { $ne: null } })).status).toBe(
      400,
    );
    expect(
      (
        await create('/villages', {
          name: 'Bad',
          district: 'D',
          state: 'S',
          secret: true,
        })
      ).status,
    ).toBe(422);
  });
  test('protects reads with role permissions', async () => {
    expect((await get('/dashboard', mechanic)).status).toBe(403);
    expect((await get('/equipment', mechanic)).status).toBe(200);
    expect((await get('/users', staff)).status).toBe(403);
  });
  test('validates pagination and IDs', async () => {
    for (const path of [
      '/farmers?page=0',
      '/farmers?limit=999',
      '/farmers/not-an-id',
    ])
      expect((await get(path)).status).toBe(422);
    expect(
      (await get(`/farmers/${new mongoose.Types.ObjectId()}`)).status,
    ).toBe(404);
  });
  test('provides Swagger and consistent unknown-route responses', async () => {
    const result = await request(app).get('/api/v1/openapi.json');
    expect(result.status).toBe(200);
    expect(result.body.paths['/farmers/{id}'].patch).toBeDefined();
    expect((await request(app).get('/no-such-api')).status).toBe(404);
  });
});
describe('Village management', () => {
  test('creates villages with explicit regional conversion', async () => {
    const r = await create('/villages', {
      name: 'Rampur',
      district: 'Anand',
      state: 'Gujarat',
      distanceKm: 12.5,
      acresPerBigha: 0.4,
    });
    expect(r.status).toBe(201);
    village = r.body.data;
    const other = await create('/villages', {
      name: 'Other',
      district: 'Anand',
      state: 'Gujarat',
    });
    expect(other.status).toBe(201);
    secondVillage = other.body.data;
  });
  test('rejects duplicates and negative distance', async () => {
    expect(
      (
        await create('/villages', {
          name: 'Rampur',
          district: 'Anand',
          state: 'Gujarat',
        })
      ).status,
    ).toBe(409);
    expect(
      (await patch(`/villages/${village._id}`, { distanceKm: -2 })).status,
    ).toBe(422);
  });
  test('supports update, search, pagination and profile', async () => {
    expect(
      (await patch(`/villages/${village._id}`, { distanceKm: 15 })).body.data
        .distanceKm,
    ).toBe(15);
    expect(
      (await get('/villages?search=Rampur&limit=1')).body.data.pagination.total,
    ).toBe(1);
    expect((await get(`/villages/${village._id}`)).status).toBe(200);
  });
});
describe('Farmer management and relationships', () => {
  test('creates farmer customer without internal account', async () => {
    const r = await create(
      '/farmers',
      {
        name: 'Kisan Patel',
        phone: '+91 9876543210',
        village: village._id,
        address: 'Near the lake',
      },
      staff,
    );
    expect(r.status).toBe(201);
    farmer = r.body.data;
    expect(await M.User.countDocuments()).toBe(5);
  });
  test('rejects missing, invalid and deleted references', async () => {
    expect(
      (
        await create('/farmers', {
          name: 'A',
          phone: 'bad',
          village: village._id,
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await create('/farmers', {
          name: 'A',
          phone: '9876543210',
          village: String(new mongoose.Types.ObjectId()),
        })
      ).status,
    ).toBe(422);
  });
  test('operator cannot mutate customers', async () => {
    expect(
      (await patch(`/farmers/${farmer._id}`, { name: 'No' }, operator)).status,
    ).toBe(403);
  });
  test('updates farmer and filters by village', async () => {
    expect(
      (await patch(`/farmers/${farmer._id}`, { alternatePhone: '9876543211' }))
        .status,
    ).toBe(200);
    const result = await get(`/farmers?village=${village._id}&search=Kisan`);
    expect(result.body.data.pagination.total).toBe(1);
    expect(result.body.data.items[0].village.name).toBe('Rampur');
    expect(
      (await get(`/farmers?village=${secondVillage._id}`)).body.data.pagination
        .total,
    ).toBe(0);
  });
  test('blocks deactivation of linked village', async () => {
    expect((await remove(`/villages/${village._id}`)).status).toBe(409);
  });
});
describe('Fields and local bigha conversion', () => {
  test('converts bigha with village-specific factor', async () => {
    const r = await create('/fields', {
      identifier: 'PLOT-1',
      farmer: farmer._id,
      village: village._id,
      areaBigha: 5,
    });
    expect(r.status).toBe(201);
    field = r.body.data;
    expect(field.areaAcres).toBe(2);
    expect(field.areaBigha).toBeUndefined();
  });
  test('rejects bigha without configured factor and ambiguous units', async () => {
    expect(
      (
        await create('/fields', {
          identifier: 'PLOT-2',
          farmer: farmer._id,
          village: secondVillage._id,
          areaBigha: 5,
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await create('/fields', {
          identifier: 'PLOT-2',
          farmer: farmer._id,
          village: village._id,
          areaAcres: 2,
          areaBigha: 5,
        })
      ).status,
    ).toBe(422);
  });
  test('supports multiple fields, update, history and soft deletion', async () => {
    const r = await create('/fields', {
      identifier: 'PLOT-2',
      farmer: farmer._id,
      village: village._id,
      areaAcres: 3,
    });
    expect(r.status).toBe(201);
    expect(
      (await patch(`/fields/${r.body.data._id}`, { areaAcres: 4 })).body.data
        .areaAcres,
    ).toBe(4);
    expect((await get(`/fields/${field._id}/history`)).body.data.jobs).toEqual(
      [],
    );
    expect((await remove(`/fields/${r.body.data._id}`)).status).toBe(200);
    expect((await get(`/fields/${r.body.data._id}`)).status).toBe(404);
  });
  test('rejects duplicate field IDs for same farmer', async () => {
    expect(
      (
        await create('/fields', {
          identifier: 'PLOT-1',
          farmer: farmer._id,
          village: village._id,
          areaAcres: 1,
        })
      ).status,
    ).toBe(409);
  });
});
describe('Equipment management', () => {
  test('lists categories and creates equipment with monetary precision', async () => {
    expect((await get('/equipment-categories')).body.data.length).toBe(1);
    const r = await create('/equipment', {
      code: 'TR-001',
      name: 'Field Tractor',
      category: String(category._id),
      purchaseCostPaise: 120000050,
      engineHours: 10,
      registrationNumber: 'GJ-01-AA-1234',
    });
    expect(r.status).toBe(201);
    equipment = r.body.data;
  });
  test('validates status, category, integer money and duplicate code', async () => {
    expect(
      (await patch(`/equipment/${equipment._id}`, { status: 'Flying' })).status,
    ).toBe(422);
    expect(
      (await patch(`/equipment/${equipment._id}`, { purchaseCostPaise: 1.5 }))
        .status,
    ).toBe(422);
    expect(
      (
        await patch(`/equipment/${equipment._id}`, {
          category: String(new mongoose.Types.ObjectId()),
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await create('/equipment', {
          code: 'TR-001',
          name: 'Duplicate',
          category: String(category._id),
        })
      ).status,
    ).toBe(409);
  });
  test('staff and mechanic cannot change fleet master data', async () => {
    for (const agent of [staff, mechanic])
      expect(
        (await patch(`/equipment/${equipment._id}`, { name: 'Changed' }, agent))
          .status,
      ).toBe(403);
  });
  test('allows status changes but prevents engine-hour rollback', async () => {
    expect(
      (await patch(`/equipment/${equipment._id}`, { engineHours: 9 })).status,
    ).toBe(422);
    expect(
      (
        await patch(`/equipment/${equipment._id}`, {
          status: 'Under Maintenance',
          engineHours: 11,
        })
      ).status,
    ).toBe(200);
    expect(
      (await get('/equipment?status=Under%20Maintenance')).body.data.pagination
        .total,
    ).toBe(1);
    expect(
      (await patch(`/equipment/${equipment._id}`, { status: 'Available' }))
        .status,
    ).toBe(200);
  });
  test('maintenance history uses database records', async () => {
    await M.MaintenanceRecord.create({
      equipment: equipment._id,
      description: 'Oil service',
      status: 'In Progress',
      costPaise: 125050,
    });
    expect(
      (await get(`/equipment/${equipment._id}/history`)).body.data
        .maintenance[0].costPaise,
    ).toBe(125050);
    expect(
      (await patch(`/equipment/${equipment._id}`, { status: 'In Use' })).status,
    ).toBe(409);
    await M.MaintenanceRecord.updateMany(
      { equipment: equipment._id },
      { status: 'Completed' },
    );
  });
  test('image upload validates file data and missing Cloudinary configuration', async () => {
    expect(
      (
        await owner
          .post(`/api/v1/equipment/${equipment._id}/image`)
          .set('Origin', origin)
          .attach('image', Buffer.from('not an image'), 'photo.png')
      ).status,
    ).toBe(422);
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(
      (
        await owner
          .post(`/api/v1/equipment/${equipment._id}/image`)
          .set('Origin', origin)
          .attach('image', png, 'photo.png')
      ).status,
    ).toBe(503);
  });
});
describe('Service pricing and agreed booking snapshots', () => {
  test('creates standard service and initial historical rate', async () => {
    const r = await create('/rental-services', {
      name: 'Tractor + Rotavator',
      categories: [String(category._id)],
      unit: 'Hour',
      currentRatePaise: 100000,
    });
    expect(r.status).toBe(201);
    service = r.body.data;
    expect(
      (await get(`/rental-services/${service._id}/history`)).body.data.rates[0]
        .ratePaise,
    ).toBe(100000);
  });
  test('staff cannot change rates', async () => {
    expect(
      (
        await patch(
          `/rental-services/${service._id}`,
          { currentRatePaise: 95000, rateReason: 'Group rate' },
          staff,
        )
      ).status,
    ).toBe(403);
  });
  test('books negotiated group pricing with reason and snapshot', async () => {
    const start = new Date(Date.now() + 86400000).toISOString();
    const end = new Date(Date.now() + 90000000).toISOString();
    const r = await create(
      '/bookings',
      {
        farmer: farmer._id,
        field: field._id,
        service: service._id,
        startAt: start,
        endAt: end,
        quantity: 2,
        negotiatedRatePaise: 90000,
        groupReference: 'Rampur collective',
        pricingReason: 'Five-farmer group',
      },
      manager,
    );
    expect(r.status).toBe(201);
    booking = r.body.data;
    expect(booking.agreedRatePaise).toBe(90000);
    expect(booking.rateVersion).toBe(1);
  });
  test('requires justification and permission for negotiated rates', async () => {
    const input = {
      farmer: farmer._id,
      service: service._id,
      startAt: new Date(Date.now() + 86400000).toISOString(),
      endAt: new Date(Date.now() + 90000000).toISOString(),
      quantity: 1,
      negotiatedRatePaise: 90000,
    };
    expect((await create('/bookings', input)).status).toBe(422);
    expect(
      (
        await create(
          '/bookings',
          { ...input, groupReference: 'group', pricingReason: 'Discount' },
          staff,
        )
      ).status,
    ).toBe(403);
  });
  test('updates rate history without changing agreed booking price', async () => {
    expect(
      (
        await patch(`/rental-services/${service._id}`, {
          currentRatePaise: 110000,
        })
      ).status,
    ).toBe(422);
    const r = await patch(
      `/rental-services/${service._id}`,
      { currentRatePaise: 110000, rateReason: 'New season price' },
      manager,
    );
    expect(r.status).toBe(200);
    expect(r.body.data.rateVersion).toBe(2);
    expect((await M.Booking.findById(booking._id)).agreedRatePaise).toBe(90000);
    expect(
      (await get(`/rental-services/${service._id}/history`)).body.data.rates
        .length,
    ).toBe(2);
  });
  test('standard booking uses current rate and validates interval and ownership', async () => {
    const input = {
      farmer: farmer._id,
      service: service._id,
      startAt: new Date(Date.now() + 172800000).toISOString(),
      endAt: new Date(Date.now() + 180000000).toISOString(),
      quantity: 1,
    };
    const r = await create('/bookings', input, staff);
    expect(r.status).toBe(201);
    expect(r.body.data.agreedRatePaise).toBe(110000);
    expect(
      (await create('/bookings', { ...input, endAt: input.startAt })).status,
    ).toBe(422);
    expect(
      (
        await create('/bookings', {
          ...input,
          field: String(new mongoose.Types.ObjectId()),
        })
      ).status,
    ).toBe(422);
  });
  test('blocks deactivation of service with pending bookings', async () => {
    expect((await remove(`/rental-services/${service._id}`)).status).toBe(409);
  });
});
describe('Live finance history, dashboard, notifications and audit', () => {
  test('aggregates all outstanding balances and actual payment revenue', async () => {
    const invoice = await M.Invoice.create({
      number: 'INV-TEST',
      farmer: farmer._id,
      booking: booking._id,
      subtotalPaise: 180000,
      totalPaise: 180000,
      paidPaise: 50000,
      status: 'Partially Paid',
    });
    await M.Payment.create({
      invoice: invoice._id,
      farmer: farmer._id,
      amountPaise: 50000,
      method: 'UPI',
      idempotencyKey: randomUUID(),
      receivedBy: booking.createdBy,
    });
    const r = await get(`/farmers/${farmer._id}/history`);
    expect(r.body.data.outstandingPaise).toBe(130000);
    expect(r.body.data.bookings.length).toBe(2);
    expect(r.body.data.payments[0].amountPaise).toBe(50000);
    const d = (await get('/dashboard')).body.data;
    expect(d.stats.revenuePaise).toBe(50000);
    expect(d.stats.pendingPaymentsPaise).toBe(130000);
    expect(d.stats.farmers).toBe(1);
    expect(d.stats.available).toBe(1);
    expect(d.stats.upcomingBookings).toBe(2);
    expect(d.trend[0].amountPaise).toBe(50000);
    expect(d.activities.length).toBeGreaterThan(0);
  });
  test('notifications are scoped to the current user', async () => {
    const user = await M.User.findOne({ role: 'Owner' });
    const n = await M.Notification.create({
      user: user._id,
      title: 'Test update',
      message: 'Your record was updated',
    });
    expect((await get('/notifications')).body.data.length).toBe(1);
    expect(
      (await patch(`/notifications/${n._id}/read`, {}, staff)).status,
    ).toBe(404);
    expect(
      (await patch(`/notifications/${n._id}/read`, {})).body.data.readAt,
    ).toBeTruthy();
  });
  test('audit logs cover master-data mutations without credentials', async () => {
    const logs = await M.AuditLog.find({ resource: 'farmers' }).lean();
    expect(logs.length).toBeGreaterThan(0);
    expect(JSON.stringify(logs)).not.toContain(password);
  });
});
describe('Team accounts and session revocation', () => {
  let newUser;
  test('only owner can create internal accounts and passwords are hashed', async () => {
    const payload = {
      name: 'New operator',
      email: 'new@agri.test',
      password,
      role: 'Operator',
    };
    expect((await create('/users', payload, manager)).status).toBe(403);
    const r = await create('/users', payload);
    expect(r.status).toBe(201);
    newUser = r.body.data;
    expect(newUser.passwordHash).toBeUndefined();
    const stored = await M.User.findById(newUser._id).select('+passwordHash');
    expect(stored.passwordHash).not.toBe(password);
    expect(await bcrypt.compare(password, stored.passwordHash)).toBe(true);
  });
  test('prevents own owner access removal', async () => {
    const me = (await get('/auth/me')).body.data.user;
    expect((await patch(`/users/${me._id}`, { role: 'Staff' })).status).toBe(
      409,
    );
    expect((await remove(`/users/${me._id}`)).status).toBe(409);
  });
  test('role changes invalidate previously issued cookies', async () => {
    const agent = request.agent(app);
    await mutate(agent, 'post', '/auth/login', {
      email: 'new@agri.test',
      password,
    });
    expect((await get('/auth/me', agent)).status).toBe(200);
    expect(
      (await patch(`/users/${newUser._id}`, { role: 'Mechanic' })).status,
    ).toBe(200);
    expect((await get('/auth/me', agent)).status).toBe(401);
  });
  test('logout revokes the saved token and clears cookie', async () => {
    const r = await mutate(request(app), 'post', '/auth/login', {
      email: 'new@agri.test',
      password,
    });
    const cookie = r.headers['set-cookie'][0].split(';')[0];
    const out = await request(app)
      .post('/api/v1/auth/logout')
      .set('Origin', origin)
      .set('Cookie', cookie);
    expect(out.status).toBe(200);
    expect(out.headers['set-cookie'][0]).toContain('Expires=Thu, 01 Jan 1970');
    expect(
      (await request(app).get('/api/v1/auth/me').set('Cookie', cookie)).status,
    ).toBe(401);
  });
});
describe('CRUD deactivation and schema integrity', () => {
  test('transaction capability matches the test deployment', () => {
    if (process.env.AGRI_EXPECT_TRANSACTIONS === 'true')
      expect(mongoose.connection.supportsTransactions).toBe(true);
    else
      expect(typeof mongoose.connection.supportsTransactions).toBe('boolean');
  });
  if (process.env.AGRI_EXPECT_TRANSACTIONS === 'true')
    test('transaction rolls back writes when a later operation fails', async () => {
      await expect(
        atomic(async (session) => {
          await M.Village.create(
            [{ name: 'Rolled back', district: 'Test', state: 'Test' }],
            { session },
          );
          throw new Error('Simulated downstream failure');
        }),
      ).rejects.toThrow('Simulated downstream failure');
      expect(await M.Village.countDocuments({ name: 'Rolled back' })).toBe(0);
    });
  test.each([
    'farmers',
    'villages',
    'fields',
    'equipment',
    'rental-services',
    'users',
  ])(
    'can deactivate unreferenced %s without losing history',
    async (resource) => {
      const payloads = {
        farmers: {
          name: 'Temporary farmer',
          phone: '9876543219',
          village: village._id,
        },
        villages: { name: 'Temporary village', district: 'D', state: 'S' },
        fields: {
          identifier: 'TEMP',
          farmer: farmer._id,
          village: village._id,
          areaAcres: 1,
        },
        equipment: {
          code: 'TEMP',
          name: 'Temporary machine',
          category: String(category._id),
        },
        'rental-services': {
          name: 'Temporary service',
          currentRatePaise: 30000,
          unit: 'Day',
        },
        users: {
          name: 'Temporary user',
          email: 'temp@agri.test',
          password,
          role: 'Staff',
        },
      };
      const r = await create(`/${resource}`, payloads[resource]);
      expect(r.status).toBe(201);
      expect((await remove(`/${resource}/${r.body.data._id}`)).status).toBe(
        200,
      );
      expect((await get(`/${resource}/${r.body.data._id}`)).status).toBe(404);
      expect(
        (await definitions[resource].model.findById(r.body.data._id)).deletedAt,
      ).toBeTruthy();
    },
  );
  test('all requested domain collections have timestamped schemas', () => {
    expect(Object.keys(M).sort()).toEqual(
      [
        'User',
        'Employee',
        'Farmer',
        'Village',
        'Field',
        'EquipmentCategory',
        'Equipment',
        'RentalService',
        'RentalRate',
        'Booking',
        'MachineAssignment',
        'OperatorAssignment',
        'Job',
        'JobMeasurement',
        'FuelRecord',
        'MaintenanceRecord',
        'SparePart',
        'InventoryTransaction',
        'Invoice',
        'Payment',
        'Deposit',
        'Expense',
        'Notification',
        'AuditLog',
      ].sort(),
    );
    for (const model of Object.values(M)) {
      expect(model.schema.path('createdAt')).toBeDefined();
      expect(model.schema.path('updatedAt')).toBeDefined();
    }
  });
  test('financial models reject fractional paise', async () => {
    const expense = new M.Expense({
      category: 'Fuel',
      description: 'Test',
      amountPaise: 1.1,
      recordedBy: booking.createdBy,
    });
    await expect(expense.validate()).rejects.toThrow();
  });
});
