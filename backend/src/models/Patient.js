import mongoose from 'mongoose';
import {
  AI_REVIEW_STATUSES,
  CARE_OPTIONS,
  PATIENT_CONDITIONS,
  PATIENT_GENDERS,
  PATIENT_TYPES,
} from '../config/constants.js';
import { positiveIntValidator, stripInternalFields, vitalsSchema } from './shared.js';

const patientSchema = new mongoose.Schema(
  {
    patientId: {
      type: mongoose.Schema.Types.Mixed,
      default: undefined,
    },
    id: {
      type: String,
      required: [true, 'Patient ID is required.'],
      trim: true,
      match: [/^P-\d+$/, 'Patient ID must match P-<number> format.'],
    },
    type: {
      type: String,
      required: true,
      enum: {
        values: PATIENT_TYPES,
        message: 'Patient type must be candidate, admitted, or discharged.',
      },
      default: 'candidate',
    },
    bed: {
      type: Number,
      default: null,
      validate: positiveIntValidator,
    },
    bedRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bed',
      default: null,
    },
    name: {
      type: String,
      required: [true, 'Patient name is required.'],
      trim: true,
      minlength: [1, 'Patient name cannot be empty.'],
      maxlength: [120, 'Patient name must be at most 120 characters.'],
    },
    age: {
      type: Number,
      required: [true, 'Patient age is required.'],
      min: [0, 'Age must be at least 0.'],
      max: [130, 'Age must be at most 130.'],
    },
    gender: {
      type: String,
      required: [true, 'Gender is required.'],
      enum: {
        values: PATIENT_GENDERS,
        message: 'Gender must be Male, Female, or Other.',
      },
    },
    problem: {
      type: String,
      required: [true, 'Presenting problem is required.'],
      trim: true,
      minlength: [1, 'Presenting problem cannot be empty.'],
      maxlength: [200, 'Presenting problem must be at most 200 characters.'],
    },
    condition: {
      type: String,
      required: [true, 'Condition is required.'],
      enum: {
        values: PATIENT_CONDITIONS,
        message: 'Condition must be Simple, Medium, or Critical.',
      },
    },
    bloodGroup: {
      type: String,
      trim: true,
      maxlength: 10,
      default: '',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    vitals: {
      type: vitalsSchema,
      default: () => ({}),
    },
    careReq: {
      type: [
        {
          type: String,
          enum: CARE_OPTIONS,
        },
      ],
      default: [],
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewVersion: {
      type: Number,
      default: 1,
      min: 1,
    },
    aiReviewStatus: {
      type: String,
      enum: AI_REVIEW_STATUSES,
      default: 'idle',
    },
    aiReviewError: {
      type: String,
      trim: true,
      maxlength: 300,
      default: '',
    },
    aiReviewUpdatedAt: {
      type: Date,
      default: null,
    },
  },
  {
    id: false,
    timestamps: { createdAt: 'registeredAt', updatedAt: 'updatedAt' },
    toJSON: { virtuals: true, transform: stripInternalFields },
    toObject: { virtuals: true, transform: stripInternalFields },
  }
);

patientSchema.virtual('observations', {
  ref: 'Observation',
  localField: '_id',
  foreignField: 'patientRef',
  options: { sort: { at: 1 } },
});

patientSchema.index({ id: 1 }, { unique: true });
patientSchema.index({ type: 1, registeredAt: -1 });
patientSchema.index({ bed: 1 }, { sparse: true });
patientSchema.index({ name: 1 });

export const Patient = mongoose.model('Patient', patientSchema);
