import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/services/authService.js';
import { createGeminiProvider } from '../src/services/geminiClient.js';
import {
  buildDeidentifiedPromptPayload,
  evaluateAndSelectBed,
  GEMINI_RESPONSE_JSON_SCHEMA,
  parseAndValidateGeminiOutput,
} from '../src/services/recommendationMatcher.js';
import { createRecommendationService } from '../src/services/recommendationService.js';
import {
  createInMemoryHospitalRepo,
  createInMemoryUserRepo,
  createTestConfig,
  extractCookies,
  toCookieHeader,
} from './helpers/testHelpers.js';

async function setupGeminiTestApp({
  geminiConfigOverrides = {},
  mockCreateInteraction = null,
  scheduleBackground = (fn) => setImmediate(fn),
} = {}) {
  const config = createTestConfig({
    AUTH_RATE_LIMIT_MAX: '200',
    GEMINI_API_KEY: 'mock-server-only-gemini-key-for-tests',
    GEMINI_MODEL: 'gemini-3.8-flash',
    GEMINI_TIMEOUT_MS: '1000',
    GEMINI_MAX_RETRIES: '2',
    GEMINI_RATE_LIMIT_MAX: '50',
    ...geminiConfigOverrides,
  });

  const userRepo = createInMemoryUserRepo();
  const hospitalRepo = createInMemoryHospitalRepo();

  const geminiProvider = mockCreateInteraction
    ? createGeminiProvider({
        geminiConfig: config.gemini,
        sdkClient: {
          interactions: {
            create: mockCreateInteraction,
          },
        },
        sleep: async () => {},
      })
    : createGeminiProvider({ geminiConfig: config.gemini });

  const app = createApp({
    config,
    userRepo,
    hospitalRepo,
    geminiProvider,
    scheduleBackground,
    withTransaction: async (work) => work(null),
    getDatabaseHealth: () => ({ connected: true, state: 'connected' }),
  });

  const passwordHash = await hashPassword('Password123!', 4);
  const seedUsers = [
    { name: 'Dr. Maya', username: 'drmaya', email: 'maya@hospital.org', role: 'Doctor' },
    { name: 'Nurse Leo', username: 'nleo', email: 'leo@hospital.org', role: 'Nurse' },
    { name: 'Desk Sam', username: 'ssam', email: 'sam@hospital.org', role: 'Hospital Staff' },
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

  return { app, config, hospitalRepo, geminiProvider, sessions };
}

test('de-identified prompt excludes direct patient/staff identifiers and strict parser rejects invalid/extra fields', () => {
  const payload = buildDeidentifiedPromptPayload(
    {
      id: 'P-42',
      type: 'candidate',
      name: 'Confidential Patient Name',
      age: 58,
      gender: 'Female',
      problem: 'Chest pain',
      condition: 'Critical',
      bloodGroup: 'A+',
      notes: 'Patient spouse John called',
      vitals: { hr: 112, bp: '150/95', spo2: 93, temp: null, weight: null },
      careReq: ['Cardiac monitoring'],
      bed: null,
    },
    [
      { no: 1, category: 'Cardiac', status: 'Available' },
      { no: 2, category: 'Cardiac', status: 'Reserved' },
      { no: 3, category: 'ICU', status: 'Occupied', patientId: 'P-99' },
    ],
    { trend: 'deteriorated', note: 'Private staff note mentioning Dr. X' }
  );

  const serialized = JSON.stringify(payload);
  assert.equal(serialized.includes('Confidential Patient Name'), false);
  assert.equal(serialized.includes('P-42'), false);
  assert.equal(serialized.includes('John'), false);
  assert.equal(serialized.includes('Dr. X'), false);
  assert.equal(payload.bedInventoryByCategory.find((c) => c.category === 'Cardiac').availableCount, 1);

  assert.throws(
    () => parseAndValidateGeminiOutput('{bad json'),
    (err) => err.code === 'AI_MALFORMED_OUTPUT'
  );
  assert.throws(
    () =>
      parseAndValidateGeminiOutput(
        JSON.stringify({
          insufficient: false,
          suggestedCategory: 'VIP',
          rationale: 'Invalid category',
          missingInformation: [],
        })
      ),
    (err) => err.code === 'AI_INVALID_OUTPUT'
  );
  assert.throws(
    () =>
      parseAndValidateGeminiOutput(
        JSON.stringify({
          insufficient: false,
          suggestedCategory: 'Cardiac',
          rationale: 'Extra field should fail strict validation',
          missingInformation: [],
          suggestedBed: 999,
        })
      ),
    (err) => err.code === 'AI_INVALID_OUTPUT'
  );

  const sanitized = parseAndValidateGeminiOutput(
    JSON.stringify({
      insufficient: false,
      suggestedCategory: 'Cardiac',
      rationale: '<script>alert(1)</script> Requires continuous ECG monitoring.',
      missingInformation: ['<b>Troponin</b>'],
    })
  );
  assert.equal(sanitized.rationale.includes('<'), false);
  assert.equal(sanitized.missingInformation[0], 'bTroponin/b');
});

test('deterministic bed matcher picks only Available beds matching care capabilities and flags mismatches/insufficient info', () => {
  const beds = [
    { _id: 'b1', no: 10, category: 'ICU', status: 'Reserved' },
    { _id: 'b2', no: 11, category: 'ICU', status: 'Maintenance' },
    { _id: 'b3', no: 12, category: 'ICU', status: 'Occupied', patientId: 'P-9' },
    { _id: 'b4', no: 13, category: 'ICU', status: 'Retired' },
    { _id: 'b5', no: 14, category: 'ICU', status: 'Available' },
    { _id: 'b6', no: 20, category: 'General', status: 'Available' },
  ];

  // Valid match picks Available Bed 14, skipping Reserved/Maintenance/Occupied/Retired
  const validMatch = evaluateAndSelectBed({
    validatedOutput: {
      insufficient: false,
      suggestedCategory: 'ICU',
      rationale: 'Requires ventilator support.',
      missingInformation: [],
    },
    patient: {
      _id: 'p1',
      id: 'P-1',
      type: 'candidate',
      bed: null,
      careReq: ['Ventilator support'],
    },
    beds,
  });
  assert.equal(validMatch.insufficient, false);
  assert.equal(validMatch.suggestedCategory, 'ICU');
  assert.equal(validMatch.suggestedBed, 14);
  assert.equal(validMatch.matches.ICU, 100);
  assert.equal(validMatch.matches.General, 0);

  // Unsafe suggestion (General for Ventilator support) is overridden for clinical review
  const mismatch = evaluateAndSelectBed({
    validatedOutput: {
      insufficient: false,
      suggestedCategory: 'General',
      rationale: 'General ward suggested.',
      missingInformation: [],
    },
    patient: {
      _id: 'p1',
      id: 'P-1',
      type: 'candidate',
      bed: null,
      careReq: ['Ventilator support'],
    },
    beds,
  });
  assert.equal(mismatch.insufficient, true);
  assert.equal(mismatch.suggestedCategory, null);
  assert.equal(mismatch.suggestedBed, null);

  // Insufficient info stores no suggested bed
  const insufficient = evaluateAndSelectBed({
    validatedOutput: {
      insufficient: true,
      suggestedCategory: null,
      rationale: 'Care requirements missing.',
      missingInformation: ['Care requirements'],
    },
    patient: { _id: 'p2', id: 'P-2', type: 'candidate', bed: null, careReq: [] },
    beds,
  });
  assert.equal(insufficient.insufficient, true);
  assert.equal(insufficient.suggestedBed, null);
  assert.deepEqual(insufficient.missing, ['Care requirements']);
});

test('geminiProvider retries transient server errors with bounded attempts and stops on malformed output', async () => {
  let calls = 0;
  let requestParams;
  const config = createTestConfig({
    GEMINI_API_KEY: 'mock-key-value',
    GEMINI_TIMEOUT_MS: '1000',
    GEMINI_MAX_RETRIES: '2',
  });

  const provider = createGeminiProvider({
    geminiConfig: config.gemini,
    sleep: async () => {},
    sdkClient: {
      interactions: {
        create: async (params) => {
          calls += 1;
          requestParams = params;
          if (calls < 3) {
            const err = new Error('Temporarily unavailable');
            err.status = 503;
            throw err;
          }
          return {
            output_text: JSON.stringify({
              insufficient: false,
              suggestedCategory: 'Oxygen',
              rationale: 'Oxygen therapy indicated.',
              missingInformation: [],
            }),
          };
        },
      },
    },
  });

  const result = await provider.suggestBedCategory({ test: true });
  assert.equal(calls, 3);
  assert.equal(result.suggestedCategory, 'Oxygen');
  assert.deepEqual(requestParams.response_format, {
    type: 'text',
    mime_type: 'application/json',
    schema: GEMINI_RESPONSE_JSON_SCHEMA,
  });

  let rateLimitCalls = 0;
  const rateLimitedProvider = createGeminiProvider({
    geminiConfig: config.gemini,
    sleep: async () => {},
    sdkClient: {
      interactions: {
        create: async () => {
          rateLimitCalls += 1;
          const err = new Error('Quota exhausted');
          err.status = 429;
          throw err;
        },
      },
    },
  });

  await assert.rejects(
    () => rateLimitedProvider.suggestBedCategory({ test: true }),
    (error) => error.code === 'AI_RATE_LIMITED'
  );
  assert.equal(rateLimitCalls, 1);

  // Timeout aborts and exhausts bounded retries
  let timeoutCalls = 0;
  const timeoutProvider = createGeminiProvider({
    geminiConfig: { ...config.gemini, timeoutMs: 30, maxRetries: 1 },
    sleep: async () => {},
    sdkClient: {
      interactions: {
        create: (_params, options) =>
          new Promise((_resolve, reject) => {
            timeoutCalls += 1;
            options.signal.addEventListener('abort', () => {
              const err = new Error('Aborted');
              err.name = 'AbortError';
              reject(err);
            });
          }),
      },
    },
  });

  await assert.rejects(
    () => timeoutProvider.suggestBedCategory({ test: true }),
    (err) => err.code === 'AI_TIMEOUT'
  );
  assert.equal(timeoutCalls, 2);
});

test('registration returns promptly while background Gemini failure does not undo registration and manual escalation still works', async () => {
  const scheduled = [];
  let rejectPending;
  const { app, sessions, hospitalRepo } = await setupGeminiTestApp({
    geminiConfigOverrides: { GEMINI_MAX_RETRIES: '0' },
    scheduleBackground: (fn) => {
      scheduled.push(fn);
    },
    mockCreateInteraction: () =>
      new Promise((_resolve, reject) => {
        rejectPending = reject;
      }),
  });

  const staff = sessions['Hospital Staff'];
  const regRes = await request(app)
    .post('/api/v1/patients')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({
      name: 'Prompt Patient',
      age: 44,
      gender: 'Male',
      problem: 'Breathing difficulty',
      condition: 'Critical',
      careReq: ['Oxygen therapy'],
    });

  // Registration returned immediately before background job executed
  assert.equal(regRes.status, 201);
  assert.equal(regRes.body.data.patient.id, 'P-1');
  assert.equal(scheduled.length, 1);

  // Trigger background job and fail it asynchronously
  const jobPromise = scheduled[0]();
  await new Promise((r) => setTimeout(r, 10));
  rejectPending(new Error('Upstream Gemini unavailable'));
  await jobPromise;
  await new Promise((r) => setTimeout(r, 10));

  const patientAfterFail = await hospitalRepo.findPatientById('P-1');
  assert.equal(patientAfterFail.name, 'Prompt Patient');
  assert.equal(patientAfterFail.aiReviewStatus, 'failed');

  // Manual escalation still works when AI has failed
  const escRes = await request(app)
    .post('/api/v1/escalations')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({ note: 'Duty doctor contacted manually', contacted: 'Duty doctor' });
  assert.equal(escRes.status, 201);

  // Health endpoint never leaks GEMINI_API_KEY
  const healthRes = await request(app).get('/api/v1/health');
  assert.equal(healthRes.status, 200);
  assert.equal(healthRes.body.data.ai.configured, true);
  assert.equal(JSON.stringify(healthRes.body).includes('mock-server-only-gemini-key'), false);
});

test('new candidate appears in recommendations with a capability match when Gemini quota is exhausted', async () => {
  const scheduled = [];
  const { app, sessions } = await setupGeminiTestApp({
    geminiConfigOverrides: { GEMINI_MAX_RETRIES: '0' },
    scheduleBackground: (fn) => scheduled.push(fn),
    mockCreateInteraction: async () => {
      const error = new Error('Quota exhausted');
      error.status = 429;
      throw error;
    },
  });
  const staff = sessions['Hospital Staff'];
  const doctor = sessions.Doctor;

  await request(app)
    .post('/api/v1/beds')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({ no: 70, category: 'General', status: 'Available' });
  await request(app)
    .post('/api/v1/beds')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({ no: 1, category: 'ICU', status: 'Available' });
  const registration = await request(app)
    .post('/api/v1/patients')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({
      name: 'New Candidate',
      age: 34,
      gender: 'Female',
      problem: 'Fever',
      condition: 'Simple',
      careReq: ['General nursing'],
    });

  assert.equal(registration.status, 201);
  assert.equal(scheduled.length, 1);
  await scheduled[0]();

  const recommendations = await request(app)
    .get('/api/v1/recommendations')
    .set('Cookie', doctor.cookieHeader);
  const recommendation = recommendations.body.data.items[0];
  assert.equal(recommendations.status, 200);
  assert.equal(recommendation.patientName, 'New Candidate');
  assert.equal(recommendation.source, 'system');
  assert.equal(recommendation.suggestedCategory, 'General');
  assert.equal(recommendation.suggestedBed, 70);
  assert.equal(recommendation.matches.General, 100);
  assert.equal(recommendation.status, 'Pending');
});

test('non-critical candidate without care requirements gets a General baseline, but critical candidate does not', async () => {
  const scheduled = [];
  const { app, sessions } = await setupGeminiTestApp({
    geminiConfigOverrides: { GEMINI_MAX_RETRIES: '0' },
    scheduleBackground: (fn) => scheduled.push(fn),
    mockCreateInteraction: async () => {
      const error = new Error('Quota exhausted');
      error.status = 429;
      throw error;
    },
  });
  const staff = sessions['Hospital Staff'];
  const doctor = sessions.Doctor;

  await request(app)
    .post('/api/v1/beds')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({ no: 70, category: 'General', status: 'Available' });

  for (const [name, condition, careReq] of [
    ['Simple Candidate', 'Simple', []],
    ['Critical Candidate', 'Critical', []],
    ['Oxygen Candidate', 'Medium', ['Oxygen therapy']],
  ]) {
    await request(app)
      .post('/api/v1/patients')
      .set('Cookie', staff.cookieHeader)
      .set('X-CSRF-Token', staff.csrfToken)
      .send({ name, age: 40, gender: 'Female', problem: 'Fever', condition, careReq });
    await scheduled[scheduled.length - 1]();
  }

  const recommendations = await request(app)
    .get('/api/v1/recommendations')
    .set('Cookie', doctor.cookieHeader);
  const baseline = recommendations.body.data.items.find((item) => item.patientName === 'Simple Candidate');
  const critical = recommendations.body.data.items.find((item) => item.patientName === 'Critical Candidate');
  const oxygen = recommendations.body.data.items.find((item) => item.patientName === 'Oxygen Candidate');

  assert.equal(baseline.suggestedCategory, 'General');
  assert.equal(baseline.suggestedBed, 70);
  assert.equal(baseline.status, 'Pending');
  assert.ok(baseline.missing.includes('Recorded care requirements'));
  assert.equal(critical.insufficient, true);
  assert.equal(critical.suggestedBed, null);
  assert.equal(oxygen.suggestedCategory, 'Oxygen');
  assert.equal(oxygen.suggestedBed, null);
  assert.equal(oxygen.insufficient, false);
  assert.ok(oxygen.missing.includes('Available bed in the matching category'));
});

test('idempotency prevents duplicate concurrent reviews and retry endpoint respects rate limits and pending state', async () => {
  const config = createTestConfig({
    GEMINI_API_KEY: 'mock-key',
    GEMINI_MAX_RETRIES: '0',
    GEMINI_RATE_LIMIT_MAX: '2',
  });
  const hospitalRepo = createInMemoryHospitalRepo();

  let geminiCalls = 0;
  const geminiProvider = createGeminiProvider({
    geminiConfig: config.gemini,
    sleep: async () => {},
    sdkClient: {
      interactions: {
        create: async () => {
          geminiCalls += 1;
          await new Promise((r) => setTimeout(r, 20));
          return {
            output_text: JSON.stringify({
              insufficient: false,
              suggestedCategory: 'General',
              rationale: 'General nursing care suitable.',
              missingInformation: [],
            }),
          };
        },
      },
    },
  });

  const patient = await hospitalRepo.createPatient({
    id: 'P-1',
    type: 'candidate',
    name: 'Idempotent Patient',
    age: 35,
    gender: 'Female',
    problem: 'Fever / Infection',
    condition: 'Simple',
    careReq: ['General nursing'],
  });
  await hospitalRepo.createBed({ no: 10, category: 'General', status: 'Available' });

  const recService = createRecommendationService({ repo: hospitalRepo, geminiProvider });

  // Concurrent calls for same (patientId, reviewVersion) must coalesce to 1 Gemini call & 1 recommendation
  const [r1, r2] = await Promise.all([
    recService.runReviewForTest(patient.id, 1),
    recService.runReviewForTest(patient.id, 1),
  ]);
  assert.equal(geminiCalls, 1);
  assert.equal(r1.id, r2.id);

  // Retrying via HTTP while Pending recommendation exists returns 200 idempotently, and rate limit triggers on 3rd call
  const { app, sessions } = await setupGeminiTestApp({
    geminiConfigOverrides: { GEMINI_RATE_LIMIT_MAX: '2' },
    mockCreateInteraction: async () => ({
      output_text: JSON.stringify({
        insufficient: false,
        suggestedCategory: 'General',
        rationale: 'General ward suitable.',
        missingInformation: [],
      }),
    }),
  });
  const staff = sessions['Hospital Staff'];
  const retry1 = await request(app)
    .post('/api/v1/recommendations/retry')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({});
  assert.equal(retry1.status, 202);

  const retry2 = await request(app)
    .post('/api/v1/recommendations/retry')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({});
  assert.equal(retry2.status, 202);

  const retry3 = await request(app)
    .post('/api/v1/recommendations/retry')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({});
  assert.equal(retry3.status, 429);
  assert.equal(retry3.body.error.code, 'AI_RATE_LIMIT_EXCEEDED');
});

test('end-to-end recommendation fetch, human transfer approval/rejection, double-decision conflict, and source bed release', async () => {
  const tasks = [];
  const { app, sessions } = await setupGeminiTestApp({
    scheduleBackground: (fn) => tasks.push(fn),
    mockCreateInteraction: async () => ({
      output_text: JSON.stringify({
        insufficient: false,
        suggestedCategory: 'Oxygen',
        rationale: 'Requires oxygen therapy support.',
        missingInformation: [],
      }),
    }),
  });

  const doctor = sessions.Doctor;
  const nurse = sessions.Nurse;
  const staff = sessions['Hospital Staff'];

  // Add beds: Bed 50 (Oxygen, Available), Bed 51 (Oxygen, Available)
  await request(app)
    .post('/api/v1/beds')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({ no: 50, category: 'Oxygen', status: 'Available' });
  await request(app)
    .post('/api/v1/beds')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({ no: 51, category: 'Oxygen', status: 'Available' });

  // Register patient -> triggers background AI review
  await request(app)
    .post('/api/v1/patients')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({
      name: 'Patient Oxygen',
      age: 61,
      gender: 'Male',
      problem: 'Breathing difficulty',
      condition: 'Medium',
      careReq: ['Oxygen therapy'],
    });

  assert.equal(tasks.length, 1);
  await tasks[0]();

  const listRes = await request(app)
    .get('/api/v1/recommendations')
    .set('Cookie', doctor.cookieHeader);
  assert.equal(listRes.status, 200);
  assert.equal(listRes.body.data.items.length, 1);
  const rec = listRes.body.data.items[0];
  assert.equal(rec.suggestedCategory, 'Oxygen');
  assert.equal(rec.suggestedBed, 50);

  const singleRes = await request(app)
    .get(`/api/v1/recommendations/${rec.id}`)
    .set('Cookie', doctor.cookieHeader);
  assert.equal(singleRes.status, 200);
  assert.equal(singleRes.body.data.recommendation.patientId, 'P-1');

  // Hospital Staff cannot approve
  const staffApprove = await request(app)
    .post(`/api/v1/recommendations/${rec.id}/decide`)
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({ action: 'approve', category: 'Oxygen', bed: 51 });
  assert.equal(staffApprove.status, 403);

  // Doctor overrides AI bed 50 and approves Bed 51
  const docApprove = await request(app)
    .post(`/api/v1/recommendations/${rec.id}/decide`)
    .set('Cookie', doctor.cookieHeader)
    .set('X-CSRF-Token', doctor.csrfToken)
    .send({ action: 'approve', category: 'Oxygen', bed: 51 });
  assert.equal(docApprove.status, 200);
  assert.equal(docApprove.body.data.patient.bed, 51);
  assert.equal(docApprove.body.data.patient.type, 'admitted');
  assert.equal(docApprove.body.data.transfer.outcome, 'Approved');
  assert.equal(docApprove.body.data.transfer.approver, 'Dr. Maya (Doctor)');

  assert.equal(tasks.length, 2);
  await tasks[1]();
  const admittedReview = (await request(app)
    .get('/api/v1/recommendations?status=Pending')
    .set('Cookie', doctor.cookieHeader)).body.data.items.find((item) => item.patientId === 'P-1');
  assert.ok(admittedReview, 'admission should trigger a new review for the admitted patient');

  const observationWhilePending = await request(app)
    .post('/api/v1/patients/P-1/observations')
    .set('Cookie', nurse.cookieHeader)
    .set('X-CSRF-Token', nurse.csrfToken)
    .send({ note: 'Monitoring update while decision is pending.', trend: 'stable' });
  assert.equal(observationWhilePending.status, 201);
  assert.equal(tasks.length, 2, 'a pending recommendation must not be duplicated');

  const rejectAdmittedReview = await request(app)
    .post(`/api/v1/recommendations/${admittedReview.id}/decide`)
    .set('Cookie', doctor.cookieHeader)
    .set('X-CSRF-Token', doctor.csrfToken)
    .send({ action: 'reject' });
  assert.equal(rejectAdmittedReview.status, 200);

  const observationRes = await request(app)
    .post('/api/v1/patients/P-1/observations')
    .set('Cookie', nurse.cookieHeader)
    .set('X-CSRF-Token', nurse.csrfToken)
    .send({ note: 'Daily monitoring updated.', trend: 'stable', vitals: { spo2: 96 } });
  assert.equal(observationRes.status, 201);
  assert.equal(tasks.length, 3);
  await tasks[2]();
  const monitoringReview = (await request(app)
    .get('/api/v1/recommendations?status=Pending')
    .set('Cookie', doctor.cookieHeader)).body.data.items.find((item) => item.patientId === 'P-1');
  assert.ok(monitoringReview, 'a saved observation should trigger a fresh review');
  assert.equal(monitoringReview.reviewVersion, admittedReview.reviewVersion + 1);

  // Double-decision conflict
  const secondApprove = await request(app)
    .post(`/api/v1/recommendations/${rec.id}/decide`)
    .set('Cookie', nurse.cookieHeader)
    .set('X-CSRF-Token', nurse.csrfToken)
    .send({ action: 'reject' });
  assert.equal(secondApprove.status, 409);
  assert.equal(secondApprove.body.error.code, 'RECOMMENDATION_ALREADY_DECIDED');

  // Rejection leaves bed and patient unchanged
  await request(app)
    .post('/api/v1/patients')
    .set('Cookie', staff.cookieHeader)
    .set('X-CSRF-Token', staff.csrfToken)
    .send({
      name: 'Patient Two',
      age: 40,
      gender: 'Female',
      problem: 'Chest pain',
      condition: 'Medium',
      careReq: ['Oxygen therapy'],
    });
  await tasks[3]();
  const rec2 = (await request(app).get('/api/v1/recommendations?status=Pending').set('Cookie', nurse.cookieHeader))
    .body.data.items.find((item) => item.patientId === 'P-2');
  const rejectRes = await request(app)
    .post(`/api/v1/recommendations/${rec2.id}/decide`)
    .set('Cookie', nurse.cookieHeader)
    .set('X-CSRF-Token', nurse.csrfToken)
    .send({ action: 'reject' });
  assert.equal(rejectRes.status, 200);
  assert.equal(rejectRes.body.data.transfer.outcome, 'Rejected');

  const bed50 = (await request(app).get('/api/v1/beds/50').set('Cookie', nurse.cookieHeader)).body.data.bed;
  assert.equal(bed50.status, 'Available');
});
