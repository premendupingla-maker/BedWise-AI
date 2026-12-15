import { CARE_OPTIONS } from '../data/beds.js';
import { store } from '../services/store.js';
import { getCurrentUser } from '../services/auth.js';
import { toast } from './ui.js';

const req = (id, label, input) => `<div class="field"><label for="${id}">${label} <span class="req" aria-hidden="true">*</span></label>${input}<small class="err" id="${id}-e" hidden>Required</small></div>`;
const opt = (id, label, ph, extra = '') => `<div class="field"><label for="${id}">${label}</label><input id="${id}" name="${id}" ${extra} placeholder="${ph}"></div>`;

export const careBoxes = (checked = [], prefix = 'cr') => CARE_OPTIONS.map((c) => `<label class="check"><input type="checkbox" name="${prefix}" value="${c}" ${checked.includes(c) ? 'checked' : ''}> ${c}</label>`).join('');

export function renderRegForm({ compact = false } = {}) {
  return `<form class="reg-form" novalidate>
    <div class="grid g4">
      ${req(`${compact ? 'c' : 'f'}-name`, 'Patient Name', `<input id="${compact ? 'c' : 'f'}-name" name="name" autocomplete="off" placeholder="e.g. Rahim Ahmed" required>`)}
      ${req(`${compact ? 'c' : 'f'}-age`, 'Age', `<input id="${compact ? 'c' : 'f'}-age" name="age" type="number" min="0" max="130" placeholder="e.g. 45" required>`)}
      ${req(`${compact ? 'c' : 'f'}-gender`, 'Gender', `<select id="${compact ? 'c' : 'f'}-gender" name="gender" required><option value="">Select</option><option>Male</option><option>Female</option><option>Other</option></select>`)}
      ${req(`${compact ? 'c' : 'f'}-problem`, 'Presenting Problem / Reason for Visit', `<select id="${compact ? 'c' : 'f'}-problem" name="problem" required><option value="">Select reason</option><option>Chest pain</option><option>Breathing difficulty</option><option>Trauma / Injury</option><option>Fever / Infection</option><option>Abdominal pain</option><option>Neurological symptoms</option><option>Allergic reaction</option><option>General weakness</option><option>Other</option></select>`)}
    </div>
    <div class="grid g1">${req(`${compact ? 'c' : 'f'}-cond`, 'Current Condition / Staff Observation', `<select id="${compact ? 'c' : 'f'}-cond" name="condition" required><option value="">Select condition</option><option>Simple</option><option>Medium</option><option>Critical</option></select>`)}</div>
    <details class="opt" ${compact ? '' : 'open'}><summary>Optional details (leave empty if unknown)</summary>
      <div class="grid g4">
        ${opt(`${compact ? 'c' : 'f'}-bg`, 'Blood Group', 'e.g. O+', 'name="bloodGroup"')}
        ${opt(`${compact ? 'c' : 'f'}-hr`, 'Heart Rate (bpm)', 'e.g. 78', 'name="hr" type="number" min="0"')}
        ${opt(`${compact ? 'c' : 'f'}-bp`, 'Blood Pressure', 'e.g. 120/80', 'name="bp"')}
        ${opt(`${compact ? 'c' : 'f'}-spo2`, 'SpO2 (%)', 'e.g. 96', 'name="spo2" type="number" min="0" max="100"')}
        ${opt(`${compact ? 'c' : 'f'}-temp`, 'Temperature (&deg;C)', 'e.g. 37.0', 'name="temp" type="number" step="0.1"')}
        ${opt(`${compact ? 'c' : 'f'}-wt`, 'Weight (kg)', 'e.g. 70', 'name="weight" type="number" min="0"')}
      </div>
      <fieldset class="field"><legend>Care Requirements</legend><div class="checks">${careBoxes([], compact ? 'cc' : 'cf')}</div></fieldset>
      <div class="field"><label for="${compact ? 'c' : 'f'}-notes">Additional Notes</label><textarea id="${compact ? 'c' : 'f'}-notes" name="notes" rows="2"></textarea></div>
    </details>
    <button class="btn primary big" type="submit">Save Candidate</button>
    <p class="hint">Only the starred fields are needed. Missing values stay "Not Provided". Saves directly to MongoDB without waiting for AI.</p>
  </form>`;
}

export function bindRegForm(form) {
  if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!getCurrentUser()) {
      toast('Please log in before registering a patient.', 'err');
      return;
    }

    const fd = new FormData(form);
    const g = (k) => String(fd.get(k) ?? '').trim();
    const bad = ['name', 'age', 'gender', 'problem', 'condition'].filter((k) => !g(k) || (k === 'age' && !(Number(g(k)) >= 0 && Number(g(k)) <= 130)));
    form.querySelectorAll('[name]').forEach((el) => {
      const isBad = bad.includes(el.name);
      el.setAttribute('aria-invalid', isBad);
      const er = form.querySelector(`#${el.id}-e`);
      if (er) er.hidden = !isBad;
    });
    if (bad.length) {
      form.querySelector(`[name="${bad[0]}"]`).focus();
      toast('Please fill the required fields.', 'err');
      return;
    }

    const numOrNull = (k) => (g(k) === '' ? null : Number(g(k)));
    const submitBtn = form.querySelector('[type="submit"]');
    const originalLabel = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Saving...';

    try {
      const p = await store.registerPatient({
        name: g('name'),
        age: Number(g('age')),
        gender: g('gender'),
        problem: g('problem'),
        condition: g('condition'),
        bloodGroup: g('bloodGroup'),
        notes: g('notes'),
        vitals: {
          hr: numOrNull('hr'),
          bp: g('bp'),
          spo2: numOrNull('spo2'),
          temp: numOrNull('temp'),
          weight: numOrNull('weight'),
        },
        careReq: [...form.querySelectorAll('input[type=checkbox]:checked')].map((c) => c.value),
      });
      toast(`Candidate saved: ${p.name} (${p.id}).`);
      form.reset();
      form.querySelector('[name="name"]')?.focus();
    } catch (err) {
      toast(err.message || 'Could not register patient.', 'err');
    } finally {
      if (submitBtn.isConnected) {
        submitBtn.disabled = false;
        submitBtn.textContent = originalLabel;
      }
    }
  });
}
