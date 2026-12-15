import mongoose from 'mongoose';
import { BED_CATEGORIES, BED_STATUSES } from '../config/constants.js';
import { positiveIntValidator, stripInternalFields } from './shared.js';

const bedSchema = new mongoose.Schema(
  {
    bedNumber: {
      type: mongoose.Schema.Types.Mixed,
      default: undefined,
    },
    no: {
      type: Number,
      required: [true, 'Bed number is required.'],
      validate: {
        validator: (value) => Number.isInteger(value) && value >= 1,
        message: 'Bed number must be a positive integer.',
      },
    },
    category: {
      type: String,
      required: [true, 'Bed category is required.'],
      enum: {
        values: BED_CATEGORIES,
        message: 'Bed category must be ICU, General, Oxygen, or Cardiac.',
      },
    },
    status: {
      type: String,
      required: true,
      enum: {
        values: BED_STATUSES,
        message: 'Bed status must be Available, Occupied, Reserved, Maintenance, or Retired.',
      },
      default: 'Available',
    },
    patientRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      default: null,
      validate: {
        validator(value) {
          return !(this.status === 'Available' && value != null);
        },
        message: 'An Available bed cannot remain linked to a patient.',
      },
    },
    patientId: {
      type: String,
      trim: true,
      default: null,
      validate: {
        validator(value) {
          return !(this.status === 'Available' && value != null && value !== '');
        },
        message: 'An Available bed cannot remain linked to a patient.',
      },
    },
    notes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: '',
    },
  },
  {
    timestamps: true,
    toJSON: { transform: stripInternalFields },
    toObject: { transform: stripInternalFields },
  }
);

bedSchema.index({ no: 1 }, { unique: true });
bedSchema.index({ category: 1, status: 1 });
bedSchema.index({ status: 1 });
bedSchema.index({ patientRef: 1 }, { sparse: true });

bedSchema.methods.isAssignable = function isAssignable() {
  return this.status === 'Available';
};

export { positiveIntValidator };
export const Bed = mongoose.model('Bed', bedSchema);
