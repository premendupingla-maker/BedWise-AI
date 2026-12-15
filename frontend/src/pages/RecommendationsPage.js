import { store } from '../services/store.js';
import { getCurrentUser } from '../services/auth.js';
import { includesText, esc } from '../utils/helpers.js';
import { storeStatusBanner, toast } from '../components/ui.js';
import { renderRecTable, bindRecTable, aiBanner, bindAiBanner } from '../components/recTable.js';

let q = '', type = '', status = '';

export default {
  title: 'AI Bed Recommendations & Transfer Requests',
  render() {
    const user = getCurrentUser();
    const banner = storeStatusBanner(user, store.state);
    const st = store.state;
    const aiConfigured = st.ai?.status && st.ai.status !== 'unavailable';
    const list = st.recs.filter((r) => {
      const p = store.patient(r.patientId) || { id: r.patientId, name: r.patientName || '' };
      return (!type || r.patientType === type) && (!status || r.status === status) && (!q || includesText(`${p.name} ${p.id} ${r.fromBed ?? ''} ${r.suggestedBed ?? ''}`, q));
    });
    const body = renderRecTable(list);
    return `<div class="page-h"><div><h1>AI Bed Recommendations &amp; Transfer Requests</h1><p>${aiConfigured ? 'AI suggestions are advisory only. A doctor or authorised nurse makes every final decision.' : 'Gemini AI is currently unavailable. Manual bed management and escalation remain active.'}</p></div>
      ${user ? `<div class="acts"><button class="btn ghost" id="refresh-recs" type="button">Refresh</button>${aiConfigured ? ' <button class="btn primary" id="retry-recs" type="button">Retry pending AI reviews</button>' : ''}</div>` : ''}
      </div>
    ${banner}
    ${aiBanner()}
    <div class="card"><div class="filters"><label class="sr" for="qq">Search</label><input id="qq" type="search" placeholder="Search patient, ID or bed" value="${esc(q)}">
      <label class="sr" for="qt">Patient type</label><select id="qt"><option value="">All patient types</option><option value="candidate" ${type === 'candidate' ? 'selected' : ''}>New Candidate</option><option value="admitted" ${type === 'admitted' ? 'selected' : ''}>Admitted</option></select>
      <label class="sr" for="qs">Status</label><select id="qs"><option value="">All statuses</option>${['Pending', 'Approved', 'Rejected'].map((x) => `<option ${status === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      ${body}</div>
    `;
  },
  mount(el) {
    const re = () => window.dispatchEvent(new Event('hashchange'));
    el.querySelector('#qq').addEventListener('input', (e) => { q = e.target.value; re(); });
    el.querySelector('#qt').addEventListener('change', (e) => { type = e.target.value; re(); });
    el.querySelector('#qs').addEventListener('change', (e) => { status = e.target.value; re(); });
    el.querySelector('#refresh-recs')?.addEventListener('click', () => { store.refresh(); });
    el.querySelector('#retry-recs')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        const res = await store.retryAiReview();
        toast(res.queuedCount ? `Queued AI review for ${res.queuedCount} patient(s).` : 'No failed or missing reviews needed retrying.');
      } catch (err) {
        toast(err.message || 'Could not retry AI reviews.', 'err');
      } finally {
        if (btn.isConnected) btn.disabled = false;
      }
    });
    bindAiBanner(el);
    bindRecTable(el);
  },
};
