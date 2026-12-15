import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiClientError, createApiClient, getApiBaseUrl } from '../src/services/api.js';
import { signIn, signOut, getCurrentUser } from '../src/services/auth.js';
import { store } from '../src/services/store.js';

test('getApiBaseUrl reads VITE_API_BASE_URL and normalizes trailing slashes', () => {
  assert.equal(
    getApiBaseUrl({ VITE_API_BASE_URL: 'https://api.bedwise.local/api/v1///' }),
    'https://api.bedwise.local/api/v1'
  );
  assert.equal(getApiBaseUrl({}), 'http://localhost:4000/api/v1');
});

test('createApiClient attaches credentials, CSRF header, parses API errors, and invokes onUnauthorized on 401', async () => {
  let unauthorizedCount = 0;
  const requests = [];

  const client = createApiClient({
    baseUrl: 'http://localhost:4000/api/v1',
    readCookieImpl: () => 'cookie-csrf-123',
    onUnauthorized: () => {
      unauthorizedCount += 1;
    },
    fetchImpl: async (url, init) => {
      requests.push({ url, init });
      if (url.endsWith('/patients')) {
        return new Response(
          JSON.stringify({
            success: false,
            error: {
              code: 'FORBIDDEN',
              message: 'You do not have permission to perform this action.',
            },
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.endsWith('/beds')) {
        return new Response(
          JSON.stringify({
            success: false,
            error: { code: 'AUTH_REQUIRED', message: 'Authentication is required.' },
          }),
          { status: 401, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: { ok: true },
          meta: { csrfToken: 'rotated-csrf-456' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    },
  });

  const okRes = await client.get('/health');
  assert.equal(okRes.data.ok, true);
  assert.equal(requests[0].init.credentials, 'include');
  assert.equal(client.getCsrfToken(), 'rotated-csrf-456');

  await assert.rejects(
    () => client.post('/patients', { name: 'Test' }),
    (err) => {
      assert.ok(err instanceof ApiClientError);
      assert.equal(err.status, 403);
      assert.equal(err.code, 'FORBIDDEN');
      return true;
    }
  );
  assert.equal(requests[1].init.headers['X-CSRF-Token'], 'rotated-csrf-456');

  await assert.rejects(() => client.get('/beds'), (err) => err.status === 401);
  assert.equal(unauthorizedCount, 1);
});

test('auth and store services synchronize with backend API responses without writing to localStorage', async () => {
  const originalFetch = globalThis.fetch;
  const localStorageCalls = [];
  globalThis.localStorage = {
    getItem: (k) => {
      localStorageCalls.push(['get', k]);
      return null;
    },
    setItem: (k) => {
      localStorageCalls.push(['set', k]);
    },
    removeItem: (k) => {
      localStorageCalls.push(['remove', k]);
    },
  };

  let patients = [];
  let beds = [];
  let holdBedsRefresh = false;
  let releaseBedsRefresh;

  globalThis.fetch = async (url, init = {}) => {
    const path = String(url).replace('http://localhost:4000/api/v1', '');
    if (path === '/auth/signin') {
      return new Response(
        JSON.stringify({
          success: true,
          data: { user: { id: 'u1', name: 'Dr. Maya', username: 'drmaya', role: 'Doctor' } },
          meta: { csrfToken: 'csrf-token-1' },
        }),
        { status: 200 }
      );
    }
    if (path === '/patients' && init.method === 'POST') {
      const body = JSON.parse(init.body);
      const created = { id: 'P-1', type: 'candidate', bed: null, ...body };
      patients = [created];
      return new Response(JSON.stringify({ success: true, data: { patient: created } }), {
        status: 201,
      });
    }
    if (path.startsWith('/patients')) {
      return new Response(JSON.stringify({ success: true, data: { items: patients } }), {
        status: 200,
      });
    }
    if (path.startsWith('/beds')) {
      if (holdBedsRefresh) {
        await new Promise((resolve) => {
          releaseBedsRefresh = resolve;
        });
      }
      return new Response(JSON.stringify({ success: true, data: { items: beds } }), {
        status: 200,
      });
    }
    if (path === '/dashboard') {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            stats: {
              total: beds.length,
              available: 0,
              occupied: 0,
              reserved: 0,
              maintenance: 0,
              retired: 0,
              candidates: patients.length,
              admitted: 0,
              discharged: 0,
              pending: 0,
              byCat: {},
            },
            recentActivity: [],
            ai: { status: 'unavailable' },
          },
        }),
        { status: 200 }
      );
    }
    if (path.startsWith('/recommendations') && path.endsWith('/retry') && init.method === 'POST') {
      return new Response(
        JSON.stringify({ success: true, data: { queuedCount: 1, queuedPatientIds: ['P-1'] } }),
        { status: 202 }
      );
    }
    if (path === '/recommendations/R-1' && (!init.method || init.method === 'GET')) {
      return new Response(
        JSON.stringify({
          success: true,
          data: { recommendation: { id: 'R-1', patientId: 'P-1', status: 'Pending' } },
        }),
        { status: 200 }
      );
    }
    if (path.startsWith('/recommendations')) {
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), {
        status: 200,
      });
    }
    if (path.startsWith('/transfers') || path.startsWith('/escalations')) {
      return new Response(JSON.stringify({ success: true, data: { items: [] } }), {
        status: 200,
      });
    }
    if (path === '/auth/signout') {
      return new Response(JSON.stringify({ success: true, data: { signedOut: true } }), {
        status: 200,
      });
    }
    return new Response(JSON.stringify({ success: false, error: { message: 'Not found' } }), {
      status: 404,
    });
  };

  try {
    const user = await signIn('drmaya', 'Password123!');
    assert.equal(user.role, 'Doctor');
    assert.equal(getCurrentUser().username, 'drmaya');

    holdBedsRefresh = true;
    const created = await store.registerPatient({
      name: 'Rahim Ahmed',
      age: 45,
      gender: 'Male',
      problem: 'Chest pain',
      condition: 'Medium',
    });
    assert.equal(created.id, 'P-1');
    assert.equal(store.state.patients.length, 1);
    assert.equal(store.stats().candidates, 0);

    releaseBedsRefresh();
    holdBedsRefresh = false;
    await store.refresh();
    assert.equal(store.stats().candidates, 1);

    const recDetail = await store.loadRecommendation('R-1');
    assert.equal(recDetail.id, 'R-1');
    const retryRes = await store.retryAiReview();
    assert.equal(retryRes.queuedCount, 1);

    await signOut();
    store.clear();
    assert.equal(getCurrentUser(), null);
    assert.equal(store.state.patients.length, 0);
    assert.equal(localStorageCalls.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
    delete globalThis.localStorage;
  }
});
