import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/services/authService.js';
import {
  createInMemoryHospitalRepo,
  createInMemoryUserRepo,
  createTestConfig,
  extractCookies,
  toCookieHeader,
} from './helpers/testHelpers.js';

async function setupDomainApp() {
  const config = createTestConfig({ AUTH_RATE_LIMIT_MAX: '200' });
  const userRepo = createInMemoryUserRepo();
  const hospitalRepo = createInMemoryHospitalRepo();
  const app = createApp({
    config,
    userRepo,
    hospitalRepo,
    withTransaction: async (work) => work(null),
    getDatabaseHealth: () => ({ connected: true, state: 'connected' }),
  });

  const passwordHash = await hashPassword('Password123!', 4);
  const seedUsers = [
    { name: 'Dr. Maya', username: 'drmaya', email: 'maya@hospital.org', role: 'Doctor' },
    { name: 'Nurse Leo', username: 'nleo', email: 'leo@hospital.org', role: 'Nurse' },
    { name: 'Desk Sam', username: 'ssam', email: 'sam@hospital.org', role: 'Hospital Staff' },
    { name: 'Admin Ada', username: 'aada', email: 'ada@hospital.org', role: 'Administrator' },
  ];

  const sessions = {};
  for (const u of seedUsers) {
    await userRepo.createUser({
      ...u,
      usernameNormalized: u.username.toLowerCase(),
      passwordHash,
      isActive: true,
      tokenVersion: 0,
    });
    const res = await request(app).post('/api/v1/auth/signin').send({
      identifier: u.username,
      password: 'Password123!',
    });
    const cookies = extractCookies(res.headers['set-cookie']);
    sessions[u.role] = {
      cookieHeader: toCookieHeader(cookies),
      csrfToken: cookies[config.cookies.csrfName],
    };
  }

  return { app, sessions, hospitalRepo };
}

test('unauthenticated requests to clinical/hospital endpoints are rejected with 401', async () => {
  const { app } = await setupDomainApp();

  for (const path of ['/api/v1/patients', '/api/v1/beds', '/api/v1/dashboard', '/api/v1/escalations', '/api/v1/activity', '/api/v1/transfers', '/api/v1/recommendations']) {
    const res = await request(app).get(path);
    assert.equal(res.status, 401, `Expected 401 for ${path}`);
  }
});

test('patient registration generates unique P-... IDs concurrently and derives staff identity from session', async () => {
  const { app, sessions } = await setupDomainApp();
  const staff = sessions['Hospital Staff'];

  const payloads = [
    { name: 'Patient One', age: 30, gender: 'Male', problem: 'Chest pain', condition: 'Medium', createdBy: 'spoofed-id' },
    { name: 'Patient Two', age: 42, gender: 'Female', problem: 'Fever / Infection', condition: 'Simple' },
    { name: 'Patient Three', age: 67, gender: 'Other', problem: 'Breathing difficulty', condition: 'Critical' },
  ];

  const responses = await Promise.all(
    payloads.map((body) =>
      request(app)
        .post('/api/v1/patients')
        .set('Cookie', staff.cookieHeader)
        .set('X-CSRF-Token', staff.csrfToken)
        .send(body)
    )
  );

  responses.forEach((res) => assert.equal(res.status, 201));
  const ids = responses.map((r) => r.body.data.patient.id).sort();
  assert.deepEqual(ids, ['P-1', 'P-2', 'P-3']);
  assert.equal(responses[0].body.data.patient.type, 'candidate');
  assert.equal(responses[0].body.data.patient.patientId, 'BEDWISE-P-1');
  assert.notEqual(responses[0].body.data.patient.createdBy, 'spoofed-id');

  const listRes = await request(app)
    .get('/api/v1/patients?q=Breathing&type=candidate')
    .set('Cookie', staff.cookieHeader);
  assert.equal(listRes.status, 200);
  assert.equal(listRes.body.data.items.length, 1);
  assert.equal(listRes.body.data.items[0].name, 'Patient Three');
});

test('bed status rules enforce unique positive bed numbers and block direct changes to occupied beds', async () => {
  const { app, sessions, hospitalRepo } = await setupDomainApp();
  const staff = sessions['Hospital Staff'];
  const doctor = sessions.Doctor;

  const b1 = await request(app)
    .post('/api/v1/beds')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({ no: 101, category: 'ICU', status: 'Available' });
  assert.equal(b1.status, 201);
  assert.equal(b1.body.data.bed.no, 101);

  const dup = await request(app)
    .post('/api/v1/beds')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({ no: 101, category: 'ICU', status: 'Available' });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.code, 'DUPLICATE_BED');

  const autoBed = await request(app)
    .post('/api/v1/beds')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({ category: 'General', status: 'Reserved' });
  assert.equal(autoBed.status, 201);
  assert.equal(autoBed.body.data.bed.no, 102);

  // Register patient and approve into Bed 101
  const pRes = await request(app)
    .post('/api/v1/patients')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({ name: 'Rahim Ahmed', age: 50, gender: 'Male', problem: 'Chest pain', condition: 'Critical' });
  const patient = pRes.body.data.patient;

  await hospitalRepo._seedRecommendation({
    id: 'R-1',
    patientRef: patient._id,
    patientId: patient.id,
    patientType: 'candidate',
    suggestedCategory: 'ICU',
    suggestedBed: 101,
    status: 'Pending',
  });

  const approveRes = await request(app)
    .post('/api/v1/recommendations/R-1/decide')
    .set('Cookie', doctor.cookieHeader)
    .set('X-CSRF-Token', doctor.csrfToken)
    .send({ action: 'approve', category: 'ICU', bed: 101 });
  assert.equal(approveRes.status, 200);
  assert.equal(approveRes.body.data.bed.status, 'Occupied');

  // Direct bed status change on occupied bed must fail with 409 BED_OCCUPIED
  const directChange = await request(app)
    .patch('/api/v1/beds/101/status')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({ status: 'Maintenance' });
  assert.equal(directChange.status, 409);
  assert.equal(directChange.body.error.code, 'BED_OCCUPIED');
});

test('role permission matrix enforces clinical authorization for observations, transfer decisions, and discharge', async () => {
  const { app, sessions, hospitalRepo } = await setupDomainApp();
  const doctor = sessions.Doctor;
  const nurse = sessions.Nurse;
  const staff = sessions['Hospital Staff'];
  const admin = sessions.Administrator;

  await request(app)
    .post('/api/v1/beds')
    .set('Cookie', admin.cookieHeader)
    .set('X-CSRF-Token', admin.csrfToken)
    .send({ no: 201, category: 'Cardiac', status: 'Available' });

  const pRes = await request(app)
    .post('/api/v1/patients')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({
      name: 'Nadia Islam',
      age: 38,
      gender: 'Female',
      problem: 'Chest pain',
      condition: 'Medium',
      vitals: { hr: 84, bp: '125/80' },
    });
  const patient = pRes.body.data.patient;

  await hospitalRepo._seedRecommendation({
    id: 'R-2',
    patientRef: patient._id,
    patientId: patient.id,
    patientType: 'candidate',
    suggestedCategory: 'Cardiac',
    suggestedBed: 201,
    status: 'Pending',
  });

  // Non-clinical roles (Hospital Staff and Administrator) cannot decide transfers
  for (const roleSession of [staff, admin]) {
    const denied = await request(app)
      .post('/api/v1/recommendations/R-2/decide')
      .set('Cookie', roleSession.cookieHeader)
      .set('X-CSRF-Token', roleSession.csrfToken)
      .send({ action: 'approve', category: 'Cardiac', bed: 201 });
    assert.equal(denied.status, 403);
    assert.equal(denied.body.error.code, 'FORBIDDEN');
  }

  // Nurse (authorized clinical staff) approves admission
  const approved = await request(app)
    .post('/api/v1/recommendations/R-2/decide')
    .set('Cookie', nurse.cookieHeader)
    .set('X-CSRF-Token', nurse.csrfToken)
    .send({ action: 'approve', category: 'Cardiac', bed: 201 });
  assert.equal(approved.status, 200);
  assert.equal(approved.body.data.patient.type, 'admitted');
  assert.equal(approved.body.data.transfer.approver, 'Nurse Leo (Nurse)');

  // Hospital Staff and Administrator cannot enter clinical observations
  for (const roleSession of [staff, admin]) {
    const deniedObs = await request(app)
      .post(`/api/v1/patients/${patient.id}/observations`)
      .set('Cookie', roleSession.cookieHeader)
      .set('X-CSRF-Token', roleSession.csrfToken)
      .send({ note: 'Unauthorized entry attempt' });
    assert.equal(deniedObs.status, 403);
  }

  // Doctor appends first observation (updates spo2, preserves previous hr/bp)
  const obs1 = await request(app)
    .post(`/api/v1/patients/${patient.id}/observations`)
    .set('Cookie', doctor.cookieHeader)
    .set('X-CSRF-Token', doctor.csrfToken)
    .send({
      note: 'Initial cardiac monitoring started.',
      trend: 'stable',
      vitals: { spo2: 97 },
      careReq: ['Cardiac monitoring'],
    });
  assert.equal(obs1.status, 201);
  assert.equal(obs1.body.data.patient.vitals.hr, 84);
  assert.equal(obs1.body.data.patient.vitals.spo2, 97);

  // Nurse appends second observation (does not overwrite first)
  const obs2 = await request(app)
    .post(`/api/v1/patients/${patient.id}/observations`)
    .set('Cookie', nurse.cookieHeader)
    .set('X-CSRF-Token', nurse.csrfToken)
    .send({
      note: 'Patient resting comfortably.',
      trend: 'improved',
      vitals: { hr: 76 },
    });
  assert.equal(obs2.status, 201);
  assert.equal(obs2.body.data.patient.observations.length, 2);
  assert.equal(obs2.body.data.patient.observations[0].note, 'Initial cardiac monitoring started.');
  assert.equal(obs2.body.data.patient.observations[1].note, 'Patient resting comfortably.');
  assert.equal(obs2.body.data.patient.vitals.hr, 76);
  assert.equal(obs2.body.data.patient.vitals.spo2, 97);

  // Hospital Staff cannot discharge; Doctor can discharge and frees Bed 201
  const staffDischarge = await request(app)
    .post(`/api/v1/patients/${patient.id}/discharge`)
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({});
  assert.equal(staffDischarge.status, 403);

  const docDischarge = await request(app)
    .post(`/api/v1/patients/${patient.id}/discharge`)
    .set('Cookie', doctor.cookieHeader)
    .set('X-CSRF-Token', doctor.csrfToken)
    .send({});
  assert.equal(docDischarge.status, 200);
  assert.equal(docDischarge.body.data.patient.type, 'discharged');

  const bedAfterDischarge = await request(app)
    .get('/api/v1/beds/201')
    .set('Cookie', staff.cookieHeader);
  assert.equal(bedAfterDischarge.body.data.bed.status, 'Available');
});

test('concurrent approvals for the same bed return 409 conflict for the losing request without inconsistent state', async () => {
  const { app, sessions, hospitalRepo } = await setupDomainApp();
  const doctor = sessions.Doctor;
  const nurse = sessions.Nurse;

  await request(app)
    .post('/api/v1/beds')
    .set('Cookie', doctor.cookieHeader)
    .set('X-CSRF-Token', doctor.csrfToken)
    .send({ no: 301, category: 'ICU', status: 'Available' });

  const p1 = (
    await request(app)
      .post('/api/v1/patients')
      .set('Cookie', doctor.cookieHeader)
      .set('X-CSRF-Token', doctor.csrfToken)
      .send({ name: 'Patient A', age: 40, gender: 'Male', problem: 'Trauma / Injury', condition: 'Critical' })
  ).body.data.patient;

  const p2 = (
    await request(app)
      .post('/api/v1/patients')
      .set('Cookie', doctor.cookieHeader)
      .set('X-CSRF-Token', doctor.csrfToken)
      .send({ name: 'Patient B', age: 52, gender: 'Female', problem: 'Chest pain', condition: 'Critical' })
  ).body.data.patient;

  await hospitalRepo._seedRecommendation({
    id: 'R-10',
    patientRef: p1._id,
    patientId: p1.id,
    patientType: 'candidate',
    suggestedCategory: 'ICU',
    suggestedBed: 301,
    status: 'Pending',
  });
  await hospitalRepo._seedRecommendation({
    id: 'R-11',
    patientRef: p2._id,
    patientId: p2.id,
    patientType: 'candidate',
    suggestedCategory: 'ICU',
    suggestedBed: 301,
    status: 'Pending',
  });

  const [res1, res2] = await Promise.all([
    request(app)
      .post('/api/v1/recommendations/R-10/decide')
      .set('Cookie', doctor.cookieHeader)
      .set('X-CSRF-Token', doctor.csrfToken)
      .send({ action: 'approve', category: 'ICU', bed: 301 }),
    request(app)
      .post('/api/v1/recommendations/R-11/decide')
      .set('Cookie', nurse.cookieHeader)
      .set('X-CSRF-Token', nurse.csrfToken)
      .send({ action: 'approve', category: 'ICU', bed: 301 }),
  ]);

  const statuses = [res1.status, res2.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [200, 409]);

  const loser = res1.status === 409 ? res1 : res2;
  assert.equal(loser.body.error.code, 'BED_UNAVAILABLE');

  const loserRecId = res1.status === 409 ? 'R-10' : 'R-11';
  const recAfter = await hospitalRepo.findRecommendationById(loserRecId);
  assert.equal(recAfter.status, 'Pending');
});

test('dashboard counts, escalations, activity, and transfer history return accurate authorized records', async () => {
  const { app, sessions } = await setupDomainApp();
  const staff = sessions['Hospital Staff'];

  await request(app)
    .post('/api/v1/beds')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({ no: 1, category: 'ICU', status: 'Available' });
  await request(app)
    .post('/api/v1/beds')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({ no: 2, category: 'ICU', status: 'Reserved' });
  await request(app)
    .post('/api/v1/beds')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({ no: 3, category: 'Oxygen', status: 'Maintenance' });

  await request(app)
    .post('/api/v1/patients')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({ name: 'Candidate C', age: 29, gender: 'Female', problem: 'Fever / Infection', condition: 'Simple' });

  const escRes = await request(app)
    .post('/api/v1/escalations')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({ note: 'Duty doctor paged', contacted: 'Duty doctor' });
  assert.equal(escRes.status, 201);
  assert.equal(escRes.body.data.escalation.actor, 'Desk Sam (Hospital Staff)');

  const dashRes = await request(app)
    .get('/api/v1/dashboard')
    .set('Cookie', staff.cookieHeader);
  assert.equal(dashRes.status, 200);
  assert.equal(dashRes.body.data.stats.total, 3);
  assert.equal(dashRes.body.data.stats.available, 1);
  assert.equal(dashRes.body.data.stats.reserved, 1);
  assert.equal(dashRes.body.data.stats.maintenance, 1);
  assert.equal(dashRes.body.data.stats.candidates, 1);
  assert.equal(dashRes.body.data.stats.byCat.ICU.total, 2);
  assert.equal(dashRes.body.data.stats.byCat.ICU.Available, 1);
  assert.equal(dashRes.body.data.stats.byCat.ICU.Reserved, 1);

  const actRes = await request(app)
    .get('/api/v1/activity')
    .set('Cookie', staff.cookieHeader);
  assert.equal(actRes.status, 200);
  assert.ok(actRes.body.data.items.length >= 5);

  const escList = await request(app)
    .get('/api/v1/escalations')
    .set('Cookie', staff.cookieHeader);
  assert.equal(escList.status, 200);
  assert.equal(escList.body.data.items.length, 1);
});
