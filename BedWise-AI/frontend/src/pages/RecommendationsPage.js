import { store } from '../services/store.js';
import { includesText, esc } from '../utils/helpers.js';
import { renderRecTable, bindRecTable, aiBanner } from '../components/recTable.js';

let q = '', type = '', status = '';

export default {
  title: 'AI Bed Recommendations & Transfer Requests',
  render() {
    const st = store.state;
    const list = st.recs.filter((r) => {
      const p = store.patient(r.patientId);
      return (!type || r.patientType === type) && (!status || r.status === status) && (!q || includesText(`${p.name} ${p.id} ${r.fromBed ?? ''} ${r.suggestedBed ?? ''}`, q));
    });
    const body = renderRecTable(list);
    return `<div class="page-h"><div><h1>AI Bed Recommendations &amp; Transfer Requests</h1><p>Recommendations will appear here after a backend AI service is connected.</p></div>
      </div>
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
    bindRecTable(el);
  },
};
