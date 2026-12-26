import mongoose from 'mongoose';
import { z } from 'zod';
import { AutomationSettings } from './models.js';
import { messages } from './messages.js';
const whole = (min, max) => z.number().int().min(min).max(max);
const group = (shape) => z.object(shape).strict().prefault({});
const report = (enabled) => group({ enabled: z.boolean().default(enabled) });
const words = z
  .object({
    subject: z.string().trim().min(1).max(150),
    body: z.string().trim().min(1).max(1000),
  })
  .strict();
const eventName = z.enum(Object.keys(messages));
/** Every automation rule the Owner can change, with the value it starts from. */
export const settingsSchema = z
  .object({
    // The master switch. Off returns every new decision to people.
    enabled: z.boolean().default(true),
    confirmation: group({ auto: z.boolean().default(true) }),
    queue: group({
      // On: a younger request never takes a slot an older one is waiting for.
      strict: z.boolean().default(true),
      maxAttempts: whole(1, 20).default(5),
    }),
    allocation: group({
      machineRule: z.enum(['leastUsed', 'nearest']).default('leastUsed'),
      operatorRule: z.enum(['balanced', 'nearest']).default('balanced'),
      assignOperators: z.boolean().default(true),
      maxDailyHours: whole(1, 24).default(12),
      bufferMinutes: whole(0, 240).default(15),
      defaultTravelMinutes: whole(0, 1440).default(30),
      speedKmh: whole(5, 120).default(25),
      baseLatitude: z.number().min(-90).max(90).nullable().default(null),
      baseLongitude: z.number().min(-180).max(180).nullable().default(null),
      dayStartHour: whole(0, 23).default(6),
      dayEndHour: whole(1, 24).default(20),
      searchDays: whole(1, 30).default(14),
    }),
    duties: group({
      reminderHours: whole(1, 72).default(12),
      escalateMinutes: whole(5, 1440).default(120),
    }),
    rescheduling: group({
      enabled: z.boolean().default(true),
      horizonHours: whole(1, 336).default(48),
      // Another machine or operator for the same appointment.
      sameTime: z.enum(['automatic', 'propose']).default('automatic'),
      // A new time for the farmer. Automatic only if the Owner chooses it.
      newTime: z.enum(['automatic', 'propose']).default('propose'),
    }),
    billing: group({
      // Off: a manager checks every job before it is billed.
      autoInvoice: z.boolean().default(true),
      tolerancePercent: whole(0, 200).default(25),
      dueDays: whole(0, 180).default(15),
    }),
    reminders: group({
      payments: z.boolean().default(true),
      paymentDays: z.array(whole(0, 365)).max(10).default([0, 3, 7, 14]),
      tools: z.boolean().default(true),
      service: z.boolean().default(true),
      serviceLeadHours: whole(1, 500).default(25),
      confirmationHours: whole(1, 336).default(24),
    }),
    email: group({
      enabled: z.boolean().default(true),
      maxAttempts: whole(1, 15).default(8),
    }),
    // Messages switched off, by event name.
    muted: group({
      email: z.array(eventName).default([]),
      inApp: z.array(eventName).default([]),
    }),
    templates: z
      .partialRecord(
        eventName,
        z
          .object({ English: words.optional(), Hindi: words.optional() })
          .strict(),
      )
      .default({}),
    contact: group({
      name: z.string().trim().max(100).default('AgriDesk'),
      phone: z.string().trim().max(30).default(''),
    }),
    reports: group({
      hour: whole(0, 23).default(20),
      daily: report(true),
      weekly: report(true),
      monthly: report(true),
    }),
  })
  .strict()
  .refine((v) => v.allocation.dayEndHour > v.allocation.dayStartHour, {
    path: ['allocation', 'dayEndHour'],
    message: 'The working day must end after it starts.',
  })
  .refine(
    (v) =>
      (v.allocation.baseLatitude === null) ===
      (v.allocation.baseLongitude === null),
    {
      path: ['allocation', 'baseLongitude'],
      message: 'Enter both coordinates of the yard, or neither.',
    },
  );
export const defaults = settingsSchema.parse({});
export async function getSettings(session = null) {
  const row = await AutomationSettings.findOne({ key: 'automation' })
    .session(session)
    .lean();
  return { ...settingsSchema.parse(row?.values || {}) };
}
/** Automation needs transactions; without them every step stays manual. */
export const available = () =>
  Boolean(mongoose.connection.supportsTransactions);
export const active = (settings) => available() && settings.enabled;
