import { store } from '../services/store.js';
import { getCurrentUser } from '../services/auth.js';
import { CATEGORIES } from '../data/beds.js';
import { esc, fmt, typeLabel, NP } from '../utils/helpers.js';
import { badge, KIND, empty, openModal, confirmDialog, toast } from './ui.js';
import { patientSummary } from './patientView.js';

const cur = (r) => (r.fromBed ? `Bed ${r.fromBed} (${CATEGORIES[store.bed(r.fromBed)?.category]?.label || 'Unknown'})` : 'New Admission');
const aiSuggestion = (r) =>
  r.source === 'system' && r.missing?.includes('Recorded care requirements')
    ? `<strong>General (baseline)</strong><br><small>${r.suggestedBed ? `Bed ${r.suggestedBed}` : 'No bed available'} · clinician confirmation required</small>`
    : r.insufficient || !r.suggestedCategory
  ? badge('AI needs more information', 'gray')
  : `<strong>${esc(CATEGORIES[r.suggestedCategory].label)}</strong><br><small>${r.source === 'system' ? 'Care-fit score' : 'AI match score'}: ${Number(r.matches?.[r.suggestedCategory]) || 0}% · ${r.suggestedBed ? `Bed ${r.suggestedBed}` : 'No confirmed bed'}</small>`;
const approval = (r) => (r.status === 'Pending' ? '<span class="np">Awaiting doctor/nurse decision</span>'
  : `${esc(r.approvedBy)}<br><small>${fmt(r.decidedAt)}</small>`);
const mainReason = (r) => {
  if (r.reason) return r.reason;
  if (r.insufficient) return 'Care requirements are missing; clinical assessment is needed.';
  if (!r.suggestedBed) return 'No confirmed bed is available. Clinical review is required.';
  const care = r.matches ? Object.entries(r.matches).filter(([, v]) => v > 0).map(([k]) => CATEGORIES[k].label).join(', ') : '';
  const note = r.currentCategory ? `Transfer review from ${CATEGORIES[r.currentCategory]?.label || 'current bed'}.` : 'Suitable for admission.';
  return `${care ? `Main match: ${care}. ` : ''}${note}`;
};

const availableBeds = (category, selected) => {
  const beds = store.state.beds.filter((b) => b.category === category && b.status === 'Available');
  if (!beds.length) return '<option value="">No bed available</option>';
  return `<option value="">Select bed</option>${beds.map((b) => `<option value="${b.no}" ${Number(selected) === b.no ? 'selected' : ''}>Bed ${b.no}</option>`).join('')}`;
};

const doctorChoice = (r) => {
  if (r.status !== 'Pending') return r.humanCategory && r.humanBed
    ? `<strong>${esc(CATEGORIES[r.humanCategory].label)}</strong><br><small>Bed ${r.humanBed}</small>`
    : '<span class="np">Decision recorded</span>';
  const patientLabel = store.patient(r.patientId)?.name || r.patientName || r.patientId;
  const defaultCategory = r.suggestedCategory || '';
  const defaultBed = r.suggestedBed || '';
  return `<div class="doctor-choice">
    <label>Bed type<select class="doctor-category" data-id="${esc(r.id)}" aria-label="Doctor bed type for ${esc(patientLabel)}">
      <option value="">Select bed type</option>
      ${Object.entries(CATEGORIES).map(([key, category]) => `<option value="${key}" ${key === defaultCategory ? 'selected' : ''}>${esc(category.label)}</option>`).join('')}
    </select></label>
    <label>Bed<select class="doctor-bed" data-id="${esc(r.id)}" aria-label="Available bed for ${esc(patientLabel)}">
      ${defaultCategory ? availableBeds(defaultCategory, defaultBed) : '<option value="">Select type first</option>'}
    </select></label>
  </div>`;
};

export const aiBanner = () => {
  const ai = store.state.ai || { status: 'unavailable' };
  if (ai.status === 'error') return `<div class="alert err" role="alert"><strong>AI recommendations unavailable.</strong> ${esc(ai.message || 'Please retry or review manually.')} Registration, monitoring and manual escalation still work. <button class="btn small" data-retry>Retry AI review</button></div>`;
  if (ai.status === 'loading') return '<div class="alert info" role="status"><span class="spinner"></span> AI review running in the background...</div>';
  if (ai.status === 'unavailable') return `<div class="alert info" role="status"><strong>AI recommendations are unavailable.</strong> ${esc(ai.message || 'Gemini AI is not configured on the server.')} Registration, monitoring, bed management, and manual escalation remain available.</div>`;
  return '';
};

export function bindAiBanner(root) {
  root.querySelectorAll('[data-retry]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await store.retryAiReview();
        toast('AI recommendation review queued.');
      } catch (err) {
        toast(err.message || 'Could not retry AI review.', 'err');
      } finally {
        if (btn.isConnected) btn.disabled = false;
      }
    });
  });
}

export function renderRecTable(recs, { compact = false } = {}) {
  if (!recs.length) return empty('No recommendations are available yet.');
  const canDecide = ['Doctor', 'Nurse'].includes(getCurrentUser()?.role);
  const rows = recs.map((r) => {
    const p = store.patient(r.patientId) || { id: r.patientId, name: r.patientName || r.patientId };
    const noApprove = r.status !== 'Pending' || !canDecide;
    const noReject = r.status !== 'Pending' || !canDecide;
    return `<tr>
      <td><strong>${esc(p.name)}</strong><br><small>${esc(p.id)}</small></td>
      <td>${badge(typeLabel(r.patientType), KIND[r.patientType])}</td>
      <td>${cur(r)}</td>
      <td class="ai-suggestion">${aiSuggestion(r)}</td>
      ${compact ? '' : `<td class="doctor-review">${doctorChoice(r)}</td><td class="reason-main">${esc(mainReason(r))}</td>`}
      <td>${badge(r.status, KIND[r.status])}${compact ? '' : `<div class="appr">${approval(r)}</div>`}</td>
      <td class="acts"><button class="btn ok small" data-act="approve" data-id="${r.id}" ${noApprove ? 'disabled' : ''}>Approve</button>
        <button class="btn danger-o small" data-act="reject" data-id="${r.id}" ${noReject ? 'disabled' : ''}>Reject</button>
        <button class="btn ghost small" data-act="view" data-id="${r.id}">View Details</button></td></tr>`;
  }).join('');
  return `<div class="table-wrap rec-wrap"><table><thead><tr><th>Patient</th><th>Type</th><th>Current Bed</th><th>Bed Recommendation</th>
    ${compact ? '' : '<th>Doctor Selection</th><th>Main Reason</th>'}<th>Status</th><th>Actions</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function details(r, loadedPatient = null) {
  const p = loadedPatient || store.patient(r.patientId) || { id: r.patientId, name: r.patientName || r.patientId, careReq: [] };
  const allMatches = r.insufficient ? badge('Insufficient Information', 'gray')
    : Object.entries(r.matches || {}).map(([k, v]) => `<div class="match ${k === r.suggestedCategory ? 'top' : ''}"><span>${CATEGORIES[k]?.label || k}</span><b>${v}%</b></div>`).join('');
  return `<div class="notice">Bed-fit scores reflect recorded care requirements. Recommendations are advisory; the doctor or authorised nurse makes the final decision.</div>
    <h3>${esc(p.name)} <small>${esc(p.id)}</small></h3>
    <dl class="dl"><div><dt>Suggested bed type</dt><dd>${r.insufficient ? NP : CATEGORIES[r.suggestedCategory]?.label || NP}</dd></div>
      <div><dt>Suggested bed number</dt><dd>${r.suggestedBed ? `Bed ${r.suggestedBed}` : NP}</dd></div>
      <div><dt>Status</dt><dd>${badge(r.status, KIND[r.status])}</dd></div></dl>
    <details class="detail-expand"><summary>See more — patient and matching details</summary>
      <h3>Patient information</h3>${patientSummary(p)}
      <h3>Recommendation ${esc(r.id)}</h3><dl class="dl">
        <div><dt>Match by bed type</dt><dd>${allMatches}</dd></div>
        <div><dt>Recorded care requirements</dt><dd>${p.careReq?.length ? esc(p.careReq.join(', ')) : 'Not recorded'}</dd></div>
        <div class="full"><dt>Missing information</dt><dd>${r.missing?.length ? esc(r.missing.join(', ')) : 'None'}</dd></div>
        <div class="full"><dt>Recommendation details</dt><dd>${esc(r.reason || 'No explanation recorded.')}</dd></div>
        ${r.humanCategory ? `<div><dt>Doctor-selected type</dt><dd>${esc(CATEGORIES[r.humanCategory]?.label || r.humanCategory)}</dd></div><div><dt>Doctor-selected bed</dt><dd>Bed ${r.humanBed}</dd></div>` : ''}
      </dl>
    </details>`;
}

export function bindRecTable(root) {
  const canDecide = ['Doctor', 'Nurse'].includes(getCurrentUser()?.role);
  root.querySelectorAll('.rec-wrap').forEach((wrap) => {
    wrap.querySelectorAll('.doctor-category').forEach((select) => {
      select.addEventListener('change', () => {
        const id = select.dataset.id;
        const bed = wrap.querySelector(`.doctor-bed[data-id="${id}"]`);
        const approve = wrap.querySelector(`[data-act="approve"][data-id="${id}"]`);
        if (bed) bed.innerHTML = select.value ? availableBeds(select.value, '') : '<option value="">Select type first</option>';
        if (approve) approve.disabled = !canDecide || !(bed?.value);
      });
    });
    wrap.querySelectorAll('.doctor-bed').forEach((select) => {
      select.addEventListener('change', () => {
        const approve = wrap.querySelector(`[data-act="approve"][data-id="${select.dataset.id}"]`);
        if (approve) approve.disabled = !canDecide || !select.value;
      });
    });
    wrap.querySelectorAll('[data-act="approve"]').forEach((approve) => {
      const id = approve.dataset.id;
      const bed = wrap.querySelector(`.doctor-bed[data-id="${id}"]`);
      if (bed) approve.disabled = !canDecide || !bed.value;
    });
    wrap.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-act]');
      if (!b || b.disabled) return;
      const r = store.state.recs.find((x) => x.id === b.dataset.id);
      const p = store.patient(r.patientId) || { id: r.patientId, name: r.patientName || r.patientId };
      if (b.dataset.act === 'view') {
        try {
          const [recDetail, patientDetail] = await Promise.all([
            store.loadRecommendation(r.id),
            store.loadPatient(r.patientId).catch(() => store.patient(r.patientId)),
          ]);
          return openModal({ title: 'Recommendation details', body: details(recDetail || r, patientDetail), wide: true });
        } catch (err) {
          toast(err.message || 'Could not load recommendation details.', 'err');
          return;
        }
      }
      const approve = b.dataset.act === 'approve';
      if (approve) {
        const categorySelect = wrap.querySelector(`.doctor-category[data-id="${r.id}"]`);
        const bedSelect = wrap.querySelector(`.doctor-bed[data-id="${r.id}"]`);
        if (!categorySelect?.value || !bedSelect?.value) {
          toast('Select a bed type and bed before approving.', 'err');
          return;
        }
        r.humanCategory = categorySelect.value;
        r.humanBed = Number(bedSelect.value);
      }
      const targetCategory = approve ? r.humanCategory : r.suggestedCategory;
      const targetBed = approve ? r.humanBed : r.suggestedBed;
      const msg = approve
        ? `Approve ${esc(p.name)} for <strong>${esc(CATEGORIES[targetCategory].label)}, Bed ${targetBed}</strong>? The decision will be recorded in transfer history.`
        : `Reject the recommendation for <strong>${esc(p.name)}</strong>? The patient stays in the current bed.`;
      if (!(await confirmDialog(approve ? 'Confirm approval' : 'Confirm rejection', msg, approve ? 'Approve' : 'Reject', approve ? 'ok' : 'danger'))) return;
      try {
        await store.decide(r.id, b.dataset.act, approve ? { category: targetCategory, bed: targetBed } : null);
        toast(approve ? 'Transfer approved. Bed and records updated.' : 'Recommendation rejected.');
      } catch (err) {
        toast(err.message, 'err');
      }
    });
  });
}
