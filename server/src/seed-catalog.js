import {
  EquipmentCategory,
  RentalService,
  RentalRate,
} from './models/index.js';

export async function seedCatalog(owner) {
  for (const name of [
    'Tractor',
    'Rotavator',
    'Seed Drill',
    'Combine Harvester',
    'Straw Reaper',
    'Battery Sprayer',
    'Water Pump',
    'Other',
  ])
    await EquipmentCategory.updateOne(
      { name },
      { $setOnInsert: { name } },
      { upsert: true },
    );
  const defaults = [
    ['Tractor + Rotavator', 100000, 'Hour', ['Tractor', 'Rotavator']],
    ['Seed Drill', 90000, 'Acre', ['Seed Drill']],
    ['Combine Harvester', 200000, 'Acre', ['Combine Harvester']],
    ['Small Tools', 30000, 'Day', ['Battery Sprayer', 'Water Pump', 'Other']],
  ];
  for (const [name, currentRatePaise, unit, categoryNames] of defaults) {
    let service = await RentalService.findOne({ name });
    if (!service)
      service = await RentalService.create({
        name,
        currentRatePaise,
        unit,
        categories: (
          await EquipmentCategory.find({ name: { $in: categoryNames } })
        ).map((c) => c._id),
      });
    // A rotavator is pulled by the tractor, so this work needs one of each.
    if (name === 'Tractor + Rotavator')
      await RentalService.updateOne(
        { _id: service._id, implementCategories: { $exists: false } },
        {
          $set: {
            implementCategories: (
              await EquipmentCategory.find({ name: 'Rotavator' })
            ).map((c) => c._id),
          },
        },
      );
    await RentalRate.updateOne(
      { service: service._id, version: service.rateVersion },
      {
        $setOnInsert: {
          service: service._id,
          version: service.rateVersion,
          ratePaise: service.currentRatePaise,
          unit: service.unit,
          changedBy: owner._id,
          reason: 'Initial configured rate',
        },
      },
      { upsert: true },
    );
  }
}
