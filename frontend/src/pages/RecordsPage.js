import { store } from '../services/store.js';
import { esc, fmt, typeLabel, includesText, val } from '../utils/helpers.js';
import { badge, KIND, empty, openModal } from '../components/ui.js';
import { patientSummary, bedText, vitalsLine, trendBadge } from '../components/patientView.js';

let q = '', type = '';

export default {
  title: 'Patient Records',
  render() {
    if (store.ui.globalSearch) { q = store.ui.globalSearch; store.ui.globalSearch = ''; }
    const list = store.state.patients.filter((p) => (!type || p.type === type) && (!q || includesText(`${p.name} ${p.id} ${p.bed ?? ''} ${p.problem}`, q)));
    const rows = list.map((p) => `<tr><td>${esc(p.id)}</td><td><strong>${esc(p.name)}</strong></td><td>${val(p.age)} / ${val(p.gender)}</td><td>${badge(typeLabel(p.type), KIND[p.type])}</td>
      <td>${p.bed ? `Bed ${p.bed}` : '<span class="np">-</span>'}</td><td class="wrap">${val(p.problem)}</td><td>${fmt(p.registeredAt)}</td>
      <td><button class="btn ghost small" data-view="${p.id}">View</button></td></tr>`).join('');
    return `<div class="page-h"><div><h1>Patient Records</h1><p>${list.length} of ${store.state.patients.length} patients</p></div></div>
    <div class="card"><div class="filters"><label class="sr" for="rq">Search</label><input id="rq" type="search" placeholder="Search name, ID, bed or problem" value="${esc(q)}">
      <label class="sr" for="rt">Type</label><select id="rt"><option value="">All types</option><option value="candidate" ${type === 'candidate' ? 'selected' : ''}>New Candidate</option><option value="admitted" ${type === 'admitted' ? 'selected' : ''}>Admitted</option></select></div>
      ${list.length ? `<div class="table-wrap"><table><thead><tr><th>ID</th><th>Name</th><th>Age / Gender</th><th>Type</th><th>Bed</th><th>Presenting Problem</th><th>Registered</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : empty('No patients match your search.')}</div>`;
  },
  mount(el) {
    el.querySelector('#rq').addEventListener('input', (e) => { q = e.target.value; window.dispatchEvent(new Event('hashchange')); });
    el.querySelector('#rt').addEventListener('change', (e) => { type = e.target.value; window.dispatchEvent(new Event('hashchange')); });
    el.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
      const p = store.patient(b.dataset.view);
      const obs = [...p.observations].reverse().map((o) => `<li><strong>${fmt(o.at)}</strong> ${trendBadge(o.trend)}<br>${esc(o.note)}<br><small>${vitalsLine(o.vitals)}</small></li>`).join('');
      openModal({ title: `${p.name} (${bedText(p)})`, wide: true, body: `${patientSummary(p)}<h3>Observation history</h3>${obs ? `<ul class="timeline">${obs}</ul>` : '<p class="np">No daily observations recorded yet.</p>'}` });
    }));
  },
};
