export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const NP = '<span class="np">Not Provided</span>';
export const isEmpty = (v) => v === undefined || v === null || v === '';
export const val = (v, unit = '') => (isEmpty(v) ? NP : `${esc(v)}${unit}`);

export const fmt = (iso) =>
  iso
    ? new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '-';

export const typeLabel = (t) => (t === 'candidate' ? 'New Candidate' : t === 'admitted' ? 'Admitted' : 'Discharged');
export const includesText = (haystack, q) => String(haystack).toLowerCase().includes(String(q).toLowerCase().trim());
