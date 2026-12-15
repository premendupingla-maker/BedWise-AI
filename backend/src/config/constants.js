export const USER_ROLES = Object.freeze([
  'Nurse',
  'Doctor',
  'Hospital Staff',
  'Administrator',
]);

// Public signup never allows self-assigning Administrator.
export const PUBLIC_SIGNUP_ROLES = Object.freeze([
  'Nurse',
  'Doctor',
  'Hospital Staff',
]);

export const DEFAULT_SIGNUP_ROLE = 'Hospital Staff';

export const BED_CATEGORIES = Object.freeze([
  'ICU',
  'General',
  'Oxygen',
  'Cardiac',
]);

export const CARE_OPTIONS = Object.freeze([
  'Intensive monitoring',
  'Ventilator support',
  'Oxygen therapy',
  'Cardiac monitoring',
  'General nursing',
]);

export const CATEGORY_CAPABILITIES = Object.freeze({
  ICU: Object.freeze([...CARE_OPTIONS]),
  General: Object.freeze(['General nursing']),
  Oxygen: Object.freeze(['Oxygen therapy', 'General nursing']),
  Cardiac: Object.freeze(['Cardiac monitoring', 'General nursing']),
});

export const AI_REVIEW_STATUSES = Object.freeze([
  'idle',
  'pending',
  'completed',
  'failed',
  'unavailable',
]);

export const BED_STATUSES = Object.freeze([
  'Available',
  'Occupied',
  'Reserved',
  'Maintenance',
  'Retired',
]);

export const PATIENT_TYPES = Object.freeze([
  'candidate',
  'admitted',
  'discharged',
]);

export const PATIENT_GENDERS = Object.freeze([
  'Male',
  'Female',
  'Other',
]);

export const PATIENT_CONDITIONS = Object.freeze([
  'Simple',
  'Medium',
  'Critical',
]);

export const OBSERVATION_TRENDS = Object.freeze([
  '',
  'improved',
  'stable',
  'deteriorated',
]);

export const RECOMMENDATION_STATUSES = Object.freeze([
  'Pending',
  'Approved',
  'Rejected',
]);

export const TRANSFER_OUTCOMES = Object.freeze([
  'Approved',
  'Rejected',
]);

export const ACTIVITY_ENTITY_TYPES = Object.freeze([
  'user',
  'bed',
  'patient',
  'observation',
  'recommendation',
  'transfer',
  'escalation',
  'system',
]);
