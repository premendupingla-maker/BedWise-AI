import mongoose from 'mongoose';
import { stripInternalFields } from './shared.js';

const escalationSchema = new mongoose.Schema(
  {
    note: {
      type: String,
      required: [true, 'Escalation note is required.'],
      trim: true,
      minlength: [1, 'Escalation note cannot be empty.'],
      maxlength: 1000,
    },
    contacted: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    patientRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Patient',
      default: null,
    },
    patientId: {
      type: String,
      trim: true,
      default: null,
    },
    actorRef: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    actor: {
      type: String,
      required: [true, 'Actor display name is required.'],
      trim: true,
      maxlength: 120,
    },
    at: {
      type: Date,
      required: true,
      default: Date.now,
    },
  },
  {
    timestamps: { createdAt: 'createdAt', updatedAt: false },
    toJSON: { transform: stripInternalFields },
    toObject: { transform: stripInternalFields },
  }
);

escalationSchema.index({ at: -1 });
escalationSchema.index({ actorRef: 1, at: -1 });

export const Escalation = mongoose.model('Escalation', escalationSchema);
