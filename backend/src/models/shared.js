import mongoose from 'mongoose';

export const positiveIntValidator = {
  validator: (value) => value === null || value === undefined || (Number.isInteger(value) && value >= 1),
  message: '{PATH} must be a positive integer.',
};

export const vitalsSchema = new mongoose.Schema(
  {
    hr: { type: Number, min: 0, max: 300, default: null },
    bp: { type: String, trim: true, maxlength: 30, default: '' },
    spo2: { type: Number, min: 0, max: 100, default: null },
    temp: { type: Number, min: 25, max: 45, default: null },
    weight: { type: Number, min: 0, max: 500, default: null },
  },
  { _id: false }
);

export function stripInternalFields(_doc, ret) {
  if (ret._id !== undefined) {
    ret._id = String(ret._id);
  }
  delete ret.__v;
  return ret;
}
