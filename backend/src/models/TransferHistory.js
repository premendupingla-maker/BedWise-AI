import mongoose from 'mongoose';
import { BED_CATEGORIES, PATIENT_TYPES, TRANSFER_OUTCOMES } from '../config/constants.js';
import { positiveIntValidator, stripInternalFields } from './shared.js';

const transferHistorySchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: [true, 'Transfer history ID is required.'],
      trim: true,
      match: [/^T-[A-Za-z0-9-]+$/, 'Transfer history ID must match T-... format.'],
    },
    recRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Recommendation',
      default: null,
    },
    recId: {
      type: String,
      trim: true,
      default: null,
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
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    type: {
      type: String,
      required: true,
      enum: PATIENT_TYPES,
    },
    from: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    fromBed: {
      type: Number,
      default: null,
      validate: positiveIntValidator,
    },
    to: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    toBed: {
      type: Number,
      default: null,
      validate: positiveIntValidator,
    },
    toCategory: {
      type: String,
      enum: [...BED_CATEGORIES, null],
      default: null,
    },
    outcome: {
      type: String,
      required: true,
      enum: TRANSFER_OUTCOMES,
    },
    approver: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    approverRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    at: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    id: false,
    timestamps: { createdAt: 'createdAt', updatedAt: false },
    toJSON: { transform: stripInternalFields },
    toObject: { transform: stripInternalFields },
  }
);

transferHistorySchema.index({ id: 1 }, { unique: true });
transferHistorySchema.index({ at: -1 });
transferHistorySchema.index({ patientRef: 1, at: -1 });
transferHistorySchema.index({ outcome: 1, at: -1 });

export const TransferHistory = mongoose.model('TransferHistory', transferHistorySchema);
