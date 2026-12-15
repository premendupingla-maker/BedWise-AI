import mongoose from 'mongoose';
import { BED_CATEGORIES, RECOMMENDATION_STATUSES } from '../config/constants.js';
import { positiveIntValidator, stripInternalFields } from './shared.js';

const nullableCategory = {
  type: String,
  enum: [...BED_CATEGORIES, null],
  default: null,
};

const recommendationSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: [true, 'Recommendation ID is required.'],
      trim: true,
      match: [/^R-[A-Za-z0-9-]+$/, 'Recommendation ID must match R-... format.'],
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
    patientType: {
      type: String,
      required: true,
      enum: ['candidate', 'admitted'],
    },
    fromBed: {
      type: Number,
      default: null,
      validate: positiveIntValidator,
    },
    currentCategory: nullableCategory,
    suggestedCategory: nullableCategory,
    suggestedBed: {
      type: Number,
      default: null,
      validate: positiveIntValidator,
    },
    suggestedBedRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bed',
      default: null,
    },
    insufficient: {
      type: Boolean,
      default: false,
    },
    status: {
      type: String,
      required: true,
      enum: {
        values: RECOMMENDATION_STATUSES,
        message: 'Status must be Pending, Approved, or Rejected.',
      },
      default: 'Pending',
    },
    matches: {
      ICU: { type: Number, min: 0, max: 100 },
      General: { type: Number, min: 0, max: 100 },
      Oxygen: { type: Number, min: 0, max: 100 },
      Cardiac: { type: Number, min: 0, max: 100 },
    },
    missing: {
      type: [String],
      default: [],
    },
    reason: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    reasons: {
      type: [String],
      default: [],
    },
    humanCategory: nullableCategory,
    humanBed: {
      type: Number,
      default: null,
      validate: positiveIntValidator,
    },
    humanBedRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bed',
      default: null,
    },
    approvedBy: {
      type: String,
      trim: true,
      maxlength: 120,
      default: null,
    },
    decidedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    decisionNote: {
      type: String,
      trim: true,
      maxlength: 1000,
      default: '',
    },
    decidedAt: {
      type: Date,
      default: null,
    },
    source: {
      type: String,
      enum: ['gemini', 'manual', 'system'],
      default: 'gemini',
    },
    reviewVersion: {
      type: Number,
      default: 1,
      min: 1,
    },
  },
  {
    id: false,
    timestamps: true,
    toJSON: { transform: stripInternalFields },
    toObject: { transform: stripInternalFields },
  }
);

recommendationSchema.index({ id: 1 }, { unique: true });
recommendationSchema.index({ patientId: 1, reviewVersion: 1 }, { unique: true });
recommendationSchema.index({ patientRef: 1, createdAt: -1 });
recommendationSchema.index({ status: 1, createdAt: -1 });

export const Recommendation = mongoose.model('Recommendation', recommendationSchema);
