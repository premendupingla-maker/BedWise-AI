import test from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {
  Activity,
  Bed,
  Escalation,
  Observation,
  Patient,
  Recommendation,
  TransferHistory,
  User,
} from '../src/models/index.js';
import { buildInitialBedInventory } from '../src/db/seedBeds.js';
import { buildDemoAdmissions, DEMO_ADMISSION_NOTE } from '../src/db/demoAdmissions.js';

test('initial bed inventory contains all 500 beds in the requested categories', () => {
  const beds = buildInitialBedInventory();

  assert.equal(beds.length, 500);
  assert.deepEqual(beds[0], { no: 1, category: 'General', status: 'Available' });
  assert.deepEqual(beds[199], { no: 200, category: 'General', status: 'Available' });
  assert.deepEqual(beds[200], { no: 201, category: 'ICU', status: 'Available' });
  assert.deepEqual(beds[249], { no: 250, category: 'ICU', status: 'Available' });
  assert.deepEqual(beds[250], { no: 251, category: 'Oxygen', status: 'Available' });
  assert.deepEqual(beds[399], { no: 400, category: 'Oxygen', status: 'Available' });
  assert.deepEqual(beds[400], { no: 401, category: 'Cardiac', status: 'Available' });
  assert.deepEqual(beds[499], { no: 500, category: 'Cardiac', status: 'Available' });
});

test('demo admissions contain 200 unique, clearly marked examples across all categories', () => {
  const admissions = buildDemoAdmissions();
  const counts = admissions.reduce((totals, admission) => {
    totals[admission.category] = (totals[admission.category] || 0) + 1;
    return totals;
  }, {});

  assert.equal(admissions.length, 200);
  assert.equal(new Set(admissions.map((admission) => admission.name)).size, 200);
  assert.equal(new Set(admissions.map((admission) => admission.problem)).size, 20);
  assert.deepEqual(
    counts,
    { General: 80, ICU: 20, Oxygen: 60, Cardiac: 40 }
  );
  assert.equal(DEMO_ADMISSION_NOTE.startsWith('DEMO DATA ONLY:'), true);
});

test('User model normalizes username/email and strips sensitive auth fields on serialization', async () => {
  const user = new User({
    name: 'Dr. Jane Doe',
    username: 'Jane.Doe',
    email: 'JANE@Example.COM',
    passwordHash: '$2a$12$fakehashvalue',
    role: 'Doctor',
    tokenVersion: 3,
    passwordResetTokenHash: 'secret-reset-hash',
  });

  await user.validate();
  assert.equal(user.usernameNormalized, 'jane.doe');
  assert.equal(user.email, 'jane@example.com');

  const json = user.toJSON();
  assert.equal(json.passwordHash, undefined);
  assert.equal(json.passwordResetTokenHash, undefined);
  assert.equal(json.tokenVersion, undefined);
  assert.equal(json.usernameNormalized, undefined);
  assert.equal(json.role, 'Doctor');
});

test('Bed model enforces positive integer bed numbers, categories, statuses, and availability rules', () => {
  const validBed = new Bed({ no: 101, category: 'ICU', status: 'Available' });
  assert.equal(validBed.validateSync(), undefined);
  assert.equal(validBed.isAssignable(), true);

  const reservedBed = new Bed({ no: 102, category: 'ICU', status: 'Reserved' });
  assert.equal(reservedBed.isAssignable(), false);

  const zeroBed = new Bed({ no: 0, category: 'ICU', status: 'Available' });
  assert.ok(zeroBed.validateSync().errors.no);

  const decimalBed = new Bed({ no: 1.5, category: 'General', status: 'Available' });
  assert.ok(decimalBed.validateSync().errors.no);

  const linkedAvailableBed = new Bed({
    no: 103,
    category: 'General',
    status: 'Available',
    patientId: 'P-1',
  });
  assert.ok(linkedAvailableBed.validateSync().errors.patientId);
});

test('Patient and Observation models match frontend P-... format and enforce append-only observations', async () => {
  const patient = new Patient({
    id: 'P-1',
    type: 'candidate',
    name: 'Rahim Ahmed',
    age: 45,
    gender: 'Male',
    problem: 'Chest pain',
    condition: 'Medium',
    vitals: { hr: 88, bp: '130/85', spo2: 96, temp: 37.2, weight: 72 },
    careReq: ['Cardiac monitoring'],
  });
  assert.equal(patient.validateSync(), undefined);
  assert.equal(patient.id, 'P-1');

  const badIdPatient = new Patient({
    id: '123',
    name: 'Test',
    age: 30,
    gender: 'Other',
    problem: 'Fever / Infection',
    condition: 'Simple',
  });
  assert.ok(badIdPatient.validateSync().errors.id);

  const obs = new Observation({
    patientRef: new mongoose.Types.ObjectId(),
    patientId: 'P-1',
    by: 'Nurse A (Nurse)',
    note: 'Vitals stable after oxygen mask.',
    trend: 'stable',
    vitals: { spo2: 98 },
    careReq: ['Oxygen therapy'],
  });
  assert.equal(obs.validateSync(), undefined);

  await assert.rejects(
    () => Observation.updateOne({ _id: obs._id }, { $set: { note: 'Edited' } }),
    /append-only/
  );
  await assert.rejects(
    () => Observation.findOneAndUpdate({ _id: obs._id }, { $set: { note: 'Edited' } }),
    /append-only/
  );
});

test('Recommendation, TransferHistory, Escalation, and Activity models validate required contracts', () => {
  const patientId = new mongoose.Types.ObjectId();

  const rec = new Recommendation({
    id: 'R-1',
    patientRef: patientId,
    patientId: 'P-1',
    patientType: 'candidate',
    suggestedCategory: 'Cardiac',
    suggestedBed: 401,
    status: 'Pending',
    reasons: ['Cardiac monitoring required'],
  });
  assert.equal(rec.validateSync(), undefined);

  const transfer = new TransferHistory({
    id: 'T-1',
    patientRef: patientId,
    patientId: 'P-1',
    name: 'Rahim Ahmed',
    type: 'candidate',
    from: 'New Admission',
    to: 'Bed 401 (Cardiac)',
    toBed: 401,
    toCategory: 'Cardiac',
    outcome: 'Approved',
    approver: 'Dr. Smith (Doctor)',
  });
  assert.equal(transfer.validateSync(), undefined);

  const escalation = new Escalation({
    note: 'Contacted duty doctor',
    contacted: 'Duty doctor',
    actor: 'Nurse A (Nurse)',
  });
  assert.equal(escalation.validateSync(), undefined);

  const activity = new Activity({
    text: 'New candidate registered: Rahim Ahmed (P-1)',
    action: 'patient.register',
    entityType: 'patient',
    entityId: 'P-1',
    actor: 'Nurse A (Nurse)',
  });
  assert.equal(activity.validateSync(), undefined);
});
