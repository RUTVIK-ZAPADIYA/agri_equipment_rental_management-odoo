import * as M from '../../models/index.js';
import { ownEmployee } from '../operations/jobs.js';
const open = [
  'Scheduled',
  'In Progress',
  'Awaiting confirmation',
  'Awaiting verification',
  'Returned',
];
/**
 * What an operator carries into the field. Fields are chosen one by one:
 * no rates, discounts, invoices or other people's work.
 */
function summary(job, duty) {
  const booking = job.booking;
  const field = job.field || booking.field;
  const village = field?.village || booking.farmer?.village;
  return {
    _id: job._id,
    number: booking.number,
    status: job.status,
    // Jobs allocated before duties existed have none.
    duty: duty && {
      number: duty.number,
      state: duty.duty,
      assignedAt: duty.createdAt,
      acknowledgedAt: duty.acknowledgedAt,
      enRouteAt: duty.enRouteAt,
      reason: duty.reason,
    },
    revision: job.revision || 0,
    startAt: booking.startAt,
    endAt: booking.endAt,
    service: booking.service?.name,
    unit: booking.rateUnit,
    expectedQuantity: booking.quantity,
    farmer: booking.farmer && {
      name: booking.farmer.name,
      phone: booking.farmer.phone,
      alternatePhone: booking.farmer.alternatePhone,
    },
    village: village && {
      name: village.name,
      district: village.district,
      state: village.state,
      latitude: village.latitude,
      longitude: village.longitude,
    },
    field: field && {
      identifier: field.identifier,
      areaAcres: field.areaAcres,
      location: field.location,
      crop: field.crop,
      soilType: field.soilType,
      notes: field.notes,
    },
    equipment: job.equipment && {
      _id: job.equipment._id,
      name: job.equipment.name,
      code: job.equipment.code,
      registrationNumber: job.equipment.registrationNumber,
      engineHours: job.equipment.engineHours,
      status: job.equipment.status,
      imageUrl: job.equipment.imageUrl,
    },
    instructions: job.instructions,
    reviewNote: job.reviewNote,
    photosRequired: job.photosRequired,
    requiresVerification: job.requiresVerification,
    photos: job.photos,
    progress: job.progress,
    startReading: job.startReading,
    endReading: job.endReading,
    areaAcres: job.areaAcres,
    fuelLitres: job.fuelLitres,
    workingHours: job.workingHours,
    notes: job.notes,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
  };
}
const load = (filter) =>
  M.Job.find(filter)
    .populate({
      path: 'booking',
      select: 'number startAt endAt quantity rateUnit farmer service field',
      populate: [
        {
          path: 'farmer',
          select: 'name phone alternatePhone village',
          populate: { path: 'village' },
        },
        { path: 'service', select: 'name' },
        { path: 'field', populate: { path: 'village' } },
      ],
    })
    .populate({ path: 'field', populate: { path: 'village' } })
    .populate('equipment')
    .lean();
export async function operatorWork(req) {
  const employee = await ownEmployee(req);
  const syncedAt = new Date();
  if (!employee) return { employee: null, jobs: [], syncedAt };
  const mine = { employee: employee._id };
  const [active, done] = await Promise.all([
    load({ ...mine, status: { $in: open } }),
    load({ ...mine, status: { $in: ['Completed', 'Cancelled'] } })
      .sort({ updatedAt: -1 })
      .limit(30),
  ]);
  const jobs = [...active, ...done].filter((j) => j.booking);
  const duties = await M.OperatorAssignment.find({
    ...mine,
    job: { $in: jobs.map((j) => j._id) },
  }).lean();
  const byJob = new Map(duties.map((d) => [String(d.job), d]));
  return {
    employee: { _id: employee._id, name: employee.name },
    jobs: jobs
      .map((job) => summary(job, byJob.get(String(job._id))))
      .sort((a, b) => a.startAt - b.startAt),
    syncedAt,
  };
}
