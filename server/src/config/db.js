import mongoose from 'mongoose';
import { env } from './env.js';
export async function connectDatabase() {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  const hello = await mongoose.connection.db.admin().command({ hello: 1 });
  mongoose.connection.supportsTransactions = Boolean(
    hello.setName || hello.msg === 'isdbgrid',
  );
  if (
    env.NODE_ENV === 'production' &&
    !mongoose.connection.supportsTransactions
  ) {
    await mongoose.disconnect();
    throw new Error(
      'Production requires a MongoDB replica set or sharded cluster for transactions.',
    );
  }
  await Promise.all(
    Object.values(mongoose.models).map((model) => model.init()),
  );
}
export async function atomic(work) {
  if (!mongoose.connection.supportsTransactions) return work(null);
  return mongoose.connection.transaction(async (session) => work(session));
}
