import { api, registerUnauthorizedHandler } from './api.js';

let currentUser = null;
const authSubs = new Set();

function notifyAuth() {
  authSubs.forEach((fn) => fn(currentUser));
}

registerUnauthorizedHandler(() => {
  if (currentUser !== null) {
    currentUser = null;
    api.setCsrfToken('');
    notifyAuth();
  }
});

export function onAuthChange(fn) {
  authSubs.add(fn);
  return () => authSubs.delete(fn);
}

export function getCurrentUser() {
  return currentUser;
}

export async function hydrateSession() {
  try {
    const res = await api.get('/auth/me', { skipUnauthorizedHook: true });
    currentUser = res?.data?.user || null;
    notifyAuth();
    return { user: currentUser, error: null };
  } catch (err) {
    currentUser = null;
    if (err?.status !== 401) {
      return { user: null, error: err?.message || 'Unable to verify session.' };
    }
    return { user: null, error: null };
  }
}

export async function signIn(identifier, password) {
  const res = await api.post(
    '/auth/signin',
    { identifier, password },
    { skipUnauthorizedHook: true }
  );
  currentUser = res.data.user;
  notifyAuth();
  return currentUser;
}

export async function signUp({ name, username, email, password, role }) {
  const res = await api.post(
    '/auth/signup',
    { name, username, email, password, role },
    { skipUnauthorizedHook: true }
  );
  currentUser = res.data.user;
  notifyAuth();
  return currentUser;
}

export async function requestPasswordReset(email) {
  const res = await api.post(
    '/auth/password-reset-request',
    { email },
    { skipUnauthorizedHook: true }
  );
  return {
    accepted: Boolean(res?.data?.accepted),
    emailDeliveryConfigured: Boolean(res?.data?.emailDeliveryConfigured),
    message: res?.message || 'Password reset request processed.',
  };
}

export async function signOut() {
  try {
    await api.post('/auth/signout', {}, { skipUnauthorizedHook: true });
  } catch {
    // Clear local session cache even if the server session already expired.
  } finally {
    currentUser = null;
    api.setCsrfToken('');
    notifyAuth();
  }
}
