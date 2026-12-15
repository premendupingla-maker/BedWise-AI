import { store } from '../services/store.js';
import { getCurrentUser } from '../services/auth.js';
import { CATEGORIES, BED_STATUSES } from '../data/beds.js';
import { esc, includesText } from '../utils/helpers.js';
import { badge, KIND, empty, openModal, toast, storeStatusBanner } from '../components/ui.js';

let cat = '', status = '', q = '';
const ASSIGNABLE_CREATE_STATUSES = BED_STATUSES.filter((s) => s !== 'Occupied');

export default {
  title: 'Bed Management',
  render() {
    const user = getCurrentUser();
    const banner = storeStatusBanner(user, store.state);
    const s = store.stats();
    const beds = store.state.beds.filter((b) => (!cat || b.category === cat) && (!status || b.status === status) && (!q || includesText(`${b.no} ${b.patientId || ''} ${b.patientName || ''} ${b.patientProblem || ''}`, q)));
    const categories = Object.entries(CATEGORIES).filter(([key]) => s.byCat[key]?.total > 0);
    const chips = beds.map((b) => `<button class="bed s-${b.status}" data-bed="${b.no}" title="Bed ${b.no}: ${b.status}" aria-label="Bed ${b.no}, ${b.status}">${b.no}</button>`).join('');
    return `<div class="page-h"><div><h1>Bed Management</h1><p>Reserved and Maintenance beds are never counted as Available.</p></div><button class="btn primary" id="add-bed" type="button">+ Add Bed</button></div>
    ${banner}
    ${categories.length ? `<section class="stats small">${categories.map(([k, c]) => `<div class="stat navy"><span>${c.label}</span><strong>${s.byCat[k].Available}<small> / ${s.byCat[k].total} available</small></strong></div>`).join('')}</section>` : ''}
    <div class="card"><div class="filters"><label class="sr" for="bq">Search bed number or patient</label><input id="bq" type="search" placeholder="Bed number or patient name" value="${esc(q)}">
      <label class="sr" for="bc">Category</label><select id="bc"><option value="">All categories</option>${Object.entries(CATEGORIES).map(([k, c]) => `<option value="${k}" ${cat === k ? 'selected' : ''}>${c.label}</option>`).join('')}</select>
      <label class="sr" for="bs">Status</label><select id="bs"><option value="">All statuses</option>${BED_STATUSES.map((x) => `<option ${status === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <p class="legend">${BED_STATUSES.map((x) => badge(x, KIND[x])).join(' ')}</p>
      ${beds.length ? `<div class="beds">${chips}</div>` : empty(store.state.beds.length ? 'No beds match the filters.' : 'No bed records yet. Add the hospital’s current inventory.')}</div>`;
  },
  mount(el) {
    const re = () => window.dispatchEvent(new Event('hashchange'));
    el.querySelector('#bq').addEventListener('input', (e) => { q = e.target.value; re(); });
    el.querySelector('#bc').addEventListener('change', (e) => { cat = e.target.value; re(); });
    el.querySelector('#bs').addEventListener('change', (e) => { status = e.target.value; re(); });
    el.querySelector('.beds')?.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-bed]');
      if (!b) return;
      const bed = store.bed(Number(b.dataset.bed));
      if (bed.status === 'Occupied') {
        const label = bed.patientName ? `<strong>${esc(bed.patientName)}</strong> (${esc(bed.patientId)})` : `patient <strong>${esc(bed.patientId || 'Unknown')}</strong>`;
        const problem = bed.patientProblem ? `<p><strong>Presenting problem:</strong> ${esc(bed.patientProblem)}</p>` : '';
        return openModal({ title: `Bed ${bed.no} (${CATEGORIES[bed.category].label})`, body: `<p>Occupied by ${label}.</p>${problem}<p>Occupied beds linked to a patient must be changed through the patient record.</p>` });
      }
      const r = await openModal({
        title: `Bed ${bed.no} (${CATEGORIES[bed.category].label})`,
        body: `<label for="bed-st">Set bed status</label><select id="bed-st">${ASSIGNABLE_CREATE_STATUSES.map((x) => `<option ${x === bed.status ? 'selected' : ''}>${x}</option>`).join('')}</select>`,
        actions: [{ label: 'Cancel', value: 'cancel' }, { label: 'Save status', value: 'save', kind: 'primary' }],
        collect: (m) => m.querySelector('#bed-st').value,
      });
      if (r?.action === 'save') {
        try {
          await store.setBedStatus(bed.no, r.data);
          toast(`Bed ${bed.no} set to ${r.data}.`);
        } catch (err) {
          toast(err.message || 'Could not update bed status.', 'err');
        }
      }
    });
    el.querySelector('#add-bed').addEventListener('click', async () => {
      if (!getCurrentUser()) {
        toast('Please log in before adding a bed.', 'err');
        return;
      }
      const r = await openModal({
        title: 'Add Bed',
        body: `<label for="new-bed-no">Bed number (leave blank to auto-assign)</label><input id="new-bed-no" type="text" placeholder="Enter bed number">
      <label for="new-bed-cat">Category</label><select id="new-bed-cat">${Object.entries(CATEGORIES).map(([k, c]) => `<option value="${k}">${c.label}</option>`).join('')}</select>
      <label for="new-bed-st">Status</label><select id="new-bed-st">${ASSIGNABLE_CREATE_STATUSES.map((x) => `<option>${x}</option>`).join('')}</select>`,
        actions: [{ label: 'Cancel', value: 'cancel' }, { label: 'Add Bed', value: 'add', kind: 'primary' }],
        collect: (m) => ({
          no: m.querySelector('#new-bed-no').value.trim(),
          category: m.querySelector('#new-bed-cat').value,
          status: m.querySelector('#new-bed-st').value,
        }),
      });
      if (r?.action === 'add') {
        try {
          const bed = await store.addBed({ no: r.data.no, category: r.data.category, status: r.data.status });
          toast(`Bed ${bed.no} added.`);
        } catch (err) {
          toast(err.message || 'Could not add bed.', 'err');
        }
      }
    });
  },
};
