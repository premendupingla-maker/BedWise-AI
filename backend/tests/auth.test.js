import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { hashPassword, verifyPassword } from '../src/services/authService.js';
import {
  createInMemoryUserRepo,
  createTestConfig,
  extractCookies,
  toCookieHeader,
} from './helpers/testHelpers.js';

function setupAuthTestApp(configOverrides = {}) {
  const config = createTestConfig(configOverrides);
  const userRepo = createInMemoryUserRepo();
  const app = createApp({
    config,
    userRepo,
    getDatabaseHealth: () => ({ connected: true, state: 'connected' }),
  });
  return { app, config, userRepo };
}

test('password hashing produces salted bcrypt hash and verifies securely', async () => {
  const plain = 'ClinicalPass123!';
  const hash = await hashPassword(plain, 4);
  assert.notEqual(hash, plain);
  assert.ok(hash.startsWith('$2'));
  assert.equal(await verifyPassword(plain, hash), true);
  assert.equal(await verifyPassword('WrongPass123!', hash), false);
});

test('public signup allows Nurse/Doctor/Hospital Staff, defaults role safely, and blocks Administrator', async () => {
  const { app, config, userRepo } = setupAuthTestApp();

  const adminAttempt = await request(app).post('/api/v1/auth/signup').send({
    name: 'Admin Wannabe',
    username: 'wannabe',
    email: 'wannabe@example.com',
    password: 'Password123!',
    role: 'Administrator',
  });
  assert.equal(adminAttempt.status, 403);
  assert.equal(adminAttempt.body.success, false);
  assert.equal(adminAttempt.body.error.code, 'ROLE_NOT_ALLOWED');
  assert.equal(userRepo._all().length, 0);

  const nurseSignup = await request(app).post('/api/v1/auth/signup').send({
    name: 'Nurse Nadia',
    username: 'Nadia.RN',
    email: 'Nadia@Example.com',
    password: 'Password123!',
    role: 'Nurse',
  });
  assert.equal(nurseSignup.status, 201);
  assert.equal(nurseSignup.body.success, true);
  assert.equal(nurseSignup.body.data.user.role, 'Nurse');
  assert.equal(nurseSignup.body.data.user.email, 'nadia@example.com');
  assert.equal(nurseSignup.body.data.user.passwordHash, undefined);

  const cookies = extractCookies(nurseSignup.headers['set-cookie']);
  assert.ok(cookies[config.cookies.authName]);
  assert.ok(cookies[config.cookies.csrfName]);
  assert.match(
    nurseSignup.headers['set-cookie'].find((c) => c.startsWith(config.cookies.authName)),
    /HttpOnly/i
  );

  const defaultRoleSignup = await request(app).post('/api/v1/auth/signup').send({
    name: 'Staff Sam',
    username: 'staffsam',
    email: 'sam@example.com',
    password: 'Password123!',
  });
  assert.equal(defaultRoleSignup.status, 201);
  assert.equal(defaultRoleSignup.body.data.user.role, 'Hospital Staff');
});

test('signup rejects duplicate usernames and emails case-insensitively', async () => {
  const { app } = setupAuthTestApp();

  const first = await request(app).post('/api/v1/auth/signup').send({
    name: 'Dr. Ali',
    username: 'DrAli',
    email: 'ali@hospital.org',
    password: 'Password123!',
    role: 'Doctor',
  });
  assert.equal(first.status, 201);

  const dupUsername = await request(app).post('/api/v1/auth/signup').send({
    name: 'Another Ali',
    username: 'drali',
    email: 'ali2@hospital.org',
    password: 'Password123!',
    role: 'Nurse',
  });
  assert.equal(dupUsername.status, 409);
  assert.equal(dupUsername.body.error.code, 'DUPLICATE_USER');

  const dupEmail = await request(app).post('/api/v1/auth/signup').send({
    name: 'Another Email',
    username: 'ali_other',
    email: 'ALI@hospital.org',
    password: 'Password123!',
    role: 'Nurse',
  });
  assert.equal(dupEmail.status, 409);
  assert.equal(dupEmail.body.error.code, 'DUPLICATE_USER');
});

test('signin succeeds with username or email and returns generic 401 on failures', async () => {
  const { app } = setupAuthTestApp();

  await request(app).post('/api/v1/auth/signup').send({
    name: 'Dr. Sara',
    username: 'DrSara',
    email: 'sara@hospital.org',
    password: 'CorrectPassword1!',
    role: 'Doctor',
  });

  const byUsername = await request(app).post('/api/v1/auth/signin').send({
    identifier: 'drsara',
    password: 'CorrectPassword1!',
  });
  assert.equal(byUsername.status, 200);
  assert.equal(byUsername.body.data.user.username, 'DrSara');

  const byEmail = await request(app).post('/api/v1/auth/signin').send({
    identifier: 'SARA@hospital.org',
    password: 'CorrectPassword1!',
  });
  assert.equal(byEmail.status, 200);

  const wrongPassword = await request(app).post('/api/v1/auth/signin').send({
    identifier: 'sara@hospital.org',
    password: 'WrongPassword!',
  });
  const missingUser = await request(app).post('/api/v1/auth/signin').send({
    identifier: 'nobody@hospital.org',
    password: 'WrongPassword!',
  });

  assert.equal(wrongPassword.status, 401);
  assert.equal(missingUser.status, 401);
  assert.deepEqual(wrongPassword.body, missingUser.body);
  assert.equal(wrongPassword.body.error.message, 'Invalid credentials.');
});

test('auth, CSRF, and role authorization middleware enforce access controls', async () => {
  const { app, config, userRepo } = setupAuthTestApp();

  // Unauthenticated /me returns 401
  const unauthMe = await request(app).get('/api/v1/auth/me');
  assert.equal(unauthMe.status, 401);
  assert.equal(unauthMe.body.error.code, 'AUTH_REQUIRED');

  // Sign up as Nurse
  const nurseRes = await request(app).post('/api/v1/auth/signup').send({
    name: 'Nurse Nina',
    username: 'nina',
    email: 'nina@hospital.org',
    password: 'Password123!',
    role: 'Nurse',
  });
  const nurseCookies = extractCookies(nurseRes.headers['set-cookie']);

  // Authenticated /me succeeds
  const authMe = await request(app)
    .get('/api/v1/auth/me')
    .set('Cookie', toCookieHeader(nurseCookies));
  assert.equal(authMe.status, 200);
  assert.equal(authMe.body.data.user.role, 'Nurse');

  // Nurse blocked from admin-only route (403 FORBIDDEN)
  const nurseAdminAttempt = await request(app)
    .post('/api/v1/auth/admin/users')
    .set('Cookie', toCookieHeader(nurseCookies))
    .set('X-CSRF-Token', nurseCookies[config.cookies.csrfName])
    .send({
      name: 'New Admin',
      username: 'newadmin',
      email: 'newadmin@hospital.org',
      password: 'Password123!',
      role: 'Administrator',
    });
  assert.equal(nurseAdminAttempt.status, 403);
  assert.equal(nurseAdminAttempt.body.error.code, 'FORBIDDEN');

  // Seed an Administrator directly via repository (out-of-band admin provisioning)
  const adminPasswordHash = await hashPassword('AdminPassword123!', 4);
  await userRepo.createUser({
    name: 'System Admin',
    username: 'sysadmin',
    usernameNormalized: 'sysadmin',
    email: 'admin@hospital.org',
    passwordHash: adminPasswordHash,
    role: 'Administrator',
    isActive: true,
    tokenVersion: 0,
  });

  const adminLogin = await request(app).post('/api/v1/auth/signin').send({
    identifier: 'sysadmin',
    password: 'AdminPassword123!',
  });
  assert.equal(adminLogin.status, 200);
  const adminCookies = extractCookies(adminLogin.headers['set-cookie']);

  // State-changing admin route without CSRF token fails with 403 CSRF_INVALID
  const missingCsrf = await request(app)
    .post('/api/v1/auth/admin/users')
    .set('Cookie', toCookieHeader(adminCookies))
    .send({
      name: 'Second Admin',
      username: 'admin2',
      email: 'admin2@hospital.org',
      password: 'Password123!',
      role: 'Administrator',
    });
  assert.equal(missingCsrf.status, 403);
  assert.equal(missingCsrf.body.error.code, 'CSRF_INVALID');

  // State-changing admin route with valid CSRF token succeeds
  const validAdminCreate = await request(app)
    .post('/api/v1/auth/admin/users')
    .set('Cookie', toCookieHeader(adminCookies))
    .set('X-CSRF-Token', adminCookies[config.cookies.csrfName])
    .send({
      name: 'Second Admin',
      username: 'admin2',
      email: 'admin2@hospital.org',
      password: 'Password123!',
      role: 'Administrator',
    });
  assert.equal(validAdminCreate.status, 201);
  assert.equal(validAdminCreate.body.data.user.role, 'Administrator');

  // Signout requires CSRF when authenticated and clears cookies
  const signoutNoCsrf = await request(app)
    .post('/api/v1/auth/signout')
    .set('Cookie', toCookieHeader(adminCookies));
  assert.equal(signoutNoCsrf.status, 403);

  const signoutOk = await request(app)
    .post('/api/v1/auth/signout')
    .set('Cookie', toCookieHeader(adminCookies))
    .set('X-CSRF-Token', adminCookies[config.cookies.csrfName]);
  assert.equal(signoutOk.status, 200);
  assert.equal(signoutOk.body.data.signedOut, true);
});

test('password reset request avoids enumeration and never claims email was sent when unconfigured', async () => {
  const { app } = setupAuthTestApp();

  await request(app).post('/api/v1/auth/signup').send({
    name: 'Nurse Priya',
    username: 'priya',
    email: 'priya@hospital.org',
    password: 'Password123!',
    role: 'Nurse',
  });

  const knownRes = await request(app)
    .post('/api/v1/auth/password-reset-request')
    .send({ email: 'priya@hospital.org' });
  const unknownRes = await request(app)
    .post('/api/v1/auth/password-reset-request')
    .send({ email: 'unknown@hospital.org' });

  assert.equal(knownRes.status, 202);
  assert.equal(unknownRes.status, 202);
  assert.deepEqual(knownRes.body, unknownRes.body);
  assert.equal(knownRes.body.data.emailDeliveryConfigured, false);
  assert.match(knownRes.body.message, /Email delivery is not configured/i);
});

test('password reset confirm updates password, revokes prior sessions, and rejects token reuse', async () => {
  const capturedResets = [];
  const config = createTestConfig();
  const userRepo = createInMemoryUserRepo();
  const mailService = {
    isConfigured: () => true,
    async sendPasswordReset(payload) {
      capturedResets.push(payload);
      return { configured: true, delivered: true, provider: 'smtp' };
    },
  };
  const app = createApp({
    config,
    userRepo,
    mailService,
    getDatabaseHealth: () => ({ connected: true, state: 'connected' }),
  });

  const signupRes = await request(app).post('/api/v1/auth/signup').send({
    name: 'Nurse Tariq',
    username: 'tariq',
    email: 'tariq@hospital.org',
    password: 'OldPassword1!',
    role: 'Nurse',
  });
  const oldCookies = extractCookies(signupRes.headers['set-cookie']);

  const resetReq = await request(app)
    .post('/api/v1/auth/password-reset-request')
    .send({ email: 'tariq@hospital.org' });
  assert.equal(resetReq.status, 202);
  assert.equal(resetReq.body.data.emailDeliveryConfigured, true);
  assert.equal(capturedResets.length, 1);

  const rawToken = capturedResets[0].resetToken;
  const confirmRes = await request(app).post('/api/v1/auth/password-reset-confirm').send({
    token: rawToken,
    password: 'NewPassword2!',
  });
  assert.equal(confirmRes.status, 200);

  // Old session cookie should now be invalidated due to tokenVersion increment
  const staleSession = await request(app)
    .get('/api/v1/auth/me')
    .set('Cookie', toCookieHeader(oldCookies));
  assert.equal(staleSession.status, 401);

  // Token cannot be reused
  const reuseRes = await request(app).post('/api/v1/auth/password-reset-confirm').send({
    token: rawToken,
    password: 'AnotherPassword3!',
  });
  assert.equal(reuseRes.status, 400);

  // Sign in succeeds with new password
  const newLogin = await request(app).post('/api/v1/auth/signin').send({
    identifier: 'tariq',
    password: 'NewPassword2!',
  });
  assert.equal(newLogin.status, 200);
});

test('auth rate limiter blocks excessive requests with 429', async () => {
  const { app } = setupAuthTestApp({ AUTH_RATE_LIMIT_MAX: '2' });

  const r1 = await request(app)
    .post('/api/v1/auth/signin')
    .send({ identifier: 'user1', password: 'Password123!' });
  const r2 = await request(app)
    .post('/api/v1/auth/signin')
    .send({ identifier: 'user2', password: 'Password123!' });
  const r3 = await request(app)
    .post('/api/v1/auth/signin')
    .send({ identifier: 'user3', password: 'Password123!' });

  assert.equal(r1.status, 401);
  assert.equal(r2.status, 401);
  assert.equal(r3.status, 429);
  assert.equal(r3.body.error.code, 'RATE_LIMIT_EXCEEDED');
});
