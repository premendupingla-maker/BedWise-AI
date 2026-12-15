import { store } from '../services/store.js';
import { getCurrentUser } from '../services/auth.js';
import { CATEGORIES } from '../data/beds.js';
import { storeStatusBanner } from '../components/ui.js';
import { renderRegForm, bindRegForm } from '../components/regForm.js';
import { renderRecTable, bindRecTable, aiBanner, bindAiBanner } from '../components/recTable.js';
import { openEscalation } from '../components/escalation.js';
import { icon } from '../components/icons.js';
import { esc, fmt } from '../utils/helpers.js';

const card = (label, value, cls, sub = '') => `<div class="stat ${cls}"><span>${label}</span><strong>${value}</strong><small>${sub}</small></div>`;

export default {
  title: 'Dashboard',
  render() {
    const user = getCurrentUser();
    const banner = storeStatusBanner(user, store.state);
    const s = store.stats();
    const pct = (n) => (s.total ? Math.round((n / s.total) * 100) : 0);
    const pending = store.state.recs.filter((r) => r.status === 'Pending').slice(0, 5);
    const bars = Object.entries(CATEGORIES).filter(([k]) => s.byCat[k]?.total > 0).map(([k, c]) => {
      const x = s.byCat[k], w = (n) => (n / x.total) * 100;
      return `<div class="bar-row"><div class="bar-l"><strong>${c.label}</strong></div>
        <div class="bar" role="img" aria-label="${x.Available} available, ${x.Occupied} occupied, ${x.Reserved} reserved, ${x.Maintenance} maintenance, ${x.Retired} retired of ${x.total}">
        <i class="s-occ" style="width:${w(x.Occupied)}%"></i><i class="s-res" style="width:${w(x.Reserved + x.Maintenance + x.Retired)}%"></i><i class="s-av" style="width:${w(x.Available)}%"></i></div>
        <span class="bar-n">${x.Available} / ${x.total}<small>available</small></span></div>`;
    }).join('');
    const act = store.state.activity.slice(0, 6).map((a) => `<li><span>${esc(a.text)}</span><small>${fmt(a.at)}</small></li>`).join('');
    return `<div class="page-h"><div><h1>Welcome to BedWise AI</h1><p>Current records entered by hospital staff.</p></div></div>
    ${banner}
    ${aiBanner()}
    <section class="stats">
      ${card('Total Beds', s.total, 'navy', s.total ? 'In current inventory' : 'No inventory entered')}${card('Available Beds', s.available, 'green', s.total ? `${pct(s.available)}% of current inventory` : 'No inventory entered')}
      ${card('Occupied Beds', s.occupied, 'red', s.total ? `${pct(s.occupied)}% of current inventory` : 'No inventory entered')}${card('Reserved Beds', s.reserved, 'amber', s.total ? 'Not counted as available' : 'No inventory entered')}
      ${card('Maintenance Beds', s.maintenance, 'amber', s.total ? 'Not counted as available' : 'No inventory entered')}${card('New Candidates', s.candidates, 'teal', 'Current patient records')}
      ${card('Admitted Patients', s.admitted, 'blue', 'Current patient records')}${card('Pending AI Reviews', s.pending, 'amber', store.state.ai?.status === 'unavailable' ? 'AI service unavailable' : store.state.ai?.status === 'loading' ? 'AI review running' : 'Awaiting clinician decision')}
    </section>
    <section class="cols">
      <div class="card"><h2>${icon('userplus')} Quick emergency registration</h2>${renderRegForm({ compact: true })}</div>
      <div class="card"><h2>${icon('bed')} Bed availability by category</h2>${bars || '<p class="empty">No bed inventory entered yet.</p>'}
        ${bars ? '<p class="legend"><i class="s-av"></i>Available <i class="s-occ"></i>Occupied <i class="s-res"></i>Reserved / Maintenance / Retired</p>' : ''}</div>
    </section>
    <section class="card"><div class="card-h"><h2>${icon('sparkles')} AI Bed Recommendations &amp; Transfer Requests</h2><a class="btn ghost small" href="#/recommendations">View all</a></div>
      ${renderRecTable(pending, { compact: true })}</section>
    <section class="cols">
      <div class="card"><h2>${icon('clock')} Recent patient activity</h2>${act ? `<ul class="feed">${act}</ul>` : '<p class="empty">No activity recorded yet.</p>'}</div>
      <div class="card"><h2>Shortcuts</h2><div class="quick">
        <a class="btn ghost" href="#/registration">${icon('userplus')} Emergency registration</a><a class="btn ghost" href="#/monitoring">${icon('activity')} Daily monitoring</a>
        <a class="btn ghost" href="#/beds">${icon('bed')} Bed management</a><button class="btn danger" id="dash-esc">${icon('alert')} Emergency escalation</button></div></div>
    </section>`;
  },
  mount(el) {
    bindRegForm(el.querySelector('.reg-form'));
    bindRecTable(el);
    bindAiBanner(el);
    el.querySelector('#dash-esc')?.addEventListener('click', openEscalation);
  },
};
