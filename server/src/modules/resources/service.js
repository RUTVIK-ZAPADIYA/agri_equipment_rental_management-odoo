import bcrypt from 'bcrypt';
import * as M from '../../models/index.js';
import { definitions } from './model.js';
import { atomic } from '../../config/db.js';
import { assert } from '../../utils/errors.js';
import { audit, difference } from '../../services/audit.js';
import {
  accountDetails,
  assertDelegable,
  ensureEmployee,
  linkEmployee,
  linkFarmer,
  unlinkEmployee,
} from '../users/service.js';
import { allows } from '../../config/permissions.js';
import { endSessions } from '../farmer/sessions.js';
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const live = { deletedAt: null };
export async function list(resource, query) {
  const { model, search, populate } = definitions[resource];
  const filter = { ...live };
  if (query.search)
    filter.$or = search.map((field) => ({
      [field]: { $regex: escapeRegex(query.search), $options: 'i' },
    }));
  for (const key of ['village', 'farmer', 'category', 'status', 'role'])
    if (query[key] && model.schema.path(key)) filter[key] = query[key];
  if (query.active && model.schema.path('active'))
    filter.active = query.active === 'true';
  if (query.can && resource === 'users') {
    const team = await model
      .find({ ...live, active: true })
      .select('role permissionGrants permissionRevokes');
    filter._id = {
      $in: team.filter((u) => allows(u, query.can)).map((u) => u._id),
    };
  }
  const [items, total] = await Promise.all([
    model
      .find(filter)
      .populate(populate)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    model.countDocuments(filter),
  ]);
  for (const item of items) {
    delete item.tokenVersion;
    delete item.passwordHash;
    delete item.__v;
    // Private details are for the person’s own profile page.
    if (resource === 'users')
      for (const key of ['dateOfBirth', 'address', 'city', 'state', 'pinCode'])
        delete item[key];
  }
  if (resource === 'users') await accountDetails(items);
  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}
export async function get(resource, recordId, session = null) {
  const record = await definitions[resource].model
    .findOne({ _id: recordId, ...live })
    .session(session);
  assert(record, 404, 'Record not found.');
  return record;
}
async function reference(model, recordId, session) {
  assert(
    await model
      .exists({
        _id: recordId,
        ...(model.schema.path('deletedAt') ? live : {}),
      })
      .session(session),
    422,
    `The selected ${model.modelName.toLowerCase()} is unavailable.`,
  );
}
/** Other equipment listed with a tractor is pulled by it, so a job needs both. */
export async function implementsAmong(categories, session = null) {
  const rows = await M.EquipmentCategory.find({
    _id: { $in: categories },
  }).session(session);
  return rows.some((c) => c.name === 'Tractor')
    ? rows.filter((c) => c.name !== 'Tractor').map((c) => c._id)
    : [];
}
async function prepare(resource, input, old, req, session) {
  const data = { ...input };
  if (
    ['farmers', 'fields'].includes(resource) &&
    data.village &&
    typeof data.village === 'object'
  ) {
    const location = data.village;
    let village = await M.Village.findOne({ ...live, ...location })
      .collation({ locale: 'en', strength: 2 })
      .session(session);
    if (!village) {
      assert(
        allows(req.user, 'villages:write'),
        403,
        'You cannot create villages.',
      );
      assert(
        data.areaBigha === undefined,
        422,
        'Add the village with its bigha conversion first, or enter acres.',
      );
      [village] = await M.Village.create([{ ...location, distanceKm: 0 }], {
        session,
      });
      await audit(req, 'create', 'villages', village, session);
    }
    data.village = village._id;
  }
  const merged = { ...old?.toObject(), ...data };
  if (['farmers', 'fields'].includes(resource))
    await reference(M.Village, merged.village, session);
  if (resource === 'fields') {
    await reference(M.Farmer, merged.farmer, session);
    assert(
      !(data.areaBigha !== undefined && data.areaAcres !== undefined),
      422,
      'Provide area in either acres or bigha.',
    );
    if (data.areaBigha !== undefined) {
      const village = await M.Village.findById(merged.village).session(session);
      assert(
        village.acresPerBigha > 0,
        422,
        'Configure acres per bigha for this village before converting.',
      );
      data.areaAcres = Number(
        (data.areaBigha * village.acresPerBigha).toFixed(8),
      );
    }
    delete data.areaBigha;
    assert(
      data.areaAcres > 0 || (old && old.areaAcres > 0),
      422,
      'Field area is required.',
    );
  }
  if (resource === 'equipment') {
    await reference(M.EquipmentCategory, merged.category, session);
    if (old && data.engineHours !== undefined)
      assert(
        data.engineHours >= old.engineHours,
        422,
        'Engine hours cannot decrease.',
      );
    if (old && data.status && data.status !== old.status) {
      assert(
        !(await M.MachineAssignment.exists({
          equipment: old._id,
          status: 'Assigned',
        }).session(session)),
        409,
        'Release active machine assignments before changing equipment status.',
      );
      if (['Available', 'Reserved', 'In Use'].includes(data.status))
        assert(
          !(await M.MaintenanceRecord.exists({
            equipment: old._id,
            status: { $in: ['In Progress', 'Awaiting approval'] },
          }).session(session)),
          409,
          'Complete active maintenance first.',
        );
    }
  }
  if (resource === 'rental-services') {
    for (const category of merged.categories)
      await reference(M.EquipmentCategory, category, session);
    const same = (a, b) =>
      a.length === b.length &&
      a.every((c) => b.map(String).includes(String(c)));
    if (
      data.implementCategories === undefined &&
      (!old ||
        old.implementCategories === undefined ||
        !same(merged.categories, old.categories))
    ) {
      data.implementCategories = await implementsAmong(
        merged.categories,
        session,
      );
      merged.implementCategories = data.implementCategories;
    }
    const attached = (merged.implementCategories || []).map(String);
    const all = merged.categories.map(String);
    assert(
      attached.every((c) => all.includes(c)) &&
        (!attached.length || attached.length < all.length),
      422,
      'Implements must be some, not all, of the equipment categories.',
    );
    const pricingChanged =
      !old ||
      (data.currentRatePaise !== undefined &&
        data.currentRatePaise !== old.currentRatePaise) ||
      (data.unit && data.unit !== old.unit);
    if (pricingChanged) {
      assert(
        allows(req.user, 'rates:write'),
        403,
        'You cannot change rental pricing.',
      );
      assert(
        !old || data.rateReason?.length >= 3,
        422,
        'Provide a reason for the rate change.',
      );
    }
  }
  if (resource === 'users') {
    if (data.role && old && data.role !== old.role) {
      // Extra access was given for the previous role, so it does not carry over.
      data.permissionGrants = [];
      data.permissionRevokes = [];
    }
    assertDelegable(req.user, old, merged);
    await linkFarmer(req, data, old, merged, session);
    if (old?.registrationStatus === 'Pending Approval' && data.active === true)
      data.registrationStatus = 'Approved';
    if (old && String(old._id) === req.user.id)
      assert(
        (!data.role || data.role === 'Owner') && data.active !== false,
        409,
        'You cannot remove your own owner access.',
      );
    if (data.password) {
      data.passwordHash = await bcrypt.hash(data.password, 12);
      delete data.password;
    }
    if (
      old &&
      (data.passwordHash ||
        (data.role !== undefined && data.role !== old.role) ||
        (data.email !== undefined && data.email !== old.email) ||
        (data.active !== undefined && data.active !== old.active))
    )
      data.tokenVersion = old.tokenVersion + 1;
  }
  return data;
}
export async function save(resource, input, recordId, req) {
  return atomic(async (session) => {
    const old = recordId ? await get(resource, recordId, session) : null;
    const { employee, ...fields } = input;
    const data = await prepare(
      resource,
      resource === 'users' ? fields : input,
      old,
      req,
      session,
    );
    const reason = data.rateReason;
    delete data.rateReason;
    const pricingChanged =
      resource === 'rental-services' &&
      (!old ||
        (data.currentRatePaise !== undefined &&
          data.currentRatePaise !== old.currentRatePaise) ||
        (data.unit && data.unit !== old.unit));
    if (pricingChanged && old) data.rateVersion = old.rateVersion + 1;
    const model = definitions[resource].model;
    // Explicit nulls clear optional fields without storing empty unique strings.
    const unset = {};
    for (const [key, value] of Object.entries(data)) {
      if (value === null) {
        unset[key] = 1;
        delete data[key];
      }
    }
    let record;
    if (old) {
      const condition = { _id: old._id, updatedAt: old.updatedAt, ...live };
      record = await model.findOneAndUpdate(
        condition,
        { $set: data, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
        { returnDocument: 'after', runValidators: true, session },
      );
      assert(record, 409, 'This record changed. Refresh and try again.');
    } else [record] = await model.create([data], { session });
    if (pricingChanged)
      await M.RentalRate.create(
        [
          {
            service: record._id,
            ratePaise: record.currentRatePaise,
            unit: record.unit,
            version: record.rateVersion,
            changedBy: req.user._id,
            reason: reason || 'Initial rate',
          },
        ],
        { session },
      );
    if (resource === 'users') {
      if (old && record.role !== old.role) await unlinkEmployee(old, session);
      // A new password, address, farmer or status also counts in the portal.
      if (
        old?.farmer &&
        (record.tokenVersion !== old.tokenVersion ||
          !old.farmer.equals(record.farmer))
      )
        await endSessions(old.farmer, session);
      if (employee) await linkEmployee(req, record, employee, session);
      else await ensureEmployee(req, record, session);
    }
    await audit(
      req,
      old ? 'update' : 'create',
      resource,
      record,
      session,
      old && difference(old, { ...data, ...unset }),
    );
    return record;
  });
}
export async function remove(resource, recordId, req) {
  return atomic(async (session) => {
    const record = await get(resource, recordId, session);
    if (resource === 'users') assertDelegable(req.user, record, record);
    const links = {
      villages: [
        [M.Farmer, 'village', live],
        [M.Field, 'village', live],
      ],
      farmers: [
        [M.Field, 'farmer', live],
        [M.Booking, 'farmer', {}],
        [M.Invoice, 'farmer', {}],
      ],
      fields: [
        [M.Booking, 'field', {}],
        [M.Job, 'field', {}],
      ],
      equipment: [
        [M.MachineAssignment, 'equipment', { status: 'Assigned' }],
        [
          M.MaintenanceRecord,
          'equipment',
          {
            status: {
              $in: ['Reported', 'Planned', 'In Progress', 'Awaiting approval'],
            },
          },
        ],
      ],
      'rental-services': [
        [
          M.Booking,
          'service',
          { status: { $in: ['Pending', 'Confirmed', 'In Progress'] } },
        ],
      ],
    };
    for (const [model, key, filter] of links[resource] || [])
      assert(
        !(await model
          .exists({ [key]: record._id, ...filter })
          .session(session)),
        409,
        `This record is referenced by ${model.modelName.toLowerCase()} records and cannot be deactivated.`,
      );
    if (resource === 'users')
      assert(
        record.id !== req.user.id,
        409,
        'You cannot deactivate your own account.',
      );
    record.deletedAt = new Date();
    if (resource === 'users') {
      record.active = false;
      record.tokenVersion += 1;
      if (record.farmer) await endSessions(record.farmer, session);
      record.set('farmer', undefined);
    }
    await record.save({ session });
    await audit(req, 'deactivate', resource, record, session);
  });
}
export async function history(resource, recordId, user) {
  const record = await get(resource, recordId);
  if (resource === 'farmers') {
    const [bookings, payments, invoices, fields, outstanding] =
      await Promise.all([
        M.Booking.find({ farmer: recordId })
          .populate('service')
          .sort({ startAt: -1 })
          .limit(50),
        M.Payment.find({ farmer: recordId })
          .populate('invoice', 'number')
          .sort({ paidAt: -1 })
          .limit(50),
        M.Invoice.find({ farmer: recordId }).sort({ createdAt: -1 }).limit(50),
        M.Field.find({ farmer: recordId, ...live }).populate('village'),
        M.Invoice.aggregate([
          {
            $match: {
              farmer: record._id,
              status: { $in: ['Issued', 'Partially Paid'] },
            },
          },
          {
            $group: {
              _id: null,
              paise: { $sum: { $subtract: ['$totalPaise', '$paidPaise'] } },
            },
          },
        ]),
      ]);
    return {
      bookings,
      fields,
      ...(allows(user, 'billing:write')
        ? { payments, invoices, outstandingPaise: outstanding[0]?.paise || 0 }
        : {}),
      historyLimit: 50,
    };
  }
  if (resource === 'fields')
    return {
      jobs: await M.Job.find({ field: recordId })
        .populate('booking')
        .sort({ createdAt: -1 })
        .limit(50),
      bookings: await M.Booking.find({ field: recordId })
        .populate('service')
        .sort({ startAt: -1 })
        .limit(50),
      historyLimit: 50,
    };
  if (resource === 'equipment')
    return {
      ...(allows(user, 'accounts:write')
        ? {
            machineInvoices: await M.Invoice.find({ equipment: recordId })
              .sort({ issuedAt: -1 })
              .limit(50),
            machineExpenses: await M.Expense.find({
              equipment: recordId,
              category: { $ne: 'Subsidy' },
            })
              .sort({ date: -1 })
              .limit(50),
            fuel: await M.FuelRecord.find({ equipment: recordId })
              .sort({ date: -1 })
              .limit(50),
          }
        : {}),
      maintenance: await M.MaintenanceRecord.find({ equipment: recordId })
        .populate('mechanic', 'name')
        .sort({ createdAt: -1 })
        .limit(50),
      historyLimit: 50,
    };
  if (resource === 'rental-services')
    return {
      rates: await M.RentalRate.find({ service: recordId })
        .populate('changedBy', 'name')
        .sort({ version: -1 })
        .limit(50),
      historyLimit: 50,
    };
  if (resource === 'villages')
    return {
      farmers: await M.Farmer.find({ village: recordId, ...live })
        .sort({ name: 1 })
        .limit(50),
      farmerCount: await M.Farmer.countDocuments({
        village: recordId,
        ...live,
      }),
      historyLimit: 50,
    };
}
