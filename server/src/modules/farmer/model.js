import mongoose from 'mongoose';
const { Schema } = mongoose;
const farmer = { type: Schema.Types.ObjectId, ref: 'Farmer', required: true };
/** One farmer's access to the portal. Kept apart from the customer record. */
export const FarmerAccess = mongoose.model(
  'FarmerAccess',
  new Schema(
    {
      farmer: { ...farmer, unique: true },
      // Raising it ends every session of this farmer.
      version: { type: Number, default: 0 },
      // The sign-in link from the office. It works once.
      linkHash: { type: String, select: false, index: true },
      linkUntil: Date,
      lastLoginAt: Date,
    },
    { timestamps: true, strict: 'throw' },
  ),
);
/** One emailed code. Kept for a day, so that codes can be counted. */
const challenge = new Schema(
  {
    farmer,
    tokenHash: { type: String, required: true, unique: true },
    codeHash: { type: String, select: false },
    attempts: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
    createdAt: { type: Date, default: Date.now, expires: 24 * 3600 },
  },
  { strict: 'throw' },
);
challenge.index({ farmer: 1, createdAt: -1 });
export const FarmerChallenge = mongoose.model('FarmerChallenge', challenge);
