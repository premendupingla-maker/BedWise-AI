import { z } from 'zod';
import {
  BED_CATEGORIES,
  BED_STATUSES,
  CARE_OPTIONS,
  OBSERVATION_TRENDS,
  PATIENT_CONDITIONS,
  PATIENT_GENDERS,
  PATIENT_TYPES,
  RECOMMENDATION_STATUSES,
  TRANSFER_OUTCOMES,
} from '../config/constants.js';

function optionalNullableNumber(min, max, label) {
  return z.preprocess(
    (val) => (val === '' || val === undefined || val === null ? null : val),
    z
      .union([
        z.null(),
        z.coerce
          .number({ invalid_type_error: `${label} must be a number.` })
          .min(min, `${label} must be at least ${min}.`)
          .max(max, `${label} must be at most ${max}.`),
      ])
      .optional()
      .default(null)
  );
}

export const vitalsInputSchema = z
  .object({
    hr: optionalNullableNumber(0, 300, 'Heart rate'),
    bp: z
      .preprocess(
        (val) => (val === undefined || val === null ? '' : String(val)),
        z.string().trim().max(30, 'Blood pressure must be at most 30 characters.')
      )
      .optional()
      .default(''),
    spo2: optionalNullableNumber(0, 100, 'SpO2'),
    temp: optionalNullableNumber(25, 45, 'Temperature'),
    weight: optionalNullableNumber(0, 500, 'Weight'),
  })
  .optional()
  .default({});

export const registerPatientSchema = z.object({
  name: z.string().trim().min(1, 'Patient name is required.').max(120),
  age: z.coerce
    .number({ required_error: 'Age is required.', invalid_type_error: 'Age must be a number.' })
    .min(0, 'Age must be at least 0.')
    .max(130, 'Age must be at most 130.'),
  gender: z.enum(PATIENT_GENDERS, {
    required_error: 'Gender is required.',
    invalid_type_error: 'Gender must be Male, Female, or Other.',
  }),
  problem: z.string().trim().min(1, 'Presenting problem is required.').max(200),
  condition: z.enum(PATIENT_CONDITIONS, {
    required_error: 'Condition is required.',
    invalid_type_error: 'Condition must be Simple, Medium, or Critical.',
  }),
  bloodGroup: z.string().trim().max(10).optional().default(''),
  notes: z.string().trim().max(2000).optional().default(''),
  vitals: vitalsInputSchema,
  careReq: z.array(z.enum(CARE_OPTIONS)).optional().default([]),
});

export const updatePatientSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    age: z.coerce.number().min(0).max(130).optional(),
    gender: z.enum(PATIENT_GENDERS).optional(),
    problem: z.string().trim().min(1).max(200).optional(),
    condition: z.enum(PATIENT_CONDITIONS).optional(),
    bloodGroup: z.string().trim().max(10).optional(),
    notes: z.string().trim().max(2000).optional(),
    vitals: vitalsInputSchema.optional(),
    careReq: z.array(z.enum(CARE_OPTIONS)).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update.',
  });

export const patientIdParamSchema = z.object({
  id: z.string().trim().regex(/^P-\d+$/, 'Patient ID must match P-<number> format.'),
});

export const listPatientsQuerySchema = z.object({
  q: z.string().trim().max(100).optional().default(''),
  type: z.enum(['', ...PATIENT_TYPES]).optional().default(''),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

export const createObservationSchema = z.object({
  note: z.string().trim().min(1, 'Observation note is required.').max(2000),
  trend: z.enum(OBSERVATION_TRENDS).optional().default(''),
  vitals: vitalsInputSchema,
  careReq: z.array(z.enum(CARE_OPTIONS)).optional(),
});

export const createBedSchema = z.object({
  no: z.preprocess(
    (val) => (val === '' || val === undefined || val === null ? undefined : val),
    z.coerce
      .number({ invalid_type_error: 'Bed number must be a positive integer.' })
      .int('Bed number must be a positive integer.')
      .min(1, 'Bed number must be at least 1.')
      .optional()
  ),
  category: z.enum(BED_CATEGORIES, {
    required_error: 'Bed category is required.',
    invalid_type_error: 'Bed category must be ICU, General, Oxygen, or Cardiac.',
  }),
  status: z
    .enum(['Available', 'Reserved', 'Maintenance', 'Retired'], {
      invalid_type_error:
        'New unlinked beds must have status Available, Reserved, Maintenance, or Retired.',
    })
    .optional()
    .default('Available'),
  notes: z.string().trim().max(500).optional().default(''),
});

export const bedNoParamSchema = z.object({
  no: z.coerce
    .number({ invalid_type_error: 'Bed number must be a positive integer.' })
    .int('Bed number must be a positive integer.')
    .min(1, 'Bed number must be a positive integer.'),
});

export const updateBedStatusSchema = z.object({
  status: z.enum(['Available', 'Reserved', 'Maintenance', 'Retired'], {
    required_error: 'Bed status is required.',
    invalid_type_error:
      'Bed status must be Available, Reserved, Maintenance, or Retired.',
  }),
});

export const listBedsQuerySchema = z.object({
  q: z.string().trim().max(100).optional().default(''),
  category: z.enum(['', ...BED_CATEGORIES]).optional().default(''),
  status: z.enum(['', ...BED_STATUSES]).optional().default(''),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(200).optional().default(200),
});

export const createEscalationSchema = z.object({
  note: z.string().trim().min(1, 'Escalation note is required.').max(1000),
  contacted: z.string().trim().max(200).optional().default(''),
  patientId: z
    .preprocess(
      (val) => (val === '' || val === undefined || val === null ? undefined : val),
      z.string().trim().regex(/^P-\d+$/, 'Patient ID must match P-<number> format.').optional()
    ),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

export const listTransfersQuerySchema = z.object({
  q: z.string().trim().max(100).optional().default(''),
  outcome: z.enum(['', ...TRANSFER_OUTCOMES]).optional().default(''),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

export const listRecommendationsQuerySchema = z.object({
  q: z.string().trim().max(100).optional().default(''),
  patientType: z.enum(['', 'candidate', 'admitted']).optional().default(''),
  status: z.enum(['', ...RECOMMENDATION_STATUSES]).optional().default(''),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

export const recIdParamSchema = z.object({
  id: z.string().trim().regex(/^R-[A-Za-z0-9-]+$/, 'Invalid recommendation ID.'),
});

export const decideRecommendationSchema = z
  .object({
    action: z.enum(['approve', 'reject']),
    category: z.enum(BED_CATEGORIES).optional(),
    bed: z.coerce.number().int().min(1).optional(),
    decisionNote: z.string().trim().max(1000).optional().default(''),
  })
  .superRefine((data, ctx) => {
    if (data.action === 'approve') {
      if (!data.category) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['category'],
          message: 'Bed category is required when approving.',
        });
      }
      if (!data.bed) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['bed'],
          message: 'Bed number is required when approving.',
        });
      }
    }
  });
