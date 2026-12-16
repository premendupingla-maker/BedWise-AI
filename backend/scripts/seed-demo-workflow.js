import 'dotenv/config';
import mongoose from 'mongoose';
import { Bed, Patient, Recommendation, TransferHistory } from '../src/models/index.js';
import { BED_CATEGORIES } from '../src/config/constants.js';
import { DEMO_ADMISSION_NOTE } from '../src/db/demoAdmissions.js';
import { computeCapabilityMatches } from '../src/services/recommendationMatcher.js';

const MATCH_NOTE =
  'Bed fit is calculated from recorded care requirements and available bed capabilities. Clinician review is required.';
const PLACEHOLDER_ACTOR = 'Synthetic demo record';
const EXAMPLE_COUNT = 5;
const LEAST_INTENSIVE_FIRST = ['General', 'Oxygen', 'Cardiac', 'ICU'];

async function seedDemoWorkflow() {
  const patients = await Patient.find({
    notes: DEMO_ADMISSION_NOTE,
    type: 'admitted',
    bed: { $ne: null },
  })
    .sort({ id: 1 })
    .lean();

  if (!patients.length) {
    throw new Error('No synthetic demo admissions found. Run `npm run seed:demo-admissions` first.');
  }

  const patientIds = patients.map((patient) => patient.id);
  const [existingMatches, otherRecommendations] = await Promise.all([
    Recommendation.find({ patientId: { $in: patientIds }, source: 'system' }).lean(),
    Recommendation.find({ patientId: { $in: patientIds }, source: { $ne: 'system' } })
      .select('patientId')
      .lean(),
  ]);
  const byPatient = new Map(existingMatches.map((item) => [item.patientId, item]));
  const occupiedPatientIds = new Set(otherRecommendations.map((item) => item.patientId));
  const usedSuggestedBeds = new Set();
  const recommendationIds = [];
  let createdRecommendations = 0;

  for (const patient of patients) {
    if (recommendationIds.length >= EXAMPLE_COUNT) break;
    if (occupiedPatientIds.has(patient.id)) continue;

    const matches = computeCapabilityMatches(patient.careReq);
    const rankedCategories = BED_CATEGORIES
      .filter((category) => matches[category] > 0)
      .sort((left, right) =>
        matches[right] - matches[left] ||
        LEAST_INTENSIVE_FIRST.indexOf(left) - LEAST_INTENSIVE_FIRST.indexOf(right)
      );
    let suggestedCategory = null;
    let suggestedBed = null;

    for (const category of rankedCategories) {
      const availableBed = await Bed.findOne({
        category,
        status: 'Available',
        patientRef: null,
        patientId: null,
        no: { $nin: [...usedSuggestedBeds] },
      }).sort({ no: 1 }).lean();
      if (availableBed && availableBed.no !== patient.bed) {
        suggestedCategory = category;
        suggestedBed = availableBed;
        break;
      }
    }

    if (!suggestedCategory || !suggestedBed) continue;

    const currentBed = patient.bed ? await Bed.findOne({ no: patient.bed }).lean() : null;
    const existing = byPatient.get(patient.id);
    const recommendation = existing
      ? await Recommendation.findById(existing._id)
      : new Recommendation({
          id: `R-MATCH-${String(recommendationIds.length + 1).padStart(3, '0')}`,
          patientRef: patient._id,
          patientId: patient.id,
          reviewVersion: patient.reviewVersion || 1,
        });

    Object.assign(recommendation, {
      patientType: 'admitted',
      fromBed: patient.bed ?? null,
      currentCategory: currentBed?.category ?? null,
      suggestedCategory,
      suggestedBed: suggestedBed.no,
      suggestedBedRef: suggestedBed._id,
      insufficient: false,
      status: 'Pending',
      matches,
      missing: [],
      reason: MATCH_NOTE,
      reasons: [MATCH_NOTE],
      humanCategory: null,
      humanBed: null,
      humanBedRef: null,
      approvedBy: null,
      decidedBy: null,
      decisionNote: '',
      decidedAt: null,
      source: 'system',
      reviewVersion: patient.reviewVersion || 1,
    });
    await recommendation.save();

    if (!existing) createdRecommendations += 1;
    recommendationIds.push(recommendation.id);
    usedSuggestedBeds.add(suggestedBed.no);
  }

  const removedPlaceholderTransfers = await TransferHistory.deleteMany({
    approver: PLACEHOLDER_ACTOR,
    recId: { $in: recommendationIds },
  });

  return {
    createdRecommendations,
    totalRecommendations: recommendationIds.length,
    resetToPending: recommendationIds.length - createdRecommendations,
    removedPlaceholderTransfers: removedPlaceholderTransfers.deletedCount,
  };
}

if (!process.env.MONGODB_URI) {
  console.error('MONGODB_URI is required to seed demo workflow records.');
  process.exitCode = 1;
} else {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    const result = await seedDemoWorkflow();
    console.info(JSON.stringify({ message: 'Synthetic demo workflow data seeded.', ...result }));
  } catch (error) {
    console.error(`Failed to seed demo workflow: ${error.message}`);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
