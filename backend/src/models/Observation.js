import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { CARE_OPTIONS, OBSERVATION_TRENDS } from '../config/constants.js';
import { stripInternalFields, vitalsSchema } from './shared.js';

const observationSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      trim: true,
      default: () => `O-${crypto.randomUUID().slice(0, 8)}`,
    },
    patientRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      required: [true, 'Patient reference is required.'],
    },
    patientId: {
      type: String,
      required: [true, 'Patient ID is required.'],
      trim: true,
      match: [/^P-\d+$/, 'Patient ID must match P-<number> format.'],
    },
    at: {
      type: Date,
      required: true,
      default: Date.now,
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    by: {
      type: String,
      required: [true, 'Recording staff display name is required.'],
      trim: true,
      maxlength: 120,
    },
    note: {
      type: String,
      required: [true, 'Observation note is required.'],
      trim: true,
      minlength: [1, 'Observation note cannot be empty.'],
      maxlength: 2000,
    },
    trend: {
      type: String,
      enum: OBSERVATION_TRENDS,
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
  },
  {
    id: false,
    timestamps: { createdAt: 'createdAt', updatedAt: false },
    toJSON: { transform: stripInternalFields },
    toObject: { transform: stripInternalFields },
  }
);

observationSchema.index({ id: 1 }, { unique: true });
observationSchema.index({ patientRef: 1, at: -1 });
observationSchema.index({ patientId: 1, at: -1 });

function rejectOverwrite() {
  throw new Error('Historical observations are append-only and cannot be overwritten.');
}

observationSchema.pre('updateOne', rejectOverwrite);
observationSchema.pre('updateMany', rejectOverwrite);
observationSchema.pre('findOneAndUpdate', rejectOverwrite);
observationSchema.pre('replaceOne', rejectOverwrite);
observationSchema.pre('findOneAndReplace', rejectOverwrite);

export const Observation = mongoose.model('Observation', observationSchema);
