import { esc } from '../utils/helpers.js';
import { icon } from './icons.js';

export const badge = (text, kind = 'gray') => `<span class="badge b-${kind}">${esc(text)}</span>`;
export const KIND = { Available: 'green', Occupied: 'red', Reserved: 'amber', Maintenance: 'amber', Retired: 'gray', Pending: 'amber', Approved: 'green', Rejected: 'red', candidate: 'teal', admitted: 'blue' };
export const empty = (msg) => `<div class="empty">${icon('folder', 28)}<p>${esc(msg)}</p></div>`;
export const loading = (msg = 'Loading...') => `<div class="empty" role="status"><span class="spinner"></span><p>${esc(msg)}</p></div>`;
export const authRequiredBanner = () =>
  `<div class="alert info" role="status"><strong>Staff sign-in required.</strong> Sign in to load and manage hospital records. <button type="button" class="btn small primary" data-open-login>Log in</button></div>`;
export const storeStatusBanner = (user, state) => {
  if (!user) return authRequiredBanner();
  if (state.error) {
    return `<div class="alert err" role="alert"><strong>Could not sync with backend.</strong> ${esc(state.error)} <button type="button" class="btn small" data-retry-store>Retry</button></div>`;
  }
  if (state.loading && !state.loaded) {
    return loading('Loading hospital records...');
  }
  return '';
};

export function toast(msg, kind = 'ok') {
  let box = document.getElementById('toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; box.setAttribute('aria-live', 'polite'); document.body.append(box); }
  const t = document.createElement('div');
  t.className = `toast t-${kind}`;
  t.textContent = msg;
  box.append(t);
  setTimeout(() => t.remove(), 3500);
}

// Resolves { action, data } for the clicked button, or null when dismissed (Esc / backdrop / close).
export function openModal({ title, body, actions = [{ label: 'Close', value: 'close' }], collect, wide = false }) {
  return new Promise((resolve) => {
    const prev = document.activeElement;
    const ov = document.createElement('div');
    ov.className = 'overlay';
    ov.innerHTML = `<div class="modal${wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-t">
      <div class="modal-h"><h2 id="modal-t">${esc(title)}</h2><button class="icon-btn" data-x aria-label="Close dialog">${icon('x')}</button></div>
      <div class="modal-b">${body}</div>
      <div class="modal-f">${actions.map((a, i) => `<button type="button" class="btn ${a.kind || 'ghost'}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div></div>`;
    const done = (r) => { document.removeEventListener('keydown', onKey); ov.remove(); prev?.focus?.(); resolve(r); };
    const onKey = (e) => { if (e.key === 'Escape') done(null); };
    ov.addEventListener('click', (e) => {
      if (e.target === ov || e.target.closest('[data-x]')) return done(null);
      const b = e.target.closest('[data-i]');
      if (b) { const a = actions[b.dataset.i]; done({ action: a.value ?? a.label, data: collect?.(ov) }); }
    });
    document.addEventListener('keydown', onKey);
    document.body.append(ov);
    (ov.querySelector('input,select,textarea') || ov.querySelector('.modal-f .btn:last-child'))?.focus();
  });
}

export async function confirmDialog(title, message, label, kind = 'primary') {
  const r = await openModal({ title, body: `<p>${message}</p>`, actions: [{ label: 'Cancel', value: 'cancel' }, { label, value: 'ok', kind }] });
  return r?.action === 'ok';
}
