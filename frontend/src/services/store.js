import { CATEGORIES } from '../data/beds.js';
import { api } from './api.js';
import { getCurrentUser } from './auth.js';

const subs = new Set();

function emptyStats() {
  const byCat = Object.fromEntries(
    Object.keys(CATEGORIES).map((category) => [
      category,
      { total: 0, Available: 0, Occupied: 0, Reserved: 0, Maintenance: 0, Retired: 0 },
    ])
  );
  return {
    total: 0,
    available: 0,
    occupied: 0,
    reserved: 0,
    maintenance: 0,
    retired: 0,
    candidates: 0,
    admitted: 0,
    discharged: 0,
    pending: 0,
    byCat,
  };
}

function emptyState() {
  return {
    beds: [],
    patients: [],
    recs: [],
    history: [],
    escalations: [],
    activity: [],
    dashboardStats: emptyStats(),
    ai: { status: 'unavailable' },
    loading: false,
    loaded: false,
    error: null,
  };
}

let state = emptyState();
let aiPollTimer = null;
let aiPollAttempts = 0;
const emit = () => subs.forEach((fn) => fn());

function stopAiPolling() {
  if (aiPollTimer) {
    clearTimeout(aiPollTimer);
    aiPollTimer = null;
  }
}

function scheduleAiPolling(storeApi) {
  stopAiPolling();
  if (state.ai?.status === 'loading' && getCurrentUser() && aiPollAttempts < 6) {
    aiPollAttempts += 1;
    aiPollTimer = setTimeout(() => {
      storeApi.refresh().catch(() => {});
    }, 2500);
  } else if (state.ai?.status !== 'loading') {
    aiPollAttempts = 0;
  }
}

function upsertPatientRecord(patient) {
  const idx = state.patients.findIndex((p) => p.id === patient.id);
  if (idx >= 0) {
    state.patients[idx] = { ...state.patients[idx], ...patient };
  } else {
    state.patients.unshift(patient);
  }
}

export const store = {
  ui: { globalSearch: '' },
  get state() {
    return state;
  },
  subscribe(fn) {
    subs.add(fn);
    return () => subs.delete(fn);
  },

  clear() {
    stopAiPolling();
    aiPollAttempts = 0;
    state = emptyState();
    emit();
  },

  async init() {
    if (!getCurrentUser()) {
      this.clear();
      return;
    }
    await this.refresh();
  },

  async refresh() {
    if (!getCurrentUser()) {
      this.clear();
      return;
    }

    stopAiPolling();
    state.loading = true;
    state.error = null;
    emit();

    try {
      const [dashRes, patientsRes, bedsRes, recsRes, transfersRes, escRes] = await Promise.all([
        api.get('/dashboard'),
        api.get('/patients?limit=200'),
        api.get('/beds?limit=500'),
        api.get('/recommendations?limit=200'),
        api.get('/transfers?limit=200'),
        api.get('/escalations?limit=50'),
      ]);

      const prevObservationsById = new Map(
        state.patients
          .filter((p) => Array.isArray(p.observations))
          .map((p) => [p.id, p.observations])
      );

      const patients = (patientsRes.data?.items || []).map((p) => ({
        ...p,
        observations: Array.isArray(p.observations)
          ? p.observations
          : prevObservationsById.get(p.id) || [],
      }));

      state = {
        beds: bedsRes.data?.items || [],
        patients,
        recs: recsRes.data?.items || [],
        history: transfersRes.data?.items || [],
        escalations: escRes.data?.items || [],
        activity: dashRes.data?.recentActivity || [],
        dashboardStats: dashRes.data?.stats || emptyStats(),
        ai: dashRes.data?.ai || { status: 'unavailable' },
        loading: false,
        loaded: true,
        error: null,
      };
      scheduleAiPolling(this);
    } catch (err) {
      state.loading = false;
      state.error = err?.message || 'Failed to load hospital records from backend.';
    }

    emit();
  },

  patient: (id) => state.patients.find((p) => p.id === id),
  bed: (no) => state.beds.find((b) => b.no === Number(no)),

  stats() {
    return state.dashboardStats || emptyStats();
  },

  async loadPatient(id) {
    const res = await api.get(`/patients/${encodeURIComponent(id)}`);
    const patient = res.data.patient;
    upsertPatientRecord(patient);
    emit();
    return patient;
  },

  // Registration saves promptly to MongoDB and never waits for AI.
  async registerPatient(data) {
    const res = await api.post('/patients', data);
    const patient = res.data.patient;
    aiPollAttempts = 0;
    upsertPatientRecord(patient);
    emit();
    this.refresh().catch(() => {});
    return patient;
  },

  async loadRecommendation(id) {
    const res = await api.get(`/recommendations/${encodeURIComponent(id)}`);
    return res.data.recommendation;
  },

  async retryAiReview(patientId = null) {
    const path = patientId
      ? `/recommendations/patients/${encodeURIComponent(patientId)}/retry`
      : '/recommendations/retry';
    const res = await api.post(path, {});
    aiPollAttempts = 0;
    await this.refresh();
    return res.data;
  },

  async addObservation(pid, observation) {
    const res = await api.post(`/patients/${encodeURIComponent(pid)}/observations`, observation);
    await this.refresh();
    if (res.data?.patient) {
      upsertPatientRecord(res.data.patient);
      emit();
    }
    return res.data;
  },

  async dischargePatient(pid) {
    const res = await api.post(`/patients/${encodeURIComponent(pid)}/discharge`, {});
    await this.refresh();
    return res.data.patient;
  },

  async addBed({ category, no, status = 'Available' }) {
    const payload = {
      category,
      status,
      ...(no ? { no: Number(no) } : {}),
    };
    const res = await api.post('/beds', payload);
    await this.refresh();
    return res.data.bed;
  },

  async setBedStatus(no, status) {
    const res = await api.patch(`/beds/${Number(no)}/status`, { status });
    await this.refresh();
    return res.data.bed;
  },

  async logEscalation(input) {
    const payload =
      typeof input === 'string'
        ? { note: input }
        : {
            note: input.note,
            contacted: input.contacted || '',
            ...(input.patientId ? { patientId: input.patientId } : {}),
          };
    const res = await api.post('/escalations', payload);
    await this.refresh();
    return res.data.escalation;
  },

  async decide(recId, action, humanChoice = null) {
    const payload =
      action === 'approve' && humanChoice
        ? { action, category: humanChoice.category, bed: Number(humanChoice.bed) }
        : { action };
    const res = await api.post(`/recommendations/${encodeURIComponent(recId)}/decide`, payload);
    await this.refresh();
    return res.data;
  },
};
