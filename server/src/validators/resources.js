import { z } from 'zod';
import { allPermissions, roles } from '../config/permissions.js';
import {
  isStrongPassword,
  passwordRequirement,
} from '../../../shared/password-policy.js';
export const id = z.string().regex(/^[a-f\d]{24}$/i, 'Select a valid record.');
const text = z.string().trim().max(500);
const required = text.min(1, 'This field is required.');
const phone = z
  .string()
  .trim()
  .regex(/^\+?[\d ()-]{7,20}$/, 'Enter a valid phone number.');
const amount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const password = z
  .string()
  .refine(isStrongPassword, passwordRequirement)
  .min(12)
  .max(72)
  .refine(
    (value) => Buffer.byteLength(value, 'utf8') <= 72,
    'Password must be at most 72 UTF-8 bytes.',
  );
const positive = z.number().positive().max(1e9);
const villageReference = z.union([
  id,
  z.object({ state: required, district: required, name: required }).strict(),
]);
export const schemas = {
  villages: z
    .object({
      name: required,
      district: required,
      state: required,
      distanceKm: z.number().nonnegative().max(100000).default(0),
      acresPerBigha: positive.nullable().optional(),
      latitude: z.number().min(-90).max(90).nullable().optional(),
      longitude: z.number().min(-180).max(180).nullable().optional(),
      notes: text.optional(),
    })
    .strict(),
  farmers: z
    .object({
      name: required,
      phone,
      groupName: text.optional(),
      alternatePhone: phone.or(z.literal('')).optional(),
      email: z.email().or(z.literal('')).optional(),
      language: z.enum(['English', 'Hindi']).optional(),
      address: text.optional(),
      village: villageReference,
      notes: text.optional(),
    })
    .strict(),
  fields: z
    .object({
      identifier: required,
      farmer: id,
      village: villageReference,
      areaAcres: positive.optional(),
      areaBigha: positive.optional(),
      location: text.optional(),
      crop: text.optional(),
      soilType: text.optional(),
      notes: text.optional(),
    })
    .strict(),
  equipment: z
    .object({
      code: z.string().trim().min(1).max(50),
      name: required,
      category: id,
      registrationNumber: z
        .string()
        .trim()
        .min(1)
        .max(50)
        .nullable()
        .optional(),
      purchaseDate: z.iso.date().nullable().optional(),
      purchaseCostPaise: amount.nullable().optional(),
      status: z
        .enum([
          'Available',
          'Reserved',
          'In Use',
          'Under Maintenance',
          'Out of Service',
        ])
        .default('Available'),
      currentLocation: text.optional(),
      engineHours: z.number().nonnegative().max(1e9).default(0),
      serviceIntervalHours: z
        .number()
        .int()
        .min(1)
        .max(1e5)
        .nullable()
        .optional(),
      notes: text.optional(),
    })
    .strict(),
  'rental-services': z
    .object({
      name: required,
      description: text.optional(),
      categories: z.array(id).max(20).default([]),
      implementCategories: z.array(id).max(20).optional(),
      withOperator: z.boolean().optional(),
      // Every rental is charged by the hour.
      unit: z.literal('Hour', 'Rentals are charged by the hour.').optional(),
      currentRatePaise: amount,
      active: z.boolean().default(true),
      rateReason: text.min(3).optional(),
    })
    .strict(),
  users: z
    .object({
      name: required,
      email: z.email().toLowerCase(),
      password,
      phone: phone.or(z.literal('')).optional(),
      role: z.enum(roles),
      active: z.boolean().default(true),
      // An existing employee record to connect, or 'new' to create one from this account.
      employee: id.or(z.literal('new')).optional(),
      // The customer record that a Farmer account opens.
      farmer: id.optional(),
    })
    .strict(),
};
const permissionList = z
  .array(z.enum(allPermissions))
  .max(allPermissions.length);
export const permissionsSchema = z
  .object({ grants: permissionList, revokes: permissionList })
  .strict();
export const loginSchema = z
  .object({
    email: z.email().toLowerCase(),
    password,
  })
  .strict();
export const listSchema = z
  .object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(15),
    search: z.string().trim().max(100).default(''),
    village: id.optional(),
    farmer: id.optional(),
    category: id.optional(),
    status: text.optional(),
    active: z.enum(['true', 'false']).optional(),
    // For choosing a person: only those the next step accepts.
    role: z.enum(roles).optional(),
    jobTitle: text.optional(),
    can: z.enum(allPermissions).optional(),
    unlinked: z.literal('true').optional(),
  })
  .strict();
export function parseResource(resource, body, update = false) {
  const schema = schemas[resource];
  const parsed = (update ? schema.partial() : schema).parse(body);
  // A PATCH must never apply creation defaults to omitted properties.
  return update
    ? Object.fromEntries(
        Object.entries(parsed).filter(([key]) => Object.hasOwn(body, key)),
      )
    : parsed;
}
