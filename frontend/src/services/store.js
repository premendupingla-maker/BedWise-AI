// Current records are entered by staff and persisted locally until the backend is connected.
import { CATEGORIES, BED_STATUSES } from '../data/beds.js';
import { getCurrentUser } from './auth.js';

const KEY = 'bedwise-current-v2';
const LEGACY_KEY = 'bedwise-demo-v1';
const subs = new Set();
let state;

const emptyState = () => ({ beds: [], patients: [], recs: [], history: [], escalations: [], activity: [],
  nextPatient: 1, nextRec: 1, nextHist: 1, ai: { status: 'unavailable' } });
const load = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(saved?.beds) && Array.isArray(saved?.patients) ? saved : null;
  } catch { return null; }
};
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage unavailable */ } };
const emit = () => subs.forEach((f) => f());
const log = (text) => { state.activity.unshift({ at: new Date().toISOString(), text }); state.activity.length = Math.min(state.activity.length, 30); };
const currentStaff = () => {
  const user = getCurrentUser();
  return user ? `${user.name} (${user.role})` : 'Staff member';
};

export const store = {
  ui: { globalSearch: '' },
  get state() { return state; },
  subscribe(f) { subs.add(f); return () => subs.delete(f); },
  init() {
    try { localStorage.removeItem(LEGACY_KEY); } catch { /* ignore */ }
    state = load() || emptyState();
    state.ai = { status: 'unavailable' };
    save();
  },
  patient: (id) => state.patients.find((p) => p.id === id),
  bed: (no) => state.beds.find((b) => b.no === Number(no)),

  stats() {
    const c = (s) => state.beds.filter((b) => b.status === s).length;
    const byCat = Object.fromEntries(Object.keys(CATEGORIES).map((category) => [category, {
      total: 0, Available: 0, Occupied: 0, Reserved: 0, Maintenance: 0, Retired: 0,
    }]));
    state.beds.forEach((b) => {
      const x = (byCat[b.category] ||= { total: 0, Available: 0, Occupied: 0, Reserved: 0, Maintenance: 0, Retired: 0 });
      x.total++; x[b.status]++;
    });
    return { total: state.beds.length, available: c('Available'), occupied: c('Occupied'), reserved: c('Reserved'), maintenance: c('Maintenance'),
      retired: c('Retired'), candidates: state.patients.filter((p) => p.type === 'candidate').length,
      admitted: state.patients.filter((p) => p.type === 'admitted').length, pending: state.recs.filter((r) => r.status === 'Pending').length, byCat };
  },

  // Registration never waits for AI: the patient is saved first, AI runs in the background.
  registerPatient(d) {
    const p = { id: `P-${state.nextPatient++}`, type: 'candidate', bed: null, registeredAt: new Date().toISOString(), updatedAt: new Date().toISOString(), observations: [], ...d };
    state.patients.unshift(p);
    log(`New candidate registered: ${p.name} (${p.id})`);
    save(); emit();
    return p;
  },

  addObservation(pid, o) {
    const p = this.patient(pid);
    const entry = { id: `O-${Date.now()}`, at: new Date().toISOString(), by: currentStaff(), note: o.note, trend: o.trend || '', vitals: o.vitals, careReq: o.careReq };
    p.observations.push(entry); // previous records are never overwritten
    Object.entries(o.vitals).forEach(([k, v]) => { if (v !== '') p.vitals[k] = v; });
    p.careReq = o.careReq;
    p.updatedAt = entry.at;
    log(`Daily observation saved for ${p.name}`);
    save(); emit();
  },

  setBedStatus(no, status) {
    const b = this.bed(no);
    if (b.status === 'Occupied' && b.patientId) throw new Error('Occupied beds linked to a patient must be changed through the patient record.');
    b.status = status;
    log(`Bed ${no} set to ${status}`);
    save(); emit();
  },

  logEscalation(note) { state.escalations.unshift({ at: new Date().toISOString(), note }); log('Manual emergency escalation logged'); save(); emit(); },

  // Human decisions are recorded separately from any future AI service.
  decide(recId, action, humanChoice = null) {
    const r = state.recs.find((x) => x.id === recId);
    const p = this.patient(r.patientId);
    const now = new Date().toISOString();
    const targetCategory = action === 'approve' && humanChoice ? humanChoice.category : r.suggestedCategory;
    const targetBed = action === 'approve' && humanChoice ? humanChoice.bed : r.suggestedBed;
    if (action === 'approve') {
      Object.assign(r, { humanCategory: targetCategory, humanBed: targetBed });
    }
    const entry = { id: `T-${state.nextHist++}`, recId, patientId: p.id, name: p.name, type: p.type, from: p.bed ? `Bed ${p.bed}` : 'New Admission',
      to: targetBed ? `Bed ${targetBed} (${targetCategory})` : targetCategory || '-', at: now, approver: currentStaff() };
    if (action === 'approve') {
      const nb = targetBed && this.bed(targetBed);
      if (!nb || nb.status !== 'Available') throw new Error('The selected bed is no longer available. Choose another available bed.');
      if (p.bed) Object.assign(this.bed(p.bed), { status: 'Available', patientId: null });
      Object.assign(nb, { status: 'Occupied', patientId: p.id });
      p.bed = nb.no; p.type = 'admitted'; p.updatedAt = now;
      Object.assign(r, { status: 'Approved' }); entry.outcome = 'Approved';
      log(`${p.name} moved to bed ${nb.no} (approved, demo)`);
    } else {
      Object.assign(r, { status: 'Rejected' }); entry.outcome = 'Rejected';
      log(`Recommendation for ${p.name} rejected (demo)`);
    }
    Object.assign(r, { approvedBy: APPROVER, decidedAt: now });
    state.history.unshift(entry);
    save(); emit();
  },

  addBed({ category, no, status = 'Available' }) {
    if (!CATEGORIES[category]) throw new Error('Please select a valid bed category.');
    if (!BED_STATUSES.includes(status)) throw new Error('Please select a valid bed status.');
    let bedNo = no ? Number(no) : null;
    if (!bedNo) {
      bedNo = Math.max(0, ...state.beds.map((bed) => bed.no)) + 1;
    }
    if (!Number.isInteger(bedNo) || bedNo < 1) throw new Error('Enter a valid bed number.');
    if (state.beds.some((b) => b.no === bedNo)) throw new Error(`Bed ${bedNo} already exists.`);
    state.beds.push({ no: bedNo, category, status, patientId: null });
    state.beds.sort((a, b) => a.no - b.no);
    log(`Bed ${bedNo} added (${CATEGORIES[category].label})`);
    save(); emit();
    return state.beds.find((b) => b.no === bedNo);
  },

  reset() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } state = emptyState(); save(); emit(); },
};
