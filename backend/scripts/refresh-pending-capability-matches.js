import 'dotenv/config';
import mongoose from 'mongoose';
import { BED_CATEGORIES, CATEGORY_CAPABILITIES } from '../src/config/constants.js';
import { Bed, Patient, Recommendation } from '../src/models/index.js';

const intensityOrder = ['General', 'Oxygen', 'Cardiac', 'ICU'];

async function refreshPendingCapabilityMatches() {
  const [patients, beds, pendingRecommendations] = await Promise.all([
    Patient.find({ type: 'candidate' }).lean(),
    Bed.find().select('no category status patientId patientRef').lean(),
    Recommendation.find({ source: 'system', status: 'Pending' }).lean(),
  ]);
  const patientById = new Map(patients.map((patient) => [patient.id, patient]));
  const usedBedNumbers = new Set(
    pendingRecommendations
      .filter((recommendation) => recommendation.suggestedBed)
      .map((recommendation) => recommendation.suggestedBed)
  );
  let updated = 0;

  for (const existing of pendingRecommendations.filter((recommendation) => recommendation.insufficient)) {
    const patient = patientById.get(existing.patientId);
    if (!patient) continue;

    const careRequirements = Array.isArray(patient.careReq) ? patient.careReq : [];
    const matchingCategories = BED_CATEGORIES.filter((category) => {
      if (careRequirements.length === 0) return false;
      return careRequirements.every((requirement) =>
        CATEGORY_CAPABILITIES[category].includes(requirement)
      );
    }).sort((left, right) => intensityOrder.indexOf(left) - intensityOrder.indexOf(right));

    let category = matchingCategories[0] || null;
    let baseline = false;
    if (!category && careRequirements.length === 0 && patient.condition !== 'Critical') {
      category = 'General';
      baseline = true;
    }
    if (!category) continue;

    const availableBed = beds
      .filter((bed) => {
        if (bed.category !== category) return false;
        if (bed.status !== 'Available') return false;
        if (bed.patientId || bed.patientRef) return false;
        if (bed.no === patient.bed || usedBedNumbers.has(bed.no)) return false;
        return true;
      })
      .sort((left, right) => left.no - right.no)[0];

    const recommendation = await Recommendation.findById(existing._id);
    recommendation.suggestedCategory = category;
    recommendation.suggestedBed = availableBed?.no ?? null;
    recommendation.suggestedBedRef = availableBed?._id ?? null;
    recommendation.insufficient = false;
    recommendation.missing = baseline
      ? ['Recorded care requirements']
      : availableBed
        ? []
        : ['Available bed in the matching category'];
    recommendation.reason = baseline
      ? 'No care requirements were recorded. A General bed is shown as a baseline only; a clinician must confirm suitability.'
      : availableBed
        ? 'Gemini is unavailable. This match uses recorded care requirements and bed capabilities only; clinician review is required.'
        : 'The recorded care requirements match this bed category, but no bed in that category is currently available. Clinician review is required.';
    recommendation.reasons = [recommendation.reason];
    await recommendation.save();

    if (availableBed) usedBedNumbers.add(availableBed.no);
    updated += 1;
  }

  return { updated };
}

if (!process.env.MONGODB_URI) {
  console.error('MONGODB_URI is required to refresh pending capability matches.');
  process.exitCode = 1;
} else {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    const result = await refreshPendingCapabilityMatches();
    console.info(JSON.stringify({ message: 'Pending capability matches refreshed.', ...result }));
  } catch (error) {
    console.error(`Failed to refresh capability matches: ${error.message}`);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
