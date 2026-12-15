import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { ConfigurationError, loadConfig } from '../src/config/env.js';
import { connectDatabase } from '../src/db/connection.js';
import { createApp } from '../src/app.js';
import { createInMemoryUserRepo, createTestConfig } from './helpers/testHelpers.js';

test('loadConfig rejects missing MONGODB_URI and weak JWT_SECRET', () => {
  assert.throws(
    () =>
      loadConfig({
        NODE_ENV: 'development',
        JWT_SECRET: 'short',
      }),
    (err) => {
      assert.ok(err instanceof ConfigurationError);
      assert.match(err.message, /MONGODB_URI/);
      assert.match(err.message, /JWT_SECRET/);
      return true;
    }
  );
});

test('loadConfig requires CORS_ORIGIN in production and marks cookies secure', () => {
  assert.throws(
    () =>
      loadConfig({
        NODE_ENV: 'production',
        MONGODB_URI: 'mongodb://127.0.0.1:27017/bedwise_ai',
        JWT_SECRET: 'production-jwt-secret-key-at-least-32-chars',
      }),
    (err) => err instanceof ConfigurationError && /CORS_ORIGIN/.test(err.message)
  );

  const prodConfig = loadConfig({
    NODE_ENV: 'production',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/bedwise_ai',
    JWT_SECRET: 'production-jwt-secret-key-at-least-32-chars',
    CORS_ORIGIN: 'https://bedwise.example.com',
  });

  assert.equal(prodConfig.isProduction, true);
  assert.equal(prodConfig.cookies.secure, true);
  assert.deepEqual(prodConfig.corsOrigins, ['https://bedwise.example.com']);
});

test('connectDatabase fails clearly when MONGODB_URI is missing or unreachable', async () => {
  await assert.rejects(() => connectDatabase(''), /MONGODB_URI is missing/);

  await assert.rejects(
    () =>
      connectDatabase('mongodb://127.0.0.1:27999/unreachable_test_db', {
        serverSelectionTimeoutMS: 200,
        connectTimeoutMS: 200,
      }),
    Error
  );
});

test('GET /api/v1/health reports 200 when database is ready and 503 when disconnected without leaking secrets', async () => {
  const config = createTestConfig();
  const userRepo = createInMemoryUserRepo();

  const readyApp = createApp({
    config,
    userRepo,
    getDatabaseHealth: () => ({ connected: true, state: 'connected' }),
  });

  const readyRes = await request(readyApp).get('/api/v1/health');
  assert.equal(readyRes.status, 200);
  assert.equal(readyRes.body.success, true);
  assert.equal(readyRes.body.data.status, 'ok');
  assert.equal(readyRes.body.data.database.connected, true);
  assert.equal(JSON.stringify(readyRes.body).includes('mongodb://'), false);
  assert.equal(readyRes.headers['x-powered-by'], undefined);
  assert.equal(readyRes.headers['x-content-type-options'], 'nosniff');

  const degradedApp = createApp({
    config,
    userRepo,
    getDatabaseHealth: () => ({ connected: false, state: 'disconnected' }),
  });

  const degradedRes = await request(degradedApp).get('/api/v1/health');
  assert.equal(degradedRes.status, 503);
  assert.equal(degradedRes.body.data.status, 'degraded');
  assert.equal(degradedRes.body.data.database.connected, false);
});

test('app handles CORS, 404 routes, and malformed JSON cleanly without stack traces', async () => {
  const config = createTestConfig();
  const app = createApp({
    config,
    userRepo: createInMemoryUserRepo(),
    getDatabaseHealth: () => ({ connected: true, state: 'connected' }),
  });

  const allowedCors = await request(app)
    .get('/api/v1/health')
    .set('Origin', 'http://localhost:5173');
  assert.equal(allowedCors.status, 200);
  assert.equal(allowedCors.headers['access-control-allow-origin'], 'http://localhost:5173');
  assert.equal(allowedCors.headers['access-control-allow-credentials'], 'true');

  const blockedCors = await request(app)
    .get('/api/v1/health')
    .set('Origin', 'https://evil.example.com');
  assert.equal(blockedCors.status, 403);
  assert.equal(blockedCors.body.success, false);
  assert.equal(blockedCors.body.error.code, 'CORS_FORBIDDEN');

  const notFound = await request(app).get('/api/v1/does-not-exist');
  assert.equal(notFound.status, 404);
  assert.equal(notFound.body.success, false);
  assert.equal(notFound.body.error.code, 'NOT_FOUND');

  const badJson = await request(app)
    .post('/api/v1/auth/signin')
    .set('Content-Type', 'application/json')
    .send('{"identifier":');
  assert.equal(badJson.status, 400);
  assert.equal(badJson.body.success, false);
  assert.equal(badJson.body.error.code, 'INVALID_JSON');
  assert.equal(badJson.body.error.stack, undefined);
});

test('request logger never logs passwords, tokens, API keys, or query secrets', async () => {
  const config = createTestConfig();
  const app = createApp({
    config,
    userRepo: createInMemoryUserRepo(),
    getDatabaseHealth: () => ({ connected: true, state: 'connected' }),
    loggerOptions: { silent: false },
  });

  const loggedLines = [];
  const originalInfo = console.info;
  console.info = (msg) => loggedLines.push(String(msg));
  try {
    await request(app)
      .post('/api/v1/auth/signin?apiKey=secret-api-key')
      .set('Authorization', 'Bearer secret-bearer-token')
      .set('Cookie', 'bedwise_access_token=secret-cookie-jwt')
      .send({ identifier: 'staff1', password: 'SuperSecretPassword123!' });
  } finally {
    console.info = originalInfo;
  }

  assert.ok(loggedLines.length >= 1);
  const combined = loggedLines.join('\n');
  assert.equal(combined.includes('SuperSecretPassword123!'), false);
  assert.equal(combined.includes('secret-bearer-token'), false);
  assert.equal(combined.includes('secret-cookie-jwt'), false);
  assert.equal(combined.includes('secret-api-key'), false);
});
