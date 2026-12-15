import mongoose from 'mongoose';
import { ACTIVITY_ENTITY_TYPES } from '../config/constants.js';
import { stripInternalFields } from './shared.js';

const activitySchema = new mongoose.Schema(
  {
    text: {
      type: String,
      required: [true, 'Activity text is required.'],
      trim: true,
      minlength: [1, 'Activity text cannot be empty.'],
      maxlength: 500,
    },
    action: {
      type: String,
      trim: true,
      maxlength: 100,
      default: 'system',
    },
    entityType: {
      type: String,
      enum: ACTIVITY_ENTITY_TYPES,
      default: 'system',
    },
    entityId: {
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

activitySchema.index({ at: -1 });
activitySchema.index({ actorRef: 1, at: -1 });

export const Activity = mongoose.model('Activity', activitySchema);
