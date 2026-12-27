import * as M from '../../models/index.js';
import { assert } from '../../utils/errors.js';
import { needsOperator } from '../automation/allocationEngine.js';
import { balanceOf, billPath, business } from '../billing/bill.js';
const hour = 3600000;
export const cancelHours = 12;
const known = { status: { $ne: 'Draft' } };
export const canCancel = (b) =>
  b.status === 'Pending' ||
  (b.status === 'Confirmed' && b.startAt - Date.now() > cancelHours * hour);
const bill = (invoice) => ({
  _id: invoice._id,
  number: invoice.number,
  status: invoice.status,
  issuedAt: invoice.issuedAt,
  dueAt: invoice.dueAt,
  totalPaise: invoice.totalPaise,
  paidPaise: invoice.paidPaise,
  balancePaise: balanceOf(invoice),
  service: invoice.booking?.service?.name,
  path: billPath(invoice),
});
/** What a farmer may know about bookings. Internal notes and costs stay out. */
async function describe(bookings) {
  const booking = { $in: bookings.map((b) => b._id) };
  const [jobs, machines, invoices] = await Promise.all([
    M.Job.find({ booking, status: { $ne: 'Cancelled' } })
      .select(
        'booking equipment employee status startReading endReading startedAt completedAt',
      )
      .populate('equipment employee', 'name')
      .lean(),
    M.MachineAssignment.find({ booking, status: 'Assigned' })
      .populate('equipment', 'name')
      .lean(),
    M.Invoice.find({ booking, ...known }).lean(),
  ]);
  // The newest measurement of each job is the one that counts.
  const measured = await M.JobMeasurement.find({
    job: { $in: jobs.map((j) => j._id) },
  })
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  const of = (rows, b) => rows.filter((r) => b._id.equals(r.booking));
  return bookings.map((b) => {
    const [job] = of(jobs, b);
    const measurement = job && measured.findLast((m) => m.job.equals(job._id));
    const [invoice] = of(invoices, b);
    return {
      _id: b._id,
      number: b.number,
      status: b.status,
      service: b.service?.name,
      field: b.field && {
        identifier: b.field.identifier,
        location: b.field.location,
      },
      startAt: b.startAt,
      endAt: b.endAt,
      quantity: b.quantity,
      unit: b.rateUnit,
      ratePaise: b.agreedRatePaise,
      estimatePaise:
        b.estimatePaise ??
        Math.max(
          0,
          Math.round(b.quantity * b.agreedRatePaise) - (b.discountPaise || 0),
        ),
      waiting: b.status === 'Pending' && b.queue?.state === 'Waiting',
      canCancel: canCancel(b),
      // Finished work has released its machines; the job still names its own.
      machines: [
        ...new Set(
          [job, ...of(machines, b)]
            .map((row) => row?.equipment?.name)
            .filter(Boolean),
        ),
      ],
      operator: job?.employee?.name,
      work: job && {
        status: job.status,
        startedAt: job.startedAt,
        completedAt: job.completedAt,
        ...(measurement
          ? {
              measurement: measurement._id,
              quantity: measurement.quantity,
              unit: measurement.unit,
              startReading: job.startReading,
              endReading: job.endReading,
              confirmedAt: measurement.confirmedAt,
            }
          : {}),
      },
      bill: invoice && bill(invoice),
    };
  });
}
const load = (query) =>
  query
    .populate('service', 'name')
    .populate('field', 'identifier location')
    .lean();
export const bookings = async ({ farmer }) =>
  describe(
    await load(
      M.Booking.find({ farmer: farmer._id })
        .sort({ startAt: -1, _id: -1 })
        .limit(100),
    ),
  );
export async function oneBooking(farmer, _id) {
  const row = await load(M.Booking.findOne({ _id, farmer: farmer._id }));
  assert(row, 404, 'Booking not found.');
  return (await describe([row]))[0];
}
export const bills = async ({ farmer }) =>
  (
    await M.Invoice.find({ farmer: farmer._id, ...known })
      .populate({
        path: 'booking',
        select: 'service',
        populate: { path: 'service', select: 'name' },
      })
      .sort({ issuedAt: -1, _id: -1 })
      .limit(200)
      .lean()
  ).map(bill);
export async function home({ farmer }) {
  const mine = { farmer: farmer._id };
  const [open, coming, waiting] = await Promise.all([
    M.Invoice.find({ ...mine, status: { $in: ['Issued', 'Partially Paid'] } })
      .sort({ dueAt: 1, issuedAt: 1 })
      .lean(),
    load(
      M.Booking.find({
        ...mine,
        $or: [
          { status: 'In Progress' },
          {
            status: { $in: ['Pending', 'Confirmed'] },
            endAt: { $gt: new Date() },
          },
        ],
      })
        .sort({ startAt: 1 })
        .limit(10),
    ),
    M.Job.find({
      status: 'Awaiting confirmation',
      booking: { $in: await M.Booking.distinct('_id', mine) },
    }).distinct('booking'),
  ]);
  const toConfirm = await load(M.Booking.find({ _id: { $in: waiting } }));
  // Work waiting for an answer is shown by itself, not as a coming booking.
  const later = coming.filter((b) => !waiting.some((w) => w.equals(b._id)));
  return {
    duePaise: open.reduce((sum, i) => sum + balanceOf(i), 0),
    openBills: open.length,
    nextBill: open[0] && bill(open[0]),
    toConfirm: await describe(toConfirm),
    coming: await describe(later.slice(0, 3)),
  };
}
export async function me({ farmer }) {
  const [village, fields, seller] = await Promise.all([
    M.Village.findById(farmer.village).select('name district').lean(),
    M.Field.find({ farmer: farmer._id, deletedAt: null })
      .select('identifier areaAcres location crop')
      .sort({ identifier: 1 })
      .lean(),
    business(),
  ]);
  return {
    name: farmer.name,
    phone: farmer.phone,
    email: farmer.email,
    language: farmer.language || 'English',
    village: village && [village.name, village.district].join(', '),
    fields,
    business: {
      name: seller.name,
      phone: seller.phone,
      address: seller.address,
    },
  };
}
export const services = async () =>
  (
    await M.RentalService.find({ active: true, deletedAt: null, unit: 'Hour' })
      .populate('categories', 'name')
      .sort({ name: 1 })
      .lean()
  ).map((s) => ({
    _id: s._id,
    name: s.name,
    description: s.description,
    ratePaise: s.currentRatePaise,
    categories: (s.categories || []).map((c) => ({ name: c.name })),
    operator: needsOperator(s),
  }));
