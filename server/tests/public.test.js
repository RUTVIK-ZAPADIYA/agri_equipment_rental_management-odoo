import { beforeAll, afterAll, test, expect } from '@jest/globals';
import request from 'supertest';
import mongoose from 'mongoose';
import { app } from '../src/app.js';
import * as M from '../src/models/index.js';
import { connectDatabase } from '../src/config/db.js';
import { closeMailbox } from './helpers/mailbox.js';
import { schemas } from '../src/validators/resources.js';

beforeAll(async () => {
  await connectDatabase();
  if (!mongoose.connection.name.startsWith('agri_test_'))
    throw new Error('Refusing to run outside a test database.');
  const [tractor, pump] = await M.EquipmentCategory.create([
    { name: 'Tractor' },
    { name: 'Water Pump' },
  ]);
  const village = await M.Village.create({
    name: 'Vasad',
    district: 'Anand',
    state: 'Gujarat',
    latitude: 22.45,
    longitude: 73.07,
    notes: 'private village note',
  });
  await M.Farmer.create({
    name: 'Private Farmer',
    phone: '5550001111',
    village,
  });
  await M.Equipment.create([
    {
      code: 'SECRET-1',
      name: 'One',
      category: tractor,
      registrationNumber: 'REG-SECRET',
      purchaseCostPaise: 987654321,
      currentLocation: 'Private yard',
    },
    { code: 'T-2', name: 'Two', category: tractor, status: 'In Use' },
    { code: 'T-3', name: 'Gone', category: tractor, deletedAt: new Date() },
  ]);
  await M.RentalService.create([
    {
      name: 'Ploughing',
      unit: 'Hour',
      currentRatePaise: 123400,
      categories: [tractor],
    },
    { name: 'Hidden', unit: 'Day', currentRatePaise: 1, active: false },
    {
      name: 'Deleted',
      unit: 'Day',
      currentRatePaise: 1,
      deletedAt: new Date(),
    },
  ]);
  expect(pump.name).toBe('Water Pump');
}, 30000);
afterAll(async () => {
  if (mongoose.connection.readyState === 1)
    await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await closeMailbox();
});

test('visitors see configured rates, fleet counts and villages without signing in', async () => {
  const response = await request(app).get('/api/v1/public/catalog');
  expect(response.status).toBe(200);
  const { services, fleet, villages, stats } = response.body.data;
  expect(services).toEqual([
    expect.objectContaining({
      name: 'Ploughing',
      ratePaise: 123400,
      unit: 'Hour',
      categories: ['Tractor'],
    }),
  ]);
  expect(fleet).toEqual(
    expect.arrayContaining([
      { category: 'Tractor', total: 2, available: 1 },
      { category: 'Water Pump', total: 0, available: 0 },
    ]),
  );
  expect(villages[0]).toMatchObject({ name: 'Vasad', latitude: 22.45 });
  expect(stats).toEqual({ farmers: 1, villages: 1, equipment: 2, services: 1 });
});

test('the public catalogue never exposes private records', async () => {
  const { text } = await request(app).get('/api/v1/public/catalog');
  for (const secret of [
    'Private Farmer',
    '5550001111',
    'REG-SECRET',
    'SECRET-1',
    '987654321',
    'Private yard',
    'private village note',
  ])
    expect(text).not.toContain(secret);
});

test('village coordinates are optional and range checked', () => {
  const base = { name: 'A', district: 'B', state: 'C' };
  expect(schemas.villages.safeParse(base).success).toBe(true);
  expect(schemas.villages.safeParse({ ...base, latitude: null }).success).toBe(
    true,
  );
  expect(schemas.villages.safeParse({ ...base, latitude: 91 }).success).toBe(
    false,
  );
});
