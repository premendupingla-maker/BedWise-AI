import { loadConfig } from '../../src/config/env.js';
import { BED_CATEGORIES, BED_STATUSES } from '../../src/config/constants.js';
import {
  Activity,
  Bed,
  Escalation,
  Observation,
  Patient,
  Recommendation,
  TransferHistory,
  User,
} from '../../src/models/index.js';

export function createTestConfig(overrides = {}) {
  return loadConfig({
    NODE_ENV: 'test',
    PORT: '4000',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/bedwise_ai_test',
    CORS_ORIGIN: 'http://localhost:5173',
    JWT_SECRET: 'test-jwt-secret-key-at-least-32-chars-long',
    JWT_EXPIRES_IN: '1h',
    BCRYPT_SALT_ROUNDS: '4',
    AUTH_RATE_LIMIT_WINDOW_MS: '60000',
    AUTH_RATE_LIMIT_MAX: '50',
    EMAIL_PROVIDER: 'none',
    ...overrides,
  });
}

export function createInMemoryUserRepo() {
  const users = [];

  return {
    async findDuplicate({ email, usernameNormalized }) {
      return (
        users.find(
          (u) => u.email === email || u.usernameNormalized === usernameNormalized
        ) || null
      );
    },

    async findByIdentifierForAuth(identifierNormalized) {
      return (
        users.find(
          (u) =>
            u.email === identifierNormalized ||
            u.usernameNormalized === identifierNormalized
        ) || null
      );
    },

    async findByEmailForReset(emailNormalized) {
      return users.find((u) => u.email === emailNormalized && u.isActive) || null;
    },

    async findByValidResetTokenHash(tokenHash, now = new Date()) {
      return (
        users.find(
          (u) =>
            u.passwordResetTokenHash === tokenHash &&
            u.passwordResetExpiresAt &&
            u.passwordResetExpiresAt > now &&
            u.isActive
        ) || null
      );
    },

    async findByIdForAuth(id) {
      return users.find((u) => String(u._id) === String(id)) || null;
    },

    async createUser(userData) {
      const user = new User(userData);
      await user.validate();

      const duplicate = await this.findDuplicate({
        email: user.email,
        usernameNormalized: user.usernameNormalized,
      });
      if (duplicate) {
        const err = new Error('Duplicate key');
        err.code = 11000;
        throw err;
      }

      user.createdAt = new Date();
      user.updatedAt = new Date();
      users.push(user);
      return user;
    },

    async saveUser(user) {
      await user.validate();
      user.updatedAt = new Date();
      return user;
    },

    _all() {
      return users;
    },
  };
}

export function extractCookies(setCookieHeaders = []) {
  const cookies = {};
  for (const header of setCookieHeaders) {
    const [pair] = header.split(';');
    const eqIndex = pair.indexOf('=');
    if (eqIndex > 0) {
      const name = pair.slice(0, eqIndex).trim();
      const value = pair.slice(eqIndex + 1).trim();
      cookies[name] = value;
    }
  }
  return cookies;
}

export function toCookieHeader(cookies) {
  return Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
}

export function createInMemoryHospitalRepo() {
  const sequences = new Map();
  const patients = [];
  const observations = [];
  const beds = [];
  const escalations = [];
  const activities = [];
  const transfers = [];
  const recommendations = [];

  return {
    async nextSequence(name) {
      const next = (sequences.get(name) || 0) + 1;
      sequences.set(name, next);
      return next;
    },

    async createPatient(data) {
      const doc = new Patient(data);
      await doc.validate();
      if (patients.some((p) => p.id === doc.id)) {
        const err = new Error('Duplicate patient ID');
        err.code = 11000;
        throw err;
      }
      doc.registeredAt = new Date();
      doc.updatedAt = new Date();
      const json = doc.toJSON();
      patients.push(json);
      return json;
    },

    async listPatients({ q = '', type = '', page = 1, limit = 50 }) {
      const qLower = q.trim().toLowerCase();
      const filtered = [...patients]
        .sort((a, b) => new Date(b.registeredAt) - new Date(a.registeredAt))
        .filter((p) => {
          if (type && p.type !== type) return false;
          if (!qLower) return true;
          return `${p.id} ${p.name} ${p.bed ?? ''} ${p.problem}`
            .toLowerCase()
            .includes(qLower);
        });
      const skip = (page - 1) * limit;
      return {
        items: filtered.slice(skip, skip + limit),
        pagination: {
          page,
          limit,
          total: filtered.length,
          totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
        },
      };
    },

    async findPatientById(patientId) {
      const p = patients.find((item) => item.id === patientId);
      return p ? structuredClone(p) : null;
    },

    async updatePatientById(patientId, updates) {
      const idx = patients.findIndex((item) => item.id === patientId);
      if (idx < 0) return null;
      const merged = { ...patients[idx], ...updates, updatedAt: new Date() };
      const doc = new Patient(merged);
      await doc.validate();
      patients[idx] = { ...merged };
      return structuredClone(patients[idx]);
    },

    async dischargeAdmittedPatient(patientId) {
      const idx = patients.findIndex(
        (item) => item.id === patientId && item.type === 'admitted'
      );
      if (idx < 0) return null;
      patients[idx] = {
        ...patients[idx],
        type: 'discharged',
        bed: null,
        bedRef: null,
        updatedAt: new Date(),
      };
      return structuredClone(patients[idx]);
    },

    async listObservationsByPatientId(patientId, { order = 'asc' } = {}) {
      const list = observations
        .filter((o) => o.patientId === patientId)
        .sort((a, b) =>
          order === 'desc'
            ? new Date(b.at) - new Date(a.at)
            : new Date(a.at) - new Date(b.at)
        );
      return structuredClone(list);
    },

    async createObservation(data) {
      const doc = new Observation(data);
      await doc.validate();
      const json = doc.toJSON();
      observations.push(json);
      return structuredClone(json);
    },

    async listBeds({ q = '', category = '', status = '', page = 1, limit = 200 }) {
      const qLower = q.trim().toLowerCase();
      const filtered = [...beds]
        .map((b) => {
          const patient = b.patientId
            ? patients.find((p) => p.id === b.patientId)
            : null;
          return { ...b, patientName: patient?.name || null };
        })
        .sort((a, b) => a.no - b.no)
        .filter((b) => {
          if (category && b.category !== category) return false;
          if (status && b.status !== status) return false;
          if (!qLower) return true;
          return `${b.no} ${b.patientId || ''} ${b.patientName || ''}`
            .toLowerCase()
            .includes(qLower);
        });
      const skip = (page - 1) * limit;
      return {
        items: filtered.slice(skip, skip + limit),
        pagination: {
          page,
          limit,
          total: filtered.length,
          totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
        },
      };
    },

    async findBedByNo(no) {
      const b = beds.find((item) => item.no === no);
      if (!b) return null;
      const patient = b.patientId ? patients.find((p) => p.id === b.patientId) : null;
      return { ...structuredClone(b), patientName: patient?.name || null };
    },

    async findMaxBedNo() {
      return beds.reduce((max, b) => Math.max(max, b.no), 0);
    },

    async createBed(data) {
      const doc = new Bed(data);
      await doc.validate();
      if (beds.some((b) => b.no === doc.no)) {
        const err = new Error('Duplicate bed');
        err.code = 11000;
        throw err;
      }
      const json = doc.toJSON();
      beds.push(json);
      return structuredClone(json);
    },

    async updateUnoccupiedBedStatus(no, status) {
      const idx = beds.findIndex(
        (b) =>
          b.no === no &&
          b.status !== 'Occupied' &&
          b.patientRef === null &&
          b.patientId === null
      );
      if (idx < 0) return null;
      beds[idx] = { ...beds[idx], status, updatedAt: new Date() };
      return structuredClone(beds[idx]);
    },

    async claimAvailableBed(no, { category, patientRef, patientId }) {
      const idx = beds.findIndex(
        (b) =>
          b.no === no &&
          (!category || b.category === category) &&
          b.status === 'Available' &&
          b.patientRef === null &&
          b.patientId === null
      );
      if (idx < 0) return null;
      beds[idx] = {
        ...beds[idx],
        status: 'Occupied',
        patientRef: String(patientRef),
        patientId,
        updatedAt: new Date(),
      };
      return structuredClone(beds[idx]);
    },

    async releaseBedFromPatient(no, patientId) {
      const idx = beds.findIndex((b) => b.no === no && b.patientId === patientId);
      if (idx < 0) return null;
      beds[idx] = {
        ...beds[idx],
        status: 'Available',
        patientRef: null,
        patientId: null,
        updatedAt: new Date(),
      };
      return structuredClone(beds[idx]);
    },

    async createEscalation(data) {
      const doc = new Escalation(data);
      await doc.validate();
      const json = doc.toJSON();
      escalations.push(json);
      return structuredClone(json);
    },

    async listEscalations({ page = 1, limit = 50 }) {
      const sorted = [...escalations].sort((a, b) => new Date(b.at) - new Date(a.at));
      const skip = (page - 1) * limit;
      return {
        items: sorted.slice(skip, skip + limit),
        pagination: {
          page,
          limit,
          total: sorted.length,
          totalPages: Math.max(1, Math.ceil(sorted.length / limit)),
        },
      };
    },

    async createActivity(data) {
      const doc = new Activity(data);
      await doc.validate();
      const json = doc.toJSON();
      activities.push(json);
      return structuredClone(json);
    },

    async listActivities({ page = 1, limit = 30 }) {
      const sorted = [...activities].sort((a, b) => new Date(b.at) - new Date(a.at));
      const skip = (page - 1) * limit;
      return {
        items: sorted.slice(skip, skip + limit),
        pagination: {
          page,
          limit,
          total: sorted.length,
          totalPages: Math.max(1, Math.ceil(sorted.length / limit)),
        },
      };
    },

    async createTransfer(data) {
      const doc = new TransferHistory(data);
      await doc.validate();
      const json = doc.toJSON();
      transfers.push(json);
      return structuredClone(json);
    },

    async listTransfers({ q = '', outcome = '', page = 1, limit = 50 }) {
      const qLower = q.trim().toLowerCase();
      const filtered = [...transfers]
        .sort((a, b) => new Date(b.at) - new Date(a.at))
        .filter((t) => {
          if (outcome && t.outcome !== outcome) return false;
          if (!qLower) return true;
          return `${t.name} ${t.patientId} ${t.from} ${t.to}`
            .toLowerCase()
            .includes(qLower);
        });
      const skip = (page - 1) * limit;
      return {
        items: filtered.slice(skip, skip + limit),
        pagination: {
          page,
          limit,
          total: filtered.length,
          totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
        },
      };
    },

    async listRecommendations({ q = '', patientType = '', status = '', page = 1, limit = 50 }) {
      const qLower = q.trim().toLowerCase();
      const filtered = recommendations
        .map((r) => {
          const patient = patients.find((p) => p.id === r.patientId);
          return { ...r, patientName: patient?.name || '' };
        })
        .filter((r) => {
          if (patientType && r.patientType !== patientType) return false;
          if (status && r.status !== status) return false;
          if (!qLower) return true;
          return `${r.patientName} ${r.patientId} ${r.fromBed ?? ''} ${r.suggestedBed ?? ''}`
            .toLowerCase()
            .includes(qLower);
        });
      const skip = (page - 1) * limit;
      return {
        items: filtered.slice(skip, skip + limit),
        pagination: {
          page,
          limit,
          total: filtered.length,
          totalPages: Math.max(1, Math.ceil(filtered.length / limit)),
        },
      };
    },

    async findRecommendationById(id) {
      const r = recommendations.find((item) => item.id === id);
      if (!r) return null;
      const patient = patients.find((p) => p.id === r.patientId);
      return { ...structuredClone(r), patientName: patient?.name || '' };
    },

    async findRecommendationByPatientAndVersion(patientId, reviewVersion) {
      const r = recommendations.find(
        (item) => item.patientId === patientId && item.reviewVersion === reviewVersion
      );
      return r ? structuredClone(r) : null;
    },

    async findPendingRecommendationByPatientId(patientId) {
      const r = recommendations.find(
        (item) => item.patientId === patientId && item.status === 'Pending'
      );
      return r ? structuredClone(r) : null;
    },

    async createRecommendation(data) {
      const doc = new Recommendation(data);
      await doc.validate();
      if (
        recommendations.some(
          (r) =>
            r.id === doc.id ||
            (r.patientId === doc.patientId && r.reviewVersion === doc.reviewVersion)
        )
      ) {
        const err = new Error('Duplicate recommendation');
        err.code = 11000;
        throw err;
      }
      const json = doc.toJSON();
      recommendations.push(json);
      return structuredClone(json);
    },

    async updatePatientAiStatus(patientId, { aiReviewStatus, aiReviewError, aiReviewUpdatedAt }) {
      const idx = patients.findIndex((item) => item.id === patientId);
      if (idx < 0) return null;
      patients[idx] = {
        ...patients[idx],
        aiReviewStatus,
        aiReviewError: aiReviewError ?? '',
        aiReviewUpdatedAt: aiReviewUpdatedAt ?? new Date(),
      };
      return structuredClone(patients[idx]);
    },

    async claimPatientForAiRetry(patientId) {
      const idx = patients.findIndex(
        (item) =>
          item.id === patientId &&
          item.aiReviewStatus !== 'pending' &&
          item.type !== 'discharged'
      );
      if (idx < 0) return null;
      patients[idx] = {
        ...patients[idx],
        reviewVersion: (patients[idx].reviewVersion || 1) + 1,
        aiReviewStatus: 'pending',
        aiReviewError: '',
        aiReviewUpdatedAt: new Date(),
      };
      return structuredClone(patients[idx]);
    },

    async findPatientsNeedingAiRetry({ limit = 5 } = {}) {
      const pendingPatientIds = new Set(
        recommendations.filter((r) => r.status === 'Pending').map((r) => r.patientId)
      );
      return structuredClone(
        patients
          .filter(
            (p) =>
              p.type !== 'discharged' &&
              ['failed', 'idle', 'unavailable'].includes(p.aiReviewStatus) &&
              !pendingPatientIds.has(p.id)
          )
          .slice(0, limit)
      );
    },

    async getAiReviewSummary() {
      const active = patients.filter((p) => p.type !== 'discharged');
      const pendingCount = active.filter((p) => p.aiReviewStatus === 'pending').length;
      const failed = active.filter((p) => p.aiReviewStatus === 'failed');
      failed.sort((a, b) => new Date(b.aiReviewUpdatedAt) - new Date(a.aiReviewUpdatedAt));
      return {
        pendingCount,
        failedCount: failed.length,
        latestError: failed[0]?.aiReviewError || '',
      };
    },

    async claimPendingRecommendation(id, updates) {
      const idx = recommendations.findIndex((r) => r.id === id && r.status === 'Pending');
      if (idx < 0) return null;
      recommendations[idx] = { ...recommendations[idx], ...updates, updatedAt: new Date() };
      return structuredClone(recommendations[idx]);
    },

    async restorePendingRecommendation(id) {
      const idx = recommendations.findIndex((r) => r.id === id);
      if (idx < 0) return null;
      recommendations[idx] = {
        ...recommendations[idx],
        status: 'Pending',
        humanCategory: null,
        humanBed: null,
        humanBedRef: null,
        approvedBy: null,
        decidedBy: null,
        decisionNote: '',
        decidedAt: null,
      };
      return structuredClone(recommendations[idx]);
    },

    async getDashboardCounts() {
      const byCat = Object.fromEntries(
        BED_CATEGORIES.map((category) => [
          category,
          { total: 0, Available: 0, Occupied: 0, Reserved: 0, Maintenance: 0, Retired: 0 },
        ])
      );
      const statusCounts = Object.fromEntries(BED_STATUSES.map((s) => [s, 0]));
      for (const b of beds) {
        byCat[b.category].total += 1;
        byCat[b.category][b.status] += 1;
        statusCounts[b.status] += 1;
      }

      const recentActivity = [...activities]
        .sort((a, b) => new Date(b.at) - new Date(a.at))
        .slice(0, 10);

      const pendingRecs = recommendations.filter((r) => r.status === 'Pending');

      return {
        stats: {
          total: beds.length,
          available: statusCounts.Available,
          occupied: statusCounts.Occupied,
          reserved: statusCounts.Reserved,
          maintenance: statusCounts.Maintenance,
          retired: statusCounts.Retired,
          candidates: patients.filter((p) => p.type === 'candidate').length,
          admitted: patients.filter((p) => p.type === 'admitted').length,
          discharged: patients.filter((p) => p.type === 'discharged').length,
          pending: pendingRecs.length,
          byCat,
        },
        recentActivity: structuredClone(recentActivity),
        pendingRecommendations: structuredClone(pendingRecs.slice(0, 5)),
      };
    },

    // Test-only seed helper for pending recommendation fixtures
    async _seedRecommendation(data) {
      const doc = new Recommendation(data);
      await doc.validate();
      const json = doc.toJSON();
      recommendations.push(json);
      return structuredClone(json);
    },
  };
}
