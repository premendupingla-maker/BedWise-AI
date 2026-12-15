const USERS_KEY = 'bedwise.demo.users';
const SESSION_KEY = 'bedwise.demo.session';

function readUsers() {
  try { return JSON.parse(localStorage.getItem(USERS_KEY) || '[]'); }
  catch { return []; }
}

function encode(value) {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function hashPassword(password) {
  const bytes = new TextEncoder().encode(password);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function saveSession(user) {
  const profile = { id: user.id, name: user.name, username: user.username, email: user.email, role: user.role };
  const token = `demo.${encode(JSON.stringify({ ...profile, exp: Date.now() + 86400000 }))}.${crypto.randomUUID()}`;
  localStorage.setItem(SESSION_KEY, JSON.stringify({ token, profile }));
}

export function getCurrentUser() {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (!session?.profile || !session?.token) return null;
    const payload = JSON.parse(atob(session.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (payload.exp <= Date.now()) { signOut(); return null; }
    return session.profile;
  } catch { signOut(); return null; }
}

export async function signIn(identifier, password) {
  const value = identifier.trim().toLowerCase();
  const user = readUsers().find((item) => item.email === value || item.username.toLowerCase() === value);
  if (!user || user.passwordHash !== await hashPassword(password)) throw new Error('Username or password is incorrect.');
  saveSession(user);
  return user;
}

export async function signUp({ name, username, email, password, role }) {
  const users = readUsers();
  const normalizedUsername = username.trim();
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail.endsWith('@gmail.com')) throw new Error('Use a Gmail address to create your account.');
  if (users.some((user) => user.username.toLowerCase() === normalizedUsername.toLowerCase())) throw new Error('That username is already registered.');
  if (users.some((user) => user.email === normalizedEmail)) throw new Error('That Gmail address is already registered.');
  const user = {
    id: crypto.randomUUID(), name: name.trim(), username: normalizedUsername, email: normalizedEmail,
    role, passwordHash: await hashPassword(password),
  };
  localStorage.setItem(USERS_KEY, JSON.stringify([...users, user]));
  saveSession(user);
  return user;
}

export function requestPasswordReset(email) {
  const normalizedEmail = email.trim().toLowerCase();
  const exists = readUsers().some((user) => user.email === normalizedEmail);
  return { accepted: true, demoAccountFound: exists };
}

export function signOut() {
  localStorage.removeItem(SESSION_KEY);
}