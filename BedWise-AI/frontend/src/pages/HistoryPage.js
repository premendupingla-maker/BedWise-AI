import { store } from '../services/store.js';
import { esc, fmt, includesText } from '../utils/helpers.js';
import { badge, KIND, empty, confirmDialog, toast } from '../components/ui.js';

let q = '', outcome = '';

export default {
  title: 'Transfer History',
  render() {
    const list = store.state.history.filter((h) => (!outcome || h.outcome === outcome) && (!q || includesText(`${h.name} ${h.patientId} ${h.from} ${h.to}`, q)));
    const rows = list.map((h) => `<tr><td>${fmt(h.at)}</td><td><strong>${esc(h.name)}</strong><br><small>${esc(h.patientId)}</small></td><td>${esc(h.from)}</td><td>${esc(h.to)}</td>
      <td>${badge(h.outcome, KIND[h.outcome])}</td><td>${esc(h.approver)}</td></tr>`).join('');
    return `<div class="page-h"><div><h1>Transfer History</h1><p>Approved and rejected transfer decisions.</p></div><button class="btn danger-o" id="reset">Clear all records</button></div>
    <div class="card"><div class="filters"><label class="sr" for="hq">Search</label><input id="hq" type="search" placeholder="Search patient, ID or bed" value="${esc(q)}">
      <label class="sr" for="ho">Outcome</label><select id="ho"><option value="">All outcomes</option><option ${outcome === 'Approved' ? 'selected' : ''}>Approved</option><option ${outcome === 'Rejected' ? 'selected' : ''}>Rejected</option></select></div>
      ${list.length ? `<div class="table-wrap"><table><thead><tr><th>Date and time</th><th>Patient</th><th>From</th><th>To</th><th>Outcome</th><th>Decided by</th></tr></thead><tbody>${rows}</tbody></table></div>` : empty('No transfer records yet.')}</div>`;
  },
  mount(el) {
    const re = () => window.dispatchEvent(new Event('hashchange'));
    el.querySelector('#hq').addEventListener('input', (e) => { q = e.target.value; re(); });
    el.querySelector('#ho').addEventListener('change', (e) => { outcome = e.target.value; re(); });
    el.querySelector('#reset').addEventListener('click', async () => {
      if (await confirmDialog('Clear all records', 'This permanently removes patient, bed, recommendation, transfer and activity records saved in this browser.', 'Clear records', 'danger')) { store.reset(); toast('All records cleared.'); }
    });
  },
};
