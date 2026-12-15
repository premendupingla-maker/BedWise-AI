import { z } from 'zod';
import { BED_CATEGORIES, CATEGORY_CAPABILITIES } from '../config/constants.js';

export const MAX_GEMINI_RESPONSE_BYTES = 16 * 1024;

export const GEMINI_RESPONSE_JSON_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['insufficient', 'suggestedCategory', 'rationale', 'missingInformation'],
  properties: {
    insufficient: { type: 'boolean' },
    suggestedCategory: {
      type: ['string', 'null'],
      enum: [...BED_CATEGORIES, null],
    },
    rationale: { type: 'string', minLength: 1, maxLength: 600 },
    missingInformation: {
      type: 'array',
      maxItems: 10,
      items: { type: 'string', minLength: 1, maxLength: 120 },
    },
  },
});

const geminiOutputSchema = z
  .object({
    insufficient: z.boolean(),
    suggestedCategory: z.enum(BED_CATEGORIES).nullable(),
    rationale: z.string().trim().min(1).max(600),
    missingInformation: z.array(z.string().trim().min(1).max(120)).max(10),
  })
  .strict();

export function sanitizeText(value, maxLength = 600) {
  return String(value ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function compactVitals(vitals = {}) {
  const out = {};
  if (vitals.hr !== null && vitals.hr !== undefined && vitals.hr !== '') out.hr = vitals.hr;
  if (vitals.bp !== null && vitals.bp !== undefined && vitals.bp !== '') {
    out.bp = sanitizeText(vitals.bp, 30);
  }
  if (vitals.spo2 !== null && vitals.spo2 !== undefined && vitals.spo2 !== '') out.spo2 = vitals.spo2;
  if (vitals.temp !== null && vitals.temp !== undefined && vitals.temp !== '') out.temp = vitals.temp;
  if (vitals.weight !== null && vitals.weight !== undefined && vitals.weight !== '') out.weight = vitals.weight;
  return out;
}

export function buildDeidentifiedPromptPayload(patient, beds = [], latestObservation = null) {
  const currentBed = patient.bed
    ? beds.find((b) => b.no === patient.bed) || null
    : null;

  const bedInventoryByCategory = BED_CATEGORIES.map((category) => {
    const inCategory = beds.filter((b) => b.category === category);
    const availableCount = inCategory.filter((b) => b.status === 'Available').length;
    return {
      category,
      capabilities: [...CATEGORY_CAPABILITIES[category]],
      availableCount,
      totalCount: inCategory.length,
    };
  });

  return {
    patientProfile: {
      patientType: patient.type,
      age: patient.age,
      gender: patient.gender,
      presentingProblem: sanitizeText(patient.problem, 200),
      condition: patient.condition,
      vitals: compactVitals(patient.vitals),
      careRequirements: Array.isArray(patient.careReq) ? [...patient.careReq] : [],
      latestObservationTrend: latestObservation?.trend || '',
      hasCurrentBed: Boolean(patient.bed),
      currentBedCategory: currentBed?.category || null,
    },
    bedInventoryByCategory,
  };
}

function unwrapJsonText(rawText) {
  const trimmed = String(rawText ?? '').trim();
  const fencedMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fencedMatch ? fencedMatch[1].trim() : trimmed;
}

export function parseAndValidateGeminiOutput(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    const err = new Error('Gemini returned an empty response.');
    err.code = 'AI_MALFORMED_OUTPUT';
    throw err;
  }

  if (Buffer.byteLength(rawText, 'utf8') > MAX_GEMINI_RESPONSE_BYTES) {
    const err = new Error('Gemini response exceeded maximum allowed size.');
    err.code = 'AI_RESPONSE_TOO_LARGE';
    throw err;
  }

  let parsed;
  try {
    parsed = JSON.parse(unwrapJsonText(rawText));
  } catch {
    const err = new Error('Gemini returned malformed JSON.');
    err.code = 'AI_MALFORMED_OUTPUT';
    throw err;
  }

  const validated = geminiOutputSchema.safeParse(parsed);
  if (!validated.success) {
    const err = new Error('Gemini output failed strict schema validation.');
    err.code = 'AI_INVALID_OUTPUT';
    throw err;
  }

  const rationale = sanitizeText(validated.data.rationale, 600);
  if (!rationale) {
    const err = new Error('Gemini output rationale was empty after sanitization.');
    err.code = 'AI_INVALID_OUTPUT';
    throw err;
  }

  const missingInformation = validated.data.missingInformation
    .map((item) => sanitizeText(item, 120))
    .filter(Boolean);

  let insufficient = validated.data.insufficient;
  let suggestedCategory = validated.data.suggestedCategory;

  if (insufficient) {
    suggestedCategory = null;
  } else if (!suggestedCategory) {
    insufficient = true;
  }

  return {
    insufficient,
    suggestedCategory,
    rationale,
    missingInformation,
  };
}

export function computeCapabilityMatches(careReq = []) {
  const required = Array.isArray(careReq) ? careReq : [];
  const matches = {};

  for (const category of BED_CATEGORIES) {
    if (required.length === 0) {
      matches[category] = 0;
      continue;
    }
    const features = CATEGORY_CAPABILITIES[category] || [];
    const satisfied = required.filter((item) => features.includes(item)).length;
    matches[category] = Math.round((satisfied / required.length) * 100);
  }

  return matches;
}

export function evaluateAndSelectBed({ validatedOutput, patient, beds = [] }) {
  const matches = computeCapabilityMatches(patient.careReq);
  const currentBed = patient.bed ? beds.find((b) => b.no === patient.bed) || null : null;

  let insufficient = validatedOutput.insufficient;
  let suggestedCategory = validatedOutput.suggestedCategory;
  let suggestedBed = null;
  let suggestedBedRef = null;
  const reasons = [validatedOutput.rationale];
  const missing = [...validatedOutput.missingInformation];

  if (!insufficient && suggestedCategory) {
    const capabilities = CATEGORY_CAPABILITIES[suggestedCategory] || [];
    const required = Array.isArray(patient.careReq) ? patient.careReq : [];
    const unsupported = required.filter((req) => !capabilities.includes(req));

    if (unsupported.length > 0) {
      insufficient = true;
      suggestedCategory = null;
      reasons.push(
        `Suggested category did not satisfy recorded care requirements (${unsupported.join(', ')}). Clinical review is required.`
      );
      if (!missing.includes('Clinical review of care requirements vs bed capabilities')) {
        missing.push('Clinical review of care requirements vs bed capabilities');
      }
    } else {
      const availableMatchingBeds = beds
        .filter(
          (bed) =>
            bed.category === suggestedCategory &&
            bed.status === 'Available' &&
            bed.no !== patient.bed &&
            !bed.patientId &&
            !bed.patientRef
        )
        .sort((a, b) => a.no - b.no);

      const selected = availableMatchingBeds[0] || null;
      if (selected) {
        suggestedBed = selected.no;
        suggestedBedRef = selected._id ? String(selected._id) : null;
      } else {
        reasons.push(
          `No Available bed in ${suggestedCategory} inventory; human clinical review is required.`
        );
      }
    }
  } else {
    suggestedCategory = null;
    insufficient = true;
  }

  return {
    patientRef: String(patient._id),
    patientId: patient.id,
    patientType: patient.type === 'admitted' ? 'admitted' : 'candidate',
    fromBed: patient.bed ?? null,
    currentCategory: currentBed?.category ?? null,
    suggestedCategory,
    suggestedBed,
    suggestedBedRef,
    insufficient,
    status: 'Pending',
    matches,
    missing,
    reason: reasons.join(' '),
    reasons,
    source: 'gemini',
  };
}
