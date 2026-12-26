import mongoose from 'mongoose';
import { roles } from '../config/permissions.js';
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
function model(name, shape, indexes = []) {
  const schema = new Schema(shape, options);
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
  active: { type: Boolean, default: true },
  registrationStatus: {
    type: String,
    enum: ['Approved', 'Pending Approval'],
    default: 'Approved',
  },
  emailVerifiedAt: Date,
  tokenVersion: { type: Number, default: 0 },
  ...soft,
});
export const Employee = model('Employee', {
  user: ref('User', false),
  name: str(true),
  phone: str(true),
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
    alternatePhone: str(),
    email: str(),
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
    currentLocation: str(),
    engineHours: nonnegative,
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
export const RentalService = model(
  'RentalService',
  {
    name: str(true),
    description: str(),
    categories: [ref('EquipmentCategory')],
    unit: { type: String, enum: ['Hour', 'Acre', 'Day'], required: true },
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
    unit: { type: String, enum: ['Hour', 'Acre', 'Day'], required: true },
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
    rateUnit: { type: String, enum: ['Hour', 'Acre', 'Day'], required: true },
    rateVersion: { type: Number, required: true },
    quantity: { type: Number, min: 0.000001, required: true },
    groupReference: str(),
    pricingReason: str(),
    createdBy: ref('User'),
  },
  [
    [{ farmer: 1, startAt: -1 }, {}],
    [{ status: 1, startAt: 1 }, {}],
  ],
);
export const MachineAssignment = model(
  'MachineAssignment',
  {
    booking: ref('Booking'),
    equipment: ref('Equipment'),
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
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
  },
  [[{ employee: 1, startAt: 1, endAt: 1 }, {}]],
);
export const Job = model('Job', {
  booking: ref('Booking'),
  field: ref('Field'),
  status: {
    type: String,
    enum: ['Scheduled', 'In Progress', 'Completed', 'Cancelled'],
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
});
export const FuelRecord = model('FuelRecord', {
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
    enum: ['Planned', 'In Progress', 'Completed'],
    default: 'Planned',
  },
  costPaise: money(),
  dueAt: Date,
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
  performedBy: ref('User'),
  unitCostPaise: money(true),
});
export const Invoice = model(
  'Invoice',
  {
    number: { type: String, required: true, unique: true },
    farmer: ref('Farmer'),
    booking: ref('Booking'),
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
      enum: ['Cash', 'UPI', 'Bank Transfer', 'Card'],
      required: true,
    },
    reference: str(),
    idempotencyKey: { type: String, required: true, unique: true },
    receivedBy: ref('User'),
    paidAt: { type: Date, default: Date.now },
  },
  [[{ farmer: 1, paidAt: -1 }, {}]],
);
export const Deposit = model('Deposit', {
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
  category: str(true),
  description: str(true),
  amountPaise: money(true),
  date: { type: Date, default: Date.now },
  recordedBy: ref('User'),
});
export const Notification = model(
  'Notification',
  { user: ref('User'), title: str(true), message: str(true), readAt: Date },
  [[{ user: 1, createdAt: -1 }, {}]],
);
export const AuditLog = model(
  'AuditLog',
  {
    actor: ref('User', false),
    action: str(true),
    resource: str(true),
    resourceId: Schema.Types.ObjectId,
    summary: str(),
    requestId: str(),
  },
  [[{ createdAt: -1 }, {}]],
);
