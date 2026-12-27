import { FarmerAccess, FarmerChallenge } from './model.js';
/** Ends every portal session and withdraws an unused link and unused codes. */
export async function endSessions(farmer, session = null) {
  await FarmerAccess.updateOne(
    { farmer },
    { $inc: { version: 1 }, $unset: { linkHash: 1, linkUntil: 1 } },
    { session },
  );
  await FarmerChallenge.updateMany(
    { farmer },
    { $unset: { codeHash: 1 } },
    { session },
  );
}
