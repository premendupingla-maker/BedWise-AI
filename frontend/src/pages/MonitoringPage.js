import { store } from '../services/store.js';
import { esc, fmt, val } from '../utils/helpers.js';
import { badge, empty, toast } from '../components/ui.js';
import { careBoxes } from '../components/regForm.js';
import { bedText, vitalsLine, trendBadge, needsReview, patientSummary } from '../components/patientView.js';

let selected = null;

export default {
  title: 'Daily Monitoring',
  render() {
    const adm = store.state.patients.filter((p) => p.type === 'admitted');
    if (!adm.find((p) => p.id === selected)) selected = adm[0]?.id ?? null;
    const p = selected && store.patient(selected);
    const list = adm.map((x) => `<li><button class="pick ${x.id === selected ? 'on' : ''}" data-pick="${x.id}"><strong>${esc(x.name)}</strong><small>${esc(x.id)} &middot; ${bedText(x)}</small>${needsReview(x) ? badge('Clinician review', 'amber') : ''}</button></li>`).join('');
    const timeline = p ? [...p.observations].reverse().map((o) => `<li><strong>${fmt(o.at)}</strong> <small>by ${esc(o.by)}</small> ${trendBadge(o.trend)}<br>${esc(o.note)}<br><small>${vitalsLine(o.vitals)}</small></li>`).join('') : '';
    const last = p?.observations[p.observations.length - 1];
    return `<div class="page-h"><div><h1>Daily Monitoring</h1><p>Each observation is saved as a new dated record. Earlier records are never overwritten.</p></div></div>
    ${adm.length ? `<div class="cols mon"><div class="card"><h2>Admitted patients</h2><ul class="picklist">${list}</ul></div>
      <div><div class="card"><div class="card-h"><h2>${esc(p.name)} <small>${esc(p.id)}</small></h2>${needsReview(p) ? badge('Needs clinician review', 'amber') : ''}</div>
        ${last && needsReview(p) ? `<div class="alert warn">Latest staff note records ${last.trend === 'improved' ? 'improvement' : 'deterioration'}. A clinician should review. This is not an automatic assessment.</div>` : ''}
        ${patientSummary(p)}</div>
      <div class="card"><h2>New daily observation</h2>
        <form id="obs-form" novalidate><div class="field"><label for="o-note">Observation / staff note <span class="req">*</span></label><textarea id="o-note" rows="2" required></textarea><small class="err" id="o-note-e" hidden>Required</small></div>
        <div class="grid g4"><div class="field"><label for="o-trend">Staff-recorded change</label><select id="o-trend"><option value="">No change recorded</option><option value="improved">Improved</option><option value="stable">Stable</option><option value="deteriorated">Deteriorated</option></select></div>
        <div class="field"><label for="o-hr">Heart Rate (bpm)</label><input id="o-hr" type="number" min="0"></div><div class="field"><label for="o-bp">Blood Pressure</label><input id="o-bp" placeholder="120/80"></div>
        <div class="field"><label for="o-spo2">SpO2 (%)</label><input id="o-spo2" type="number" min="0" max="100"></div><div class="field"><label for="o-temp">Temperature (&deg;C)</label><input id="o-temp" type="number" step="0.1"></div>
        <div class="field"><label for="o-wt">Weight (kg)</label><input id="o-wt" type="number" min="0"></div></div>
        <fieldset class="field"><legend>Care requirements today</legend><div class="checks">${careBoxes(p.careReq, 'mo')}</div></fieldset>
        <button class="btn primary" type="submit">Save observation</button><p class="hint">Vitals left empty keep their previous values and are not invented.</p></form></div>
      <div class="card"><h2>Timeline</h2>${timeline ? `<ul class="timeline">${timeline}</ul>` : '<p class="np">No observations recorded yet.</p>'}</div></div></div>` : empty('No admitted patients yet. Approve a recommendation to admit a candidate.')}`;
  },
  mount(el) {
    el.querySelectorAll('[data-pick]').forEach((b) => b.addEventListener('click', () => { selected = b.dataset.pick; window.dispatchEvent(new Event('hashchange')); }));
    const f = el.querySelector('#obs-form');
    f?.addEventListener('submit', (e) => {
      e.preventDefault();
      const note = f.querySelector('#o-note').value.trim();
      if (!note) { f.querySelector('#o-note-e').hidden = false; f.querySelector('#o-note').focus(); return; }
      const g = (id) => f.querySelector(id).value.trim();
      const n = (id) => (g(id) === '' ? '' : Number(g(id)));
      store.addObservation(selected, { note, trend: g('#o-trend'), vitals: { hr: n('#o-hr'), bp: g('#o-bp'), spo2: n('#o-spo2'), temp: n('#o-temp'), weight: n('#o-wt') },
        careReq: [...f.querySelectorAll('input[type=checkbox]:checked')].map((c) => c.value) });
      toast('Observation saved as a new dated record.');
    });
  },
};
