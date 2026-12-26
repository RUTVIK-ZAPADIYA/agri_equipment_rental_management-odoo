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
  // Every rental is charged by the hour.
  const defaults = [
    ['Tractor + Rotavator', 100000, ['Tractor', 'Rotavator']],
    ['Seed Drill', 90000, ['Seed Drill']],
    ['Combine Harvester', 400000, ['Combine Harvester']],
    ['Small Tools', 1250, ['Battery Sprayer', 'Water Pump', 'Other']],
  ];
  for (const [name, currentRatePaise, categoryNames] of defaults) {
    let service = await RentalService.findOne({ name });
    if (!service)
      service = await RentalService.create({
        name,
        currentRatePaise,
        unit: 'Hour',
        // Small tools go out without an operator, against a deposit.
        withOperator: name !== 'Small Tools',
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
