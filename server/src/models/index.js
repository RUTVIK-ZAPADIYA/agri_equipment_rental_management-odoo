import mongoose from 'mongoose';
import { allPermissions, roles } from '../config/permissions.js';
const { Schema } = mongoose;
const ref = (name, required = true) => ({
  type: Schema.Types.ObjectId,
  ref: name,
  required,
});
const str = (required = false) => ({
  type: String,
  trim: true,
  maxlength: 500,
  required,
});
const money = (required = false) => ({
  type: Number,
  min: 0,
  max: Number.MAX_SAFE_INTEGER,
  required,
  validate: Number.isSafeInteger,
});
const nonnegative = { type: Number, min: 0, default: 0 };
const soft = { deletedAt: { type: Date, default: null } };
const options = {
  timestamps: true,
  strict: 'throw',
  toJSON: {
    transform: (_doc, value) => {
      delete value.passwordHash;
      delete value.tokenVersion;
      delete value.__v;
      return value;
    },
  },
};
function model(name, shape, indexes = [], prepare) {
  const schema = new Schema(shape, options);
  prepare?.(schema);
  for (const [fields, opts] of indexes) schema.index(fields, opts);
  return mongoose.model(name, schema);
}
export const User = model('User', {
  name: str(true),
  email: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
    unique: true,
  },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: roles, required: true },
  // Only for the Farmer role: whose bookings and bills this account opens.
  farmer: { ...ref('Farmer', false), unique: true, sparse: true },
  phone: str(),
  // What people tell about themselves; see modules/users/profile.js.
  alternatePhone: str(),
  jobTitle: str(),
  bio: str(),
  dateOfBirth: Date,
  address: str(),
  city: str(),
  state: str(),
  pinCode: str(),
  // When the current profile photo was chosen. Empty without one.
  photoAt: Date,
  // Differences from the role's defaults; see config/permissions.js.
  permissionGrants: [{ type: String, enum: allPermissions }],
  permissionRevokes: [{ type: String, enum: allPermissions }],
  lastLoginAt: Date,
  active: { type: Boolean, default: true },
  registrationStatus: {
    type: String,
    enum: ['Approved', 'Pending Approval'],
    default: 'Approved',
  },
  emailVerifiedAt: Date,
  recoveryHash: { type: String, select: false },
  recoveryUntil: { type: Date, select: false },
  recoveryVersion: { type: Number, select: false },
  tokenVersion: { type: Number, default: 0 },
  ...soft,
});
/** Kept apart from the account, so lists never load pictures. */
export const UserPhoto = model('UserPhoto', {
  user: { ...ref('User'), unique: true },
  data: { type: Buffer, required: true },
  type: str(true),
});
/** One document: the company details printed on bills. */
export const Business = model('Business', {
  key: { type: String, default: 'business', unique: true },
  name: str(true),
  address: str(),
  phone: str(),
  email: str(),
  taxId: str(),
  bankDetails: str(),
  invoiceNote: str(),
});
export const Employee = model('Employee', {
  user: { ...ref('User', false), unique: true, sparse: true },
  scheduleVersion: nonnegative,
  hourlyRatePaise: money(),
  name: str(true),
  phone: str(),
  jobTitle: str(),
  active: { type: Boolean, default: true },
  ...soft,
});
export const Village = model(
  'Village',
  {
    name: str(true),
    district: str(true),
    state: str(true),
    distanceKm: nonnegative,
    acresPerBigha: { type: Number, min: 0.000001 },
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },
    notes: str(),
    ...soft,
  },
  [
    [
      { name: 1, district: 1, state: 1 },
      { unique: true, partialFilterExpression: { deletedAt: null } },
    ],
  ],
);
export const Farmer = model(
  'Farmer',
  {
    name: str(true),
    phone: str(true),
    groupName: str(),
    alternatePhone: str(),
    email: str(),
    // Used for messages the system sends to this farmer.
    language: { type: String, enum: ['English', 'Hindi'], default: 'English' },
    address: str(),
    village: ref('Village'),
    notes: str(),
    ...soft,
  },
  [
    [{ village: 1, deletedAt: 1 }, {}],
    [{ name: 1 }, {}],
  ],
);
export const Field = model(
  'Field',
  {
    identifier: str(true),
    farmer: ref('Farmer'),
    village: ref('Village'),
    areaAcres: { type: Number, required: true, min: 0.000001 },
    location: str(),
    crop: str(),
    soilType: str(),
    notes: str(),
    ...soft,
  },
  [
    [
      { farmer: 1, identifier: 1 },
      { unique: true, partialFilterExpression: { deletedAt: null } },
    ],
  ],
);
export const EquipmentCategory = model('EquipmentCategory', {
  name: { type: String, required: true, unique: true },
  description: str(),
});
export const Equipment = model(
  'Equipment',
  {
    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      unique: true,
    },
    name: str(true),
    category: ref('EquipmentCategory'),
    registrationNumber: { type: String, trim: true, uppercase: true },
    purchaseDate: Date,
    purchaseCostPaise: money(),
    status: {
      type: String,
      enum: [
        'Available',
        'Reserved',
        'In Use',
        'Under Maintenance',
        'Out of Service',
      ],
      default: 'Available',
    },
    scheduleVersion: nonnegative,
    currentLocation: str(),
    engineHours: nonnegative,
    // Plans the next service automatically; empty leaves it to the workshop.
    serviceIntervalHours: { type: Number, min: 1 },
    notes: str(),
    imageUrl: str(),
    ...soft,
  },
  [
    [{ status: 1, deletedAt: 1 }, {}],
    [
      { registrationNumber: 1 },
      {
        unique: true,
        partialFilterExpression: { registrationNumber: { $type: 'string' } },
      },
    ],
  ],
);
// All rentals are charged by the hour. The other units remain only so that
// bills and bookings made before this rule stay as they were agreed.
const rentalUnit = {
  type: String,
  enum: ['Hour', 'Acre', 'Day'],
  default: 'Hour',
};
export const RentalService = model(
  'RentalService',
  {
    name: str(true),
    description: str(),
    categories: [ref('EquipmentCategory')],
    // Categories attached to the main machine. Unset until someone decides.
    implementCategories: {
      type: [ref('EquipmentCategory')],
      default: undefined,
    },
    // Off for small tools that a farmer takes along against a deposit.
    withOperator: { type: Boolean, default: true },
    // Older services had a speed for work priced by area.
    acresPerHour: { type: Number, min: 0.01 },
    unit: rentalUnit,
    currentRatePaise: money(true),
    rateVersion: { type: Number, default: 1 },
    active: { type: Boolean, default: true },
    ...soft,
  },
  [
    [
      { name: 1 },
      { unique: true, partialFilterExpression: { deletedAt: null } },
    ],
  ],
);
export const RentalRate = model(
  'RentalRate',
  {
    service: ref('RentalService'),
    ratePaise: money(true),
    unit: rentalUnit,
    version: { type: Number, required: true },
    effectiveFrom: { type: Date, default: Date.now },
    changedBy: ref('User'),
    reason: str(true),
  },
  [[{ service: 1, version: 1 }, { unique: true }]],
);
export const Booking = model(
  'Booking',
  {
    number: { type: String, unique: true, required: true },
    farmer: ref('Farmer'),
    field: ref('Field', false),
    service: ref('RentalService'),
    startAt: { type: Date, required: true },
    endAt: {
      type: Date,
      required: true,
      validate: function (v) {
        return v > this.startAt;
      },
    },
    status: {
      type: String,
      enum: ['Pending', 'Confirmed', 'In Progress', 'Completed', 'Cancelled'],
      default: 'Pending',
    },
    agreedRatePaise: money(true),
    rateUnit: rentalUnit,
    // A tool lent without an operator, against a deposit.
    toolHire: { type: Boolean, default: false },
    rateVersion: { type: Number, required: true },
    quantity: { type: Number, min: 0.000001, required: true },
    groupReference: str(),
    discountPaise: money(),
    pricingReason: str(),
    source: {
      type: String,
      enum: ['Phone', 'Missed call', 'WhatsApp', 'Walk-in', 'Website'],
      default: 'Phone',
    },
    priority: { type: Number, min: 1, max: 3, default: 2 },
    season: str(),
    allocated: { type: Boolean, default: false },
    // Set by the server when the request arrives; decides first come, first served.
    // No default: filling it in on an older booking would count as changing it.
    requestedAt: { type: Date, immutable: true },
    estimatedHours: { type: Number, min: 0 },
    estimatePaise: money(),
    // Where the request stands in the automatic queue. Absent on older bookings.
    queue: {
      state: {
        type: String,
        enum: ['Queued', 'Waiting', 'Attention', 'Allocated', 'Manual'],
      },
      code: str(),
      reason: str(),
      since: Date,
      checkedAt: Date,
      attempts: { type: Number, default: 0 },
      expeditedAt: Date,
      suggestedStart: Date,
      suggestedEnd: Date,
    },
    history: [
      {
        action: str(true),
        reason: str(),
        // Empty when the system acted on its own.
        actor: ref('User', false),
        at: Date,
        previousStart: Date,
        previousEnd: Date,
      },
    ],
    // Empty for requests a farmer confirmed on the website.
    createdBy: ref('User', false),
  },
  [
    [{ farmer: 1, startAt: -1 }, {}],
    [{ status: 1, startAt: 1 }, {}],
    [{ 'queue.state': 1, requestedAt: 1 }, {}],
  ],
);
Booking.schema.set('optimisticConcurrency', true);
export const MachineAssignment = model(
  'MachineAssignment',
  {
    booking: ref('Booking'),
    equipment: ref('Equipment'),
    travelMinutes: nonnegative,
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    status: {
      type: String,
      enum: ['Assigned', 'Released'],
      default: 'Assigned',
    },
  },
  [[{ equipment: 1, startAt: 1, endAt: 1 }, {}]],
);
export const OperatorAssignment = model(
  'OperatorAssignment',
  {
    booking: ref('Booking'),
    employee: ref('Employee'),
    // Whether the operator's time is taken; `duty` is what the operator sees.
    status: {
      type: String,
      enum: ['Assigned', 'Released'],
      default: 'Assigned',
    },
    number: { type: String, unique: true, sparse: true },
    job: ref('Job', false),
    duty: {
      type: String,
      enum: [
        'Assigned',
        'Acknowledged',
        'En Route',
        'In Progress',
        'Completed',
        'Cancelled',
        'Reassigned',
      ],
      default: 'Assigned',
    },
    automated: { type: Boolean, default: false },
    acknowledgedAt: Date,
    enRouteAt: Date,
    closedAt: Date,
    reason: str(),
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
  },
  [
    [{ employee: 1, startAt: 1, endAt: 1 }, {}],
    [{ booking: 1 }, {}],
    [{ job: 1 }, {}],
  ],
);
export const Job = model('Job', {
  booking: ref('Booking'),
  field: ref('Field', false),
  employee: ref('Employee', false),
  equipment: ref('Equipment', false),
  startReading: nonnegative,
  endReading: nonnegative,
  areaAcres: nonnegative,
  fuelLitres: nonnegative,
  workingHours: nonnegative,
  photos: [String],
  // Upload IDs already stored, so a retried upload never adds a second copy.
  photoKeys: { type: [String], select: false },
  // Raised when the office changes the job; offline work based on an older one is refused.
  revision: nonnegative,
  instructions: str(),
  requiresVerification: { type: Boolean, default: false },
  // Allocated by the system rather than by a dispatcher.
  automated: { type: Boolean, default: false },
  startLocation: {
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },
    accuracyMetres: { type: Number, min: 0 },
  },
  photosRequired: { type: Boolean, default: false },
  recordedOffline: { type: Boolean, default: false },
  progress: [
    {
      at: { type: Date, required: true },
      areaAcres: { type: Number, min: 0 },
      engineHours: { type: Number, min: 0 },
      fuelLitres: { type: Number, min: 0 },
      notes: str(),
      recordedBy: ref('User'),
    },
  ],
  verifiedBy: ref('User', false),
  verifiedAt: Date,
  reviewNote: str(),
  confirmationHash: { type: String, select: false, index: true },
  confirmationUntil: Date,
  // The link sent to the farmer by email works alongside the one on the phone.
  emailedHash: { type: String, select: false, index: true },
  emailedUntil: Date,
  status: {
    type: String,
    enum: [
      'Scheduled',
      'In Progress',
      'Awaiting confirmation',
      'Awaiting verification',
      'Returned',
      'Completed',
      'Cancelled',
    ],
    default: 'Scheduled',
  },
  startedAt: Date,
  completedAt: Date,
  notes: str(),
});
export const JobMeasurement = model('JobMeasurement', {
  job: ref('Job'),
  quantity: { type: Number, required: true, min: 0 },
  unit: { type: String, enum: ['Hour', 'Acre', 'Day'], required: true },
  recordedBy: ref('User'),
  recordedAt: { type: Date, default: Date.now },
  confirmedAt: Date,
  confirmedByName: str(),
});
export const FuelRecord = model('FuelRecord', {
  employee: ref('Employee', false),
  equipment: ref('Equipment'),
  job: ref('Job', false),
  litres: { type: Number, required: true, min: 0.001 },
  costPaise: money(true),
  engineHours: nonnegative,
  recordedBy: ref('User'),
  date: { type: Date, default: Date.now },
});
export const MaintenanceRecord = model('MaintenanceRecord', {
  equipment: ref('Equipment'),
  mechanic: ref('Employee', false),
  description: str(true),
  status: {
    type: String,
    enum: [
      'Reported',
      'Planned',
      'In Progress',
      'Awaiting approval',
      'Completed',
      'Dismissed',
    ],
    default: 'Planned',
  },
  reportedBy: ref('User', false),
  job: ref('Job', false),
  machineDown: { type: Boolean, default: false },
  acceptedAt: Date,
  requiresApproval: { type: Boolean, default: false },
  submittedAt: Date,
  approvedBy: ref('User', false),
  approvedAt: Date,
  reviewNote: str(),
  activity: [
    {
      kind: { type: String, enum: ['Inspection', 'Repair'], required: true },
      note: str(true),
      engineHours: { type: Number, min: 0 },
      by: ref('User'),
      at: { type: Date, required: true },
    },
  ],
  costPaise: money(),
  dueAt: Date,
  kind: str(),
  dueHours: { type: Number, min: 0 },
  // Meter reading when the work was completed; the next service counts from here.
  completedHours: { type: Number, min: 0 },
  startedAt: Date,
  work: str(),
  downtimeMinutes: nonnegative,
  completedAt: Date,
});
export const SparePart = model('SparePart', {
  sku: { type: String, required: true, unique: true },
  name: str(true),
  stock: nonnegative,
  reorderLevel: nonnegative,
  unitCostPaise: money(true),
  ...soft,
});
export const InventoryTransaction = model('InventoryTransaction', {
  part: ref('SparePart'),
  quantity: { type: Number, required: true, validate: Number.isSafeInteger },
  type: {
    type: String,
    enum: ['Purchase', 'Consumption', 'Adjustment'],
    required: true,
  },
  maintenance: ref('MaintenanceRecord', false),
  equipment: ref('Equipment', false),
  performedBy: ref('User'),
  unitCostPaise: money(true),
});
export const PartRequest = model(
  'PartRequest',
  {
    part: ref('SparePart'),
    quantity: { type: Number, required: true, min: 1 },
    maintenance: ref('MaintenanceRecord'),
    equipment: ref('Equipment'),
    note: str(),
    status: {
      type: String,
      enum: ['Requested', 'Issued', 'Rejected'],
      default: 'Requested',
    },
    requestedBy: ref('User'),
    decidedBy: ref('User', false),
    decidedAt: Date,
    decisionNote: str(),
  },
  [
    [{ status: 1, createdAt: -1 }, {}],
    [{ maintenance: 1 }, {}],
  ],
);
export const Task = model(
  'Task',
  {
    kind: {
      type: String,
      enum: ['Task', 'Farmer inquiry', 'Payment collection', 'Follow-up'],
      default: 'Task',
    },
    title: str(true),
    details: str(),
    channel: str(),
    farmer: ref('Farmer', false),
    booking: ref('Booking', false),
    invoice: ref('Invoice', false),
    assignee: ref('User', false),
    // Empty for inquiries that came in through the website.
    createdBy: ref('User', false),
    dueAt: Date,
    status: { type: String, enum: ['Open', 'Done'], default: 'Open' },
    notes: [
      {
        note: str(true),
        channel: str(),
        by: ref('User'),
        at: { type: Date, required: true },
      },
    ],
    outcome: str(),
    completedAt: Date,
  },
  [[{ assignee: 1, status: 1, dueAt: 1 }, {}]],
);
/** One row per submission from a field device; makes a repeated send harmless. */
export const SyncOperation = model('SyncOperation', {
  key: { type: String, required: true, unique: true },
  user: ref('User'),
  command: str(true),
  digest: str(true),
  resultModel: str(true),
  resultId: { type: Schema.Types.ObjectId, required: true },
  purgeAt: { type: Date, required: true, expires: 0 },
});
export const Invoice = model(
  'Invoice',
  {
    number: { type: String, required: true, unique: true },
    farmer: ref('Farmer'),
    booking: ref('Booking'),
    job: { ...ref('Job', false), unique: true, sparse: true },
    measurement: ref('JobMeasurement', false),
    equipment: ref('Equipment', false),
    agreedRatePaise: money(),
    discountPaise: money(),
    chargesPaise: money(),
    chargesNote: str(),
    unit: str(),
    quantity: Number,
    settlementVersion: nonnegative,
    subtotalPaise: money(true),
    taxPaise: { ...money(), default: 0 },
    totalPaise: money(true),
    paidPaise: { ...money(), default: 0 },
    status: {
      type: String,
      enum: ['Draft', 'Issued', 'Partially Paid', 'Paid', 'Void'],
      default: 'Draft',
    },
    dueAt: Date,
    issuedAt: Date,
    lastReminderAt: Date,
  },
  [[{ farmer: 1, status: 1 }, {}]],
);
export const Payment = model(
  'Payment',
  {
    invoice: ref('Invoice'),
    farmer: ref('Farmer'),
    amountPaise: money(true),
    method: {
      type: String,
      enum: ['Cash', 'UPI', 'Online', 'Bank Transfer', 'Card', 'Deposit'],
      required: true,
    },
    reference: str(),
    idempotencyKey: { type: String, required: true, unique: true },
    // Empty when the farmer paid online.
    receivedBy: ref('User', false),
    paidAt: { type: Date, default: Date.now },
  },
  [
    [{ farmer: 1, paidAt: -1 }, {}],
    [
      { method: 1, reference: 1 },
      {
        unique: true,
        partialFilterExpression: {
          method: 'UPI',
          reference: { $type: 'string' },
        },
      },
    ],
  ],
);
/** One attempt to pay a bill through Razorpay. */
export const PaymentOrder = model(
  'PaymentOrder',
  {
    orderId: { type: String, required: true, unique: true },
    invoice: ref('Invoice'),
    amountPaise: money(true),
    paymentId: str(),
    // Review: the money arrived after the bill was settled another way.
    status: {
      type: String,
      enum: ['Created', 'Paid', 'Review'],
      default: 'Created',
    },
    checks: nonnegative,
  },
  [[{ invoice: 1, status: 1 }, {}]],
);
export const Deposit = model('Deposit', {
  equipment: ref('Equipment', false),
  method: str(),
  condition: str(),
  returnCondition: str(),
  damagePaise: money(),
  latePaise: money(),
  photos: [String],
  checkedOutAt: Date,
  dueAt: Date,
  returnedAt: Date,
  booking: ref('Booking'),
  farmer: ref('Farmer'),
  amountPaise: money(true),
  refundedPaise: { ...money(), default: 0 },
  deductionPaise: { ...money(), default: 0 },
  status: {
    type: String,
    enum: ['Held', 'Refunded', 'Adjusted'],
    default: 'Held',
  },
});
export const Expense = model('Expense', {
  equipment: ref('Equipment', false),
  employee: ref('Employee', false),
  method: str(),
  attendance: {
    type: Schema.Types.ObjectId,
    ref: 'Attendance',
    sparse: true,
    unique: true,
  },
  idempotencyKey: { type: String, unique: true, sparse: true },
  category: str(true),
  description: str(true),
  amountPaise: money(true),
  date: { type: Date, default: Date.now },
  recordedBy: ref('User'),
});
export const Notification = model(
  'Notification',
  {
    user: ref('User'),
    title: str(true),
    message: str(true),
    // Set by automation: what kind of message this is and where it leads.
    event: str(),
    path: str(),
    readAt: Date,
    // Set on time-based alerts so each one is delivered once.
    key: { type: String, unique: true, sparse: true },
  },
  [[{ user: 1, createdAt: -1 }, {}]],
);
export const AuditLog = model(
  'AuditLog',
  {
    actor: ref('User', false),
    role: str(),
    before: Schema.Types.Mixed,
    after: Schema.Types.Mixed,
    action: str(true),
    resource: str(true),
    resourceId: Schema.Types.ObjectId,
    summary: str(),
    requestId: str(),
  },
  [
    [{ createdAt: -1 }, {}],
    [{ actor: 1, createdAt: -1 }, {}],
  ],
  // The trail is append-only: no code path may change or remove an entry.
  (schema) => {
    const refuse = () => {
      throw new Error('Audit records cannot be changed.');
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
