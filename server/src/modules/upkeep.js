import mongoose from 'mongoose';
import * as M from '../models/index.js';
import { atomic } from '../config/db.js';
import { implementsAmong } from './resources/service.js';
import { chargeByHour } from './hourly.js';
import { ensureEmployee } from './users/service.js';
/**
 * Completes records written by earlier versions. Runs at every start, changes
 * only what is missing or invalid, and finds nothing to do afterwards.
 */
export async function repairRecords() {
  // Several writes belong together, which needs transactions.
  if (!mongoose.connection.supportsTransactions) return {};
  const done = {};
  // The driver is used directly: these fields are read-only or invalid today.
  done.requestTimes = (
    await M.Booking.collection.updateMany({ requestedAt: { $exists: false } }, [
      { $set: { requestedAt: { $ifNull: ['$createdAt', '$startAt'] } } },
    ])
  ).modifiedCount;
  done.accounts = (
    await M.User.collection.updateMany(
      {
        registrationStatus: {
          $exists: true,
          $nin: ['Approved', 'Pending Approval'],
        },
        active: true,
      },
      { $set: { registrationStatus: 'Approved' } },
    )
  ).modifiedCount;
  done.services = 0;
  for (const service of await M.RentalService.find({
    'categories.1': { $exists: true },
    implementCategories: { $exists: false },
    deletedAt: null,
  })) {
    const { modifiedCount } = await M.RentalService.updateOne(
      { _id: service._id, implementCategories: { $exists: false } },
      { implementCategories: await implementsAmong(service.categories) },
    );
    done.services += modifiedCount;
  }
  done.hourlyCharging = await chargeByHour();
  done.employees = 0;
  const linked = await M.Employee.distinct('user');
  for (const user of await M.User.find({
    _id: { $nin: linked },
    role: { $in: ['Operator', 'Mechanic'] },
    active: true,
    deletedAt: null,
  })) {
    const made = await atomic((session) => ensureEmployee({}, user, session));
    if (made) done.employees += 1;
  }
  const changes = Object.entries(done).filter(([, count]) => count);
  if (changes.length)
    console.log(
      'Repaired older records: ' +
        changes.map(([what, count]) => `${what} ${count}`).join(', '),
    );
  return done;
}
