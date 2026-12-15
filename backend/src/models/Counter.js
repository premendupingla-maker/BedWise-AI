import mongoose from 'mongoose';

const counterSchema = new mongoose.Schema(
  {
    _id: {
      type: String,
      required: true,
    },
    seq: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
  },
  {
    versionKey: false,
  }
);

export const Counter = mongoose.model('Counter', counterSchema);

export async function getNextSequence(sequenceName, session = null) {
  const doc = await Counter.findOneAndUpdate(
    { _id: sequenceName },
    { $inc: { seq: 1 } },
    {
      new: true,
      upsert: true,
      ...(session ? { session } : {}),
    }
  );
  return doc.seq;
}
