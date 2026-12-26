import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { app } from '../../src/app.js';
import * as M from '../../src/models/index.js';
import { env } from '../../src/config/env.js';
import { connectDatabase } from '../../src/config/db.js';
import { closeMailbox, deliveredCode } from './mailbox.js';
export const hour = 3600000;
const password = 'Automation-test-2026';
export const call = (agent, method, path, body, headers = {}) =>
  agent[method]('/api/v1' + path)
    .set('Origin', env.CLIENT_ORIGIN)
    .set(headers)
    .send(body);
export const post = (agent, path, body, headers) =>
  call(agent, 'post', path, body, headers);
export const op = (agent, name, body, headers) =>
  post(agent, '/operations/' + name, body, headers);
export const get = (agent, path) => agent.get('/api/v1' + path);
export async function account(role, name = role.toLowerCase()) {
  const email = name + '@automation.test';
  const user = await M.User.create({
    name,
    email,
    role,
    passwordHash: await bcrypt.hash(password, 4),
  });
  const agent = request.agent(app);
  const first = await post(agent, '/auth/login', { email, password });
  await post(agent, '/auth/verify-otp', {
    challengeId: first.body.data.challengeId,
    otp: deliveredCode(email),
  }).expect(200);
  return { user, agent, email };
}
/** Signed-in people, two operators, a mechanic, a farmer, a field and a service. */
export async function buildWorld() {
  await connectDatabase();
  const people = {};
  const as = {};
  const join = async (role, name) => {
    const person = await account(role, name);
    if (['Operator', 'Mechanic'].includes(role))
      person.employee = await M.Employee.create({
        name: name || role,
        phone: '9999999999',
        jobTitle: role,
        user: person.user._id,
      });
    people[name || role.toLowerCase()] = person;
    as[name || role.toLowerCase()] = person.agent;
  };
  for (const role of ['Owner', 'Manager', 'Staff', 'Mechanic'])
    await join(role);
  await join('Operator', 'amar');
  await join('Operator', 'bina');
  const village = await M.Village.create({
    name: 'Gondal',
    district: 'Rajkot',
    state: 'Gujarat',
    distanceKm: 5,
  });
  const farmer = await M.Farmer.create({
    name: 'Field customer',
    phone: '9888888888',
    email: 'farmer@automation.test',
    village: village._id,
  });
  const field = await M.Field.create({
    farmer: farmer._id,
    village: village._id,
    areaAcres: 10,
    identifier: 'North',
    location: 'Behind the school',
  });
  const category = await M.EquipmentCategory.create({ name: 'Tractor' });
  const service = await M.RentalService.create({
    name: 'Ploughing',
    unit: 'Hour',
    currentRatePaise: 10000,
    categories: [category._id],
  });
  let sequence = 0;
  const machine = (extra = {}) =>
    M.Equipment.create({
      name: 'Tractor ' + ++sequence,
      category: category._id,
      code: 'T' + sequence,
      engineHours: 100 + sequence,
      ...extra,
    });
  // Always inside the working day, so a test never depends on when it runs.
  const day = new Date(Date.now() + 19800000);
  day.setUTCHours(0, 0, 0, 0);
  const at = (days, hours) =>
    new Date(+day - 19800000 + days * 24 * hour + hours * hour);
  const book = async (start, end, extra = {}) => {
    const { body } = await post(extra.agent || as.staff, '/bookings', {
      farmer: farmer.id,
      field: field.id,
      service: service.id,
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      quantity: 2,
      ...extra,
      agent: undefined,
    }).expect(201);
    return M.Booking.findById(body.data._id);
  };
  return {
    people,
    as,
    village,
    farmer,
    field,
    category,
    service,
    machine,
    at,
    book,
  };
}
export async function closeWorld() {
  if (mongoose.connection.name?.startsWith('agri_test_'))
    await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  await closeMailbox();
}
