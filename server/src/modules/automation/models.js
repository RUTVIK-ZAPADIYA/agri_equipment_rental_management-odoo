import mongoose from 'mongoose';
const { Schema } = mongoose;
const ref = (name, required = false) => ({
  type: Schema.Types.ObjectId,
  ref: name,
  required,
});
const text = (required = false, maxlength = 500) => ({
  type: String,
  trim: true,
  maxlength,
  required,
});
/** What a row is about. The label keeps it readable after the record changes. */
const entity = {
  model: text(),
  id: Schema.Types.ObjectId,
  label: text(),
};
function model(name, shape, indexes = [], prepare) {
  const schema = new Schema(shape, {
    timestamps: true,
    strict: 'throw',
    toJSON: {
      transform: (_doc, value) => {
        delete value.__v;
        delete value.secret;
        delete value.tokenHash;
        return value;
      },
    },
  });
  prepare?.(schema);
  for (const [fields, options] of indexes) schema.index(fields, options);
  return mongoose.model(name, schema);
}
/** One document. Only the values the Owner changed are stored; see settings.js. */
export const AutomationSettings = model('AutomationSettings', {
  key: { type: String, default: 'automation', unique: true },
  values: { type: Schema.Types.Mixed, default: {} },
  version: { type: Number, default: 1 },
  updatedBy: ref('User'),
});
const queueRow = {
  attempts: { type: Number, default: 0 },
  lastAttemptAt: Date,
  nextAt: { type: Date, default: Date.now },
  leaseUntil: Date,
  error: text(),
};
/** Internal events, written in the same transaction as the change they describe. */
export const AutomationEvent = model(
  'AutomationEvent',
  {
    type: text(true),
    key: { type: String, unique: true, sparse: true },
    entity,
    payload: Schema.Types.Mixed,
    actor: ref('User'),
    status: {
      type: String,
      enum: ['Queued', 'Processing', 'Done', 'Failed'],
      default: 'Queued',
    },
    ...queueRow,
    result: text(),
    completedAt: Date,
  },
  [
    [{ status: 1, nextAt: 1 }, {}],
    [{ createdAt: -1 }, {}],
  ],
);
/** Every automated decision and why it was taken. Append-only. */
export const AutomationRun = model(
  'AutomationRun',
  {
    number: { type: String, required: true, unique: true },
    key: { type: String, unique: true, sparse: true },
    workflow: text(true),
    trigger: text(),
    entity,
    before: Schema.Types.Mixed,
    after: Schema.Types.Mixed,
    decision: text(true),
    reason: text(false, 1000),
    resources: Schema.Types.Mixed,
    considered: Schema.Types.Mixed,
    status: {
      type: String,
      enum: ['Succeeded', 'Waiting', 'Proposed', 'Escalated', 'Failed'],
      required: true,
    },
    attempt: { type: Number, default: 1 },
    // Empty when the system acted on its own.
    actor: ref('User'),
  },
  [
    [{ createdAt: -1 }, {}],
    [{ 'entity.id': 1, createdAt: -1 }, {}],
    [{ status: 1, createdAt: -1 }, {}],
  ],
  (schema) => {
    const refuse = () => {
      throw new Error('Automation records cannot be changed.');
    };
    schema.pre(
      [
        'updateOne',
        'updateMany',
        'replaceOne',
        'findOneAndUpdate',
        'findOneAndReplace',
        'findOneAndDelete',
        'deleteOne',
        'deleteMany',
      ],
      refuse,
    );
    schema.pre('save', function () {
      if (!this.isNew) refuse();
    });
  },
);
/** The email queue. A row commits together with the change it reports. */
export const Delivery = model(
  'Delivery',
  {
    number: { type: String, required: true, unique: true },
    key: { type: String, unique: true, sparse: true },
    event: text(true),
    channel: { type: String, enum: ['Email'], default: 'Email' },
    recipient: {
      user: ref('User'),
      farmer: ref('Farmer'),
      name: text(),
      role: text(),
      address: text(true),
    },
    entity,
    subject: text(true),
    payload: Schema.Types.Mixed,
    // Single-use links. Never returned by the API, removed once sent.
    secret: { type: String, select: false },
    status: {
      type: String,
      enum: ['Queued', 'Sending', 'Sent', 'Failed', 'Expired'],
      default: 'Queued',
    },
    ...queueRow,
    sentAt: Date,
    expiresAt: Date,
    retriedBy: ref('User'),
  },
  [
    [{ status: 1, nextAt: 1 }, {}],
    [{ createdAt: -1 }, {}],
    [{ 'entity.id': 1, createdAt: -1 }, {}],
  ],
);
/** A browser that shows notifications while the portal is closed. */
export const PushDevice = model(
  'PushDevice',
  {
    user: ref('User', true),
    // The sign-in it belongs to; a later sign-out ends it.
    tokenVersion: { type: Number, required: true },
    endpoint: { type: String, required: true, unique: true },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    seenAt: Date,
  },
  [[{ user: 1, seenAt: -1 }, {}]],
);
/** The push queue: one row per notification and device, kept for three days. */
export const PushMessage = model(
  'PushMessage',
  {
    key: { type: String, required: true, unique: true },
    device: ref('PushDevice', true),
    user: ref('User', true),
    payload: Schema.Types.Mixed,
    status: {
      type: String,
      enum: ['Queued', 'Sending', 'Sent', 'Skipped', 'Failed', 'Expired'],
      default: 'Queued',
    },
    ...queueRow,
    expiresAt: Date,
  },
  [
    [{ status: 1, nextAt: 1 }, {}],
    [{ createdAt: 1 }, { expireAfterSeconds: 3 * 86400 }],
  ],
);
/** Lets one server at a time run a pass that must stay in order. */
export const AutomationLease = model('AutomationLease', {
  name: { type: String, required: true, unique: true },
  owner: text(true),
  until: { type: Date, required: true },
});
/** Something that stops planned work for a while: an absent operator, or rain. */
export const Disruption = model(
  'Disruption',
  {
    kind: { type: String, enum: ['Absence', 'Rain'], required: true },
    employee: ref('Employee'),
    // Empty for rain over the whole service area.
    village: ref('Village'),
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    reason: text(true),
    status: { type: String, enum: ['Active', 'Ended'], default: 'Active' },
    recordedBy: ref('User', true),
    endedBy: ref('User'),
    endedAt: Date,
  },
  [[{ status: 1, startAt: 1, endAt: 1 }, {}]],
);
export const RescheduleProposal = model(
  'RescheduleProposal',
  {
    number: { type: String, required: true, unique: true },
    booking: ref('Booking', true),
    // Empty for a reserved tool, which has no field job.
    job: ref('Job'),
    cause: text(true),
    reason: text(true),
    currentStart: Date,
    currentEnd: Date,
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    machines: [ref('Equipment', true)],
    employee: ref('Employee'),
    travelMinutes: { type: Number, default: 0 },
    status: {
      type: String,
      enum: ['Open', 'Accepted', 'Rejected', 'Expired'],
      default: 'Open',
    },
    decidedBy: ref('User'),
    decidedAt: Date,
    decisionNote: text(),
  },
  [
    [
      { booking: 1, cause: 1 },
      { unique: true, partialFilterExpression: { status: 'Open' } },
    ],
    [{ status: 1, createdAt: -1 }, {}],
  ],
);
/** A request from the public website, before it is tied to a verified farmer. */
export const PublicRequest = model(
  'PublicRequest',
  {
    name: text(true),
    phone: text(true),
    village: text(),
    service: ref('RentalService'),
    machine: text(),
    startAt: Date,
    notes: text(),
    farmer: ref('Farmer'),
    tokenHash: { type: String, select: false, index: true },
    tokenUntil: Date,
    status: {
      type: String,
      enum: ['Inquiry', 'Awaiting farmer', 'Booked'],
      required: true,
    },
    booking: ref('Booking'),
    // The inquiry the office sees meanwhile.
    task: ref('Task'),
  },
  [[{ phone: 1, createdAt: -1 }, {}]],
);
