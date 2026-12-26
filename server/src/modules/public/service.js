import * as M from '../../models/index.js';

/**
 * Everything the public website may know about the business. Fields are chosen
 * one by one: no farmer, booking, registration, cost or location records.
 */
export async function siteCatalog() {
  const live = { deletedAt: null };
  const [services, categories, fleet, villages, farmers] = await Promise.all([
    M.RentalService.find({ ...live, active: true })
      .populate('categories', 'name')
      .sort({ createdAt: 1, _id: 1 })
      .lean(),
    M.EquipmentCategory.find().lean(),
    M.Equipment.aggregate([
      { $match: live },
      {
        $group: {
          _id: '$category',
          total: { $sum: 1 },
          available: {
            $sum: { $cond: [{ $eq: ['$status', 'Available'] }, 1, 0] },
          },
        },
      },
    ]),
    M.Village.find(live).sort({ district: 1, name: 1 }).lean(),
    M.Farmer.countDocuments(live),
  ]);
  const counts = new Map(fleet.map((row) => [String(row._id), row]));
  return {
    services: services.map((s) => ({
      id: String(s._id),
      name: s.name,
      description: s.description || '',
      unit: s.unit,
      ratePaise: s.currentRatePaise,
      categories: s.categories.map((c) => c.name),
    })),
    fleet: categories.map((c) => ({
      category: c.name,
      total: counts.get(String(c._id))?.total ?? 0,
      available: counts.get(String(c._id))?.available ?? 0,
    })),
    villages: villages.map((v) => ({
      id: String(v._id),
      name: v.name,
      district: v.district,
      state: v.state,
      latitude: v.latitude ?? null,
      longitude: v.longitude ?? null,
    })),
    stats: {
      farmers,
      villages: villages.length,
      equipment: fleet.reduce((sum, row) => sum + row.total, 0),
      services: services.length,
    },
  };
}
