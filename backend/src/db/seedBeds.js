import { Bed } from '../models/Bed.js';

export function buildInitialBedInventory() {
  return Array.from({ length: 500 }, (_, index) => {
    const no = index + 1;
    const category = no <= 200 ? 'General' : no <= 250 ? 'ICU' : no <= 400 ? 'Oxygen' : 'Cardiac';
    return { no, category, status: 'Available' };
  });
}

export async function seedInitialBeds() {
  const operations = buildInitialBedInventory().map(({ no, category, status }) => ({
    updateOne: {
      filter: { no },
      update: { $setOnInsert: { no, bedNumber: no, category, status } },
      upsert: true,
    },
  }));

  const result = await Bed.collection.bulkWrite(operations, { ordered: false });
  return result.upsertedCount;
}