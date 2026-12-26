import mongoose from 'mongoose';
const schema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    tokenHash: { type: String, required: true, unique: true },
    codeHash: { type: String, select: false },
    email: { type: String, required: true },
    tokenVersion: { type: Number, required: true },
    state: {
      type: String,
      enum: ['sending', 'issued', 'consumed', 'failed', 'locked'],
      required: true,
    },
    attempts: { type: Number, default: 0, min: 0 },
    expiresAt: { type: Date, required: true },
    credentialVerifiedAt: { type: Date, required: true },
    lastSentAt: { type: Date, required: true },
    windowStartedAt: { type: Date, required: true },
    sendCount: { type: Number, required: true },
    purgeAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true, strict: 'throw' },
);
export const LoginChallenge = mongoose.model('LoginChallenge', schema);
