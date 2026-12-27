import mongoose from 'mongoose';
const schema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    phone: { type: String, trim: true, maxlength: 20 },
    // A village the office serves, or the name typed for one it does not list.
    village: { type: mongoose.Schema.Types.ObjectId, ref: 'Village' },
    villageName: { type: String, trim: true, maxlength: 100 },
    passwordHash: { type: String, select: false },
    tokenHash: { type: String, required: true, unique: true },
    codeHash: { type: String, select: false },
    state: {
      type: String,
      enum: ['sending', 'issued', 'failed', 'locked', 'consumed'],
      required: true,
    },
    attempts: { type: Number, default: 0, min: 0 },
    expiresAt: { type: Date, required: true },
    startedAt: { type: Date, required: true },
    lastSentAt: { type: Date, required: true },
    windowStartedAt: { type: Date, required: true },
    sendCount: { type: Number, required: true },
    purgeAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true, strict: 'throw' },
);
export const RegistrationRequest = mongoose.model(
  'RegistrationRequest',
  schema,
);
