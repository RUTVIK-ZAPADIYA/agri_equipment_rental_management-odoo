import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import { z } from 'zod';
import { connectDatabase } from './config/db.js';
import { User } from './models/index.js';
import { seedCatalog } from './seed-catalog.js';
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
  await seedCatalog(owner);
  console.log(
    'Default categories and rental services are ready. No customer or financial data was generated.',
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
