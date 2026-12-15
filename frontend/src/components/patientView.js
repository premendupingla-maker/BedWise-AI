import { esc, val, fmt, typeLabel, isEmpty, NP } from '../utils/helpers.js';
import { CATEGORIES } from '../data/beds.js';
import { store } from '../services/store.js';
import { badge, KIND } from './ui.js';

const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
export const bedText = (p) => {
  if (!p.bed) return p.type === 'candidate' ? 'Not admitted' : NP;
  const bedObj = store.bed(p.bed);
  const categoryLabel = bedObj ? CATEGORIES[bedObj.category]?.label : null;
  return categoryLabel ? `Bed ${p.bed} (${categoryLabel})` : `Bed ${p.bed}`;
};

export const patientSummary = (p) => `<dl class="dl">
  ${row('Patient ID', esc(p.id))}${row('Age / Gender', `${val(p.age)} / ${val(p.gender)}`)}${row('Patient Type', badge(typeLabel(p.type), KIND[p.type]))}${row('Current Bed', bedText(p))}
  ${row('Presenting Problem', val(p.problem))}${row('Current Condition', val(p.condition))}${row('Blood Group', val(p.bloodGroup))}${row('Heart Rate', val(p.vitals?.hr, ' bpm'))}
  ${row('Blood Pressure', val(p.vitals?.bp))}${row('SpO2', val(p.vitals?.spo2, '%'))}${row('Temperature', val(p.vitals?.temp, ' &deg;C'))}${row('Weight', val(p.vitals?.weight, ' kg'))}
  ${row('Care Requirements', p.careReq?.length ? esc(p.careReq.join(', ')) : NP)}${row('Additional Notes', val(p.notes))}${row('Registered', fmt(p.registeredAt))}</dl>`;

export const vitalsLine = (v = {}) => {
  const parts = [['HR', v.hr, ' bpm'], ['BP', v.bp, ''], ['SpO2', v.spo2, '%'], ['Temp', v.temp, ' &deg;C'], ['Wt', v.weight, ' kg']].filter(([, x]) => !isEmpty(x));
  return parts.length ? parts.map(([l, x, u]) => `${l} ${esc(x)}${u}`).join(' &middot; ') : 'No vitals recorded in this entry';
};

export const trendBadge = (t) => (t === 'deteriorated' ? badge('Staff-recorded deterioration', 'red') : t === 'improved' ? badge('Staff-recorded improvement', 'green') : t === 'stable' ? badge('Stable', 'gray') : '');
export const needsReview = (p) => ['improved', 'deteriorated'].includes(p.observations?.[p.observations.length - 1]?.trend);
