import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { z } from 'zod';
import { connectDatabase } from './config/db.js';
import {
  User,
  EquipmentCategory,
  RentalService,
  RentalRate,
} from './models/index.js';
try {
  await connectDatabase();
  const email = z.email().parse(process.env.SEED_OWNER_EMAIL);
  let owner = await User.findOne({ email });
  if (!owner) {
    const password = z
      .string()
      .min(12)
      .max(72)
      .parse(process.env.SEED_OWNER_PASSWORD);
    owner = await User.create({
      name: 'Business Owner',
      email,
      role: 'Owner',
      passwordHash: await bcrypt.hash(password, 12),
    });
    console.log(`Created owner: ${email}`);
  } else console.log('Owner already exists; credentials unchanged.');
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
  console.log(
    'Default categories and rental services are ready. No customer or financial data was generated.',
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
