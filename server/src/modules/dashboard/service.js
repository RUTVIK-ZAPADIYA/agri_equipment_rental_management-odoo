import {
  Farmer,
  Village,
  Equipment,
  Booking,
  Job,
  Invoice,
  Payment,
  AuditLog,
} from '../../models/index.js';
import { summary } from '../operations/accounts.js';
export async function dashboard() {
  const live = { deletedAt: null };
  const [
    farmers,
    villages,
    equipment,
    available,
    inUse,
    upcoming,
    activeJobs,
    pending,
    revenue,
    activities,
    trend,
    equipmentStatus,
    financial,
  ] = await Promise.all([
    Farmer.countDocuments(live),
    Village.countDocuments(live),
    Equipment.countDocuments(live),
    Equipment.countDocuments({ ...live, status: 'Available' }),
    Equipment.countDocuments({ ...live, status: 'In Use' }),
    Booking.find({
      status: { $in: ['Pending', 'Confirmed'] },
      startAt: { $gte: new Date() },
    })
      .populate('farmer', 'name')
      .populate('service', 'name')
      .sort({ startAt: 1 })
      .limit(8),
    Job.countDocuments({ status: 'In Progress' }),
    Invoice.aggregate([
      { $match: { status: { $in: ['Issued', 'Partially Paid'] } } },
      {
        $group: {
          _id: null,
          amountPaise: { $sum: { $subtract: ['$totalPaise', '$paidPaise'] } },
          count: { $sum: 1 },
        },
      },
    ]),
    Payment.aggregate([
      { $group: { _id: null, amountPaise: { $sum: '$amountPaise' } } },
    ]),
    AuditLog.find().populate('actor', 'name').sort({ createdAt: -1 }).limit(8),
    Payment.aggregate([
      {
        $match: {
          paidAt: {
            $gte: new Date(
              new Date().getFullYear(),
              new Date().getMonth() - 5,
              1,
            ),
          },
        },
      },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m', date: '$paidAt' } },
          amountPaise: { $sum: '$amountPaise' },
        },
      },
      { $sort: { _id: 1 } },
    ]),
    Equipment.aggregate([
      { $match: live },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    summary(),
  ]);
  const upcomingCount = await Booking.countDocuments({
    status: { $in: ['Pending', 'Confirmed'] },
    startAt: { $gte: new Date() },
  });
  return {
    stats: {
      farmers,
      villages,
      equipment,
      available,
      inUse,
      upcomingBookings: upcomingCount,
      activeJobs,
      expensesPaise: financial.expensesPaise,
      utilizationPercent: equipment ? Math.round((inUse / equipment) * 100) : 0,
      pendingPaymentsPaise: pending[0]?.amountPaise || 0,
      pendingInvoiceCount: pending[0]?.count || 0,
      revenuePaise: revenue[0]?.amountPaise || 0,
    },
    upcoming,
    activities,
    trend,
    equipmentStatus,
  };
}
