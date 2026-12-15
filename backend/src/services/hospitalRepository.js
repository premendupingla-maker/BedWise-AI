import { BED_CATEGORIES, BED_STATUSES } from '../config/constants.js';
import {
  Activity,
  Bed,
  Escalation,
  Observation,
  Patient,
  Recommendation,
  TransferHistory,
  getNextSequence,
} from '../models/index.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildSearchRegex(q) {
  const trimmed = String(q || '').trim();
  return trimmed ? new RegExp(escapeRegex(trimmed), 'i') : null;
}

export function createMongooseHospitalRepository() {
  return {
    async nextSequence(counterName, session = null) {
      return getNextSequence(counterName, session);
    },

    async createPatient(data, session = null) {
      const patient = new Patient(data);
      await patient.save(session ? { session } : undefined);
      return patient.toJSON();
    },

    async listPatients({ q = '', type = '', page = 1, limit = 50 }) {
      const filter = {};
      if (type) {
        filter.type = type;
      }

      const regex = buildSearchRegex(q);
      if (regex) {
        const num = Number(q.trim());
        const or = [{ id: regex }, { name: regex }, { problem: regex }];
        if (Number.isInteger(num) && num >= 1) {
          or.push({ bed: num });
        }
        filter.$or = or;
      }

      const skip = (page - 1) * limit;
      const [docs, total] = await Promise.all([
        Patient.find(filter).sort({ registeredAt: -1 }).skip(skip).limit(limit),
        Patient.countDocuments(filter),
      ]);

      return {
        items: docs.map((doc) => doc.toJSON()),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      };
    },

    async findPatientById(patientId, session = null) {
      const query = Patient.findOne({ id: patientId });
      if (session) query.session(session);
      const doc = await query;
      return doc ? doc.toJSON() : null;
    },

    async findPatientDocById(patientId, session = null) {
      const query = Patient.findOne({ id: patientId });
      if (session) query.session(session);
      return query;
    },

    async updatePatientById(patientId, updates, session = null) {
      const doc = await Patient.findOneAndUpdate(
        { id: patientId },
        { $set: updates },
        { new: true, runValidators: true, ...(session ? { session } : {}) }
      );
      return doc ? doc.toJSON() : null;
    },

    async dischargeAdmittedPatient(patientId, session = null) {
      const doc = await Patient.findOneAndUpdate(
        { id: patientId, type: 'admitted' },
        { $set: { type: 'discharged', bed: null, bedRef: null } },
        { new: true, runValidators: true, ...(session ? { session } : {}) }
      );
      return doc ? doc.toJSON() : null;
    },

    async listObservationsByPatientId(patientId, { order = 'asc' } = {}) {
      const sortDir = order === 'desc' ? -1 : 1;
      const docs = await Observation.find({ patientId }).sort({ at: sortDir, createdAt: sortDir });
      return docs.map((doc) => doc.toJSON());
    },

    async createObservation(data, session = null) {
      const obs = new Observation(data);
      await obs.save(session ? { session } : undefined);
      return obs.toJSON();
    },

    async listBeds({ q = '', category = '', status = '', page = 1, limit = 200 }) {
      const filter = { no: { $exists: true } };
      if (category) filter.category = category;
      if (status) filter.status = status;

      const docs = await Bed.find(filter)
        .populate('patientRef', 'id name problem')
        .sort({ no: 1 });

      const mapped = docs.map((doc) => {
        const json = doc.toJSON();
        const patientName =
          doc.patientRef && typeof doc.patientRef === 'object' ? doc.patientRef.name : null;
        return {
          ...json,
          patientRef: doc.patientRef?._id ? String(doc.patientRef._id) : json.patientRef,
          patientName,
          patientProblem: doc.patientRef?.problem || '',
        };
      });

      const qLower = String(q || '').trim().toLowerCase();
      const filtered = qLower
        ? mapped.filter((bed) =>
            `${bed.no} ${bed.patientId || ''} ${bed.patientName || ''}`
              .toLowerCase()
              .includes(qLower)
          )
        : mapped;

      const total = filtered.length;
      const skip = (page - 1) * limit;
      const items = filtered.slice(skip, skip + limit);

      return {
        items,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      };
    },

    async findBedByNo(no, session = null) {
      const query = Bed.findOne({ no }).populate('patientRef', 'id name');
      if (session) query.session(session);
      const doc = await query;
      if (!doc) return null;
      const json = doc.toJSON();
      return {
        ...json,
        patientRef: doc.patientRef?._id ? String(doc.patientRef._id) : json.patientRef,
        patientName:
          doc.patientRef && typeof doc.patientRef === 'object' ? doc.patientRef.name : null,
      };
    },

    async findMaxBedNo(session = null) {
      const query = Bed.findOne().sort({ no: -1 }).select('no').lean();
      if (session) query.session(session);
      const top = await query;
      return top?.no || 0;
    },

    async createBed(data, session = null) {
      const bed = new Bed({ ...data, bedNumber: data.no });
      await bed.save(session ? { session } : undefined);
      return bed.toJSON();
    },

    async updateUnoccupiedBedStatus(no, status, session = null) {
      const doc = await Bed.findOneAndUpdate(
        {
          no,
          status: { $ne: 'Occupied' },
          patientRef: null,
          patientId: null,
        },
        { $set: { status } },
        { new: true, runValidators: true, ...(session ? { session } : {}) }
      );
      return doc ? doc.toJSON() : null;
    },

    async claimAvailableBed(no, { category, patientRef, patientId }, session = null) {
      const filter = {
        no,
        status: 'Available',
        patientRef: null,
        patientId: null,
      };
      if (category) {
        filter.category = category;
      }

      const doc = await Bed.findOneAndUpdate(
        filter,
        {
          $set: {
            status: 'Occupied',
            patientRef,
            patientId,
          },
        },
        { new: true, runValidators: true, ...(session ? { session } : {}) }
      );
      return doc ? doc.toJSON() : null;
    },

    async releaseBedFromPatient(no, patientId, session = null) {
      const doc = await Bed.findOneAndUpdate(
        { no, patientId },
        {
          $set: {
            status: 'Available',
            patientRef: null,
            patientId: null,
          },
        },
        { new: true, runValidators: true, ...(session ? { session } : {}) }
      );
      return doc ? doc.toJSON() : null;
    },

    async createEscalation(data, session = null) {
      const escalation = new Escalation(data);
      await escalation.save(session ? { session } : undefined);
      return escalation.toJSON();
    },

    async listEscalations({ page = 1, limit = 50 }) {
      const skip = (page - 1) * limit;
      const [docs, total] = await Promise.all([
        Escalation.find().sort({ at: -1, createdAt: -1 }).skip(skip).limit(limit),
        Escalation.countDocuments(),
      ]);
      return {
        items: docs.map((doc) => doc.toJSON()),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      };
    },

    async createActivity(data, session = null) {
      const activity = new Activity(data);
      await activity.save(session ? { session } : undefined);
      return activity.toJSON();
    },

    async listActivities({ page = 1, limit = 30 }) {
      const skip = (page - 1) * limit;
      const [docs, total] = await Promise.all([
        Activity.find().sort({ at: -1, createdAt: -1 }).skip(skip).limit(limit),
        Activity.countDocuments(),
      ]);
      return {
        items: docs.map((doc) => doc.toJSON()),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      };
    },

    async createTransfer(data, session = null) {
      const transfer = new TransferHistory(data);
      await transfer.save(session ? { session } : undefined);
      return transfer.toJSON();
    },

    async listTransfers({ q = '', outcome = '', page = 1, limit = 50 }) {
      const filter = {};
      if (outcome) filter.outcome = outcome;
      const regex = buildSearchRegex(q);
      if (regex) {
        filter.$or = [
          { name: regex },
          { patientId: regex },
          { from: regex },
          { to: regex },
        ];
      }

      const skip = (page - 1) * limit;
      const [docs, total] = await Promise.all([
        TransferHistory.find(filter).sort({ at: -1, createdAt: -1 }).skip(skip).limit(limit),
        TransferHistory.countDocuments(filter),
      ]);

      return {
        items: docs.map((doc) => doc.toJSON()),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      };
    },

    async listRecommendations({ q = '', patientType = '', status = '', page = 1, limit = 50 }) {
      const filter = {};
      if (patientType) filter.patientType = patientType;
      if (status) filter.status = status;

      const docs = await Recommendation.find(filter)
        .populate('patientRef', 'id name type bed')
        .sort({ createdAt: -1 });

      const mapped = docs.map((doc) => {
        const json = doc.toJSON();
        const patientName =
          doc.patientRef && typeof doc.patientRef === 'object' ? doc.patientRef.name : '';
        return {
          ...json,
          patientRef: doc.patientRef?._id ? String(doc.patientRef._id) : json.patientRef,
          patientName,
        };
      });

      const qLower = String(q || '').trim().toLowerCase();
      const filtered = qLower
        ? mapped.filter((rec) =>
            `${rec.patientName || ''} ${rec.patientId} ${rec.fromBed ?? ''} ${rec.suggestedBed ?? ''}`
              .toLowerCase()
              .includes(qLower)
          )
        : mapped;

      const total = filtered.length;
      const skip = (page - 1) * limit;
      return {
        items: filtered.slice(skip, skip + limit),
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      };
    },

    async findRecommendationById(id, session = null) {
      const query = Recommendation.findOne({ id }).populate('patientRef', 'id name type bed');
      if (session) query.session(session);
      const doc = await query;
      if (!doc) return null;
      const json = doc.toJSON();
      return {
        ...json,
        patientRef: doc.patientRef?._id ? String(doc.patientRef._id) : json.patientRef,
        patientName:
          doc.patientRef && typeof doc.patientRef === 'object' ? doc.patientRef.name : '',
      };
    },

    async findRecommendationByPatientAndVersion(patientId, reviewVersion) {
      const doc = await Recommendation.findOne({ patientId, reviewVersion });
      return doc ? doc.toJSON() : null;
    },

    async findPendingRecommendationByPatientId(patientId) {
      const doc = await Recommendation.findOne({ patientId, status: 'Pending' });
      return doc ? doc.toJSON() : null;
    },

    async createRecommendation(data, session = null) {
      const rec = new Recommendation(data);
      await rec.save(session ? { session } : undefined);
      return rec.toJSON();
    },

    async updatePatientAiStatus(patientId, { aiReviewStatus, aiReviewError, aiReviewUpdatedAt }) {
      const doc = await Patient.findOneAndUpdate(
        { id: patientId },
        {
          $set: {
            aiReviewStatus,
            aiReviewError: aiReviewError ?? '',
            aiReviewUpdatedAt: aiReviewUpdatedAt ?? new Date(),
          },
        },
        { new: true }
      );
      return doc ? doc.toJSON() : null;
    },

    async claimPatientForAiRetry(patientId) {
      const doc = await Patient.findOneAndUpdate(
        {
          id: patientId,
          aiReviewStatus: { $ne: 'pending' },
          type: { $ne: 'discharged' },
        },
        {
          $inc: { reviewVersion: 1 },
          $set: {
            aiReviewStatus: 'pending',
            aiReviewError: '',
            aiReviewUpdatedAt: new Date(),
          },
        },
        { new: true }
      );
      return doc ? doc.toJSON() : null;
    },

    async findPatientsNeedingAiRetry({ limit = 5 } = {}) {
      const activePendingRecPatientIds = await Recommendation.distinct('patientId', {
        status: 'Pending',
      });
      const docs = await Patient.find({
        type: { $ne: 'discharged' },
        aiReviewStatus: { $in: ['failed', 'idle', 'unavailable'] },
        id: { $nin: activePendingRecPatientIds },
      })
        .sort({ registeredAt: -1 })
        .limit(limit);
      return docs.map((doc) => doc.toJSON());
    },

    async getAiReviewSummary() {
      const [pendingCount, failedCount, latestFailed] = await Promise.all([
        Patient.countDocuments({ aiReviewStatus: 'pending', type: { $ne: 'discharged' } }),
        Patient.countDocuments({ aiReviewStatus: 'failed', type: { $ne: 'discharged' } }),
        Patient.findOne({ aiReviewStatus: 'failed', type: { $ne: 'discharged' } })
          .sort({ aiReviewUpdatedAt: -1 })
          .select('aiReviewError')
          .lean(),
      ]);
      return {
        pendingCount,
        failedCount,
        latestError: latestFailed?.aiReviewError || '',
      };
    },

    async claimPendingRecommendation(id, updates, session = null) {
      const doc = await Recommendation.findOneAndUpdate(
        { id, status: 'Pending' },
        { $set: updates },
        { new: true, runValidators: true, ...(session ? { session } : {}) }
      );
      return doc ? doc.toJSON() : null;
    },

    async restorePendingRecommendation(id, session = null) {
      const doc = await Recommendation.findOneAndUpdate(
        { id },
        {
          $set: {
            status: 'Pending',
            humanCategory: null,
            humanBed: null,
            humanBedRef: null,
            approvedBy: null,
            decidedBy: null,
            decisionNote: '',
            decidedAt: null,
          },
        },
        { new: true, ...(session ? { session } : {}) }
      );
      return doc ? doc.toJSON() : null;
    },

    async getDashboardCounts() {
      const [bedAgg, patientAgg, pendingRecs, recentActivityDocs, pendingRecDocs] =
        await Promise.all([
          Bed.aggregate([
            { $match: { no: { $exists: true } } },
            {
              $group: {
                _id: { category: '$category', status: '$status' },
                count: { $sum: 1 },
              },
            },
          ]),
          Patient.aggregate([
            {
              $group: {
                _id: '$type',
                count: { $sum: 1 },
              },
            },
          ]),
          Recommendation.countDocuments({ status: 'Pending' }),
          Activity.find().sort({ at: -1, createdAt: -1 }).limit(10),
          Recommendation.find({ status: 'Pending' })
            .populate('patientRef', 'id name')
            .sort({ createdAt: -1 })
            .limit(5),
        ]);

      const byCat = Object.fromEntries(
        BED_CATEGORIES.map((category) => [
          category,
          {
            total: 0,
            Available: 0,
            Occupied: 0,
            Reserved: 0,
            Maintenance: 0,
            Retired: 0,
          },
        ])
      );

      const statusTotals = Object.fromEntries(BED_STATUSES.map((s) => [s, 0]));
      let totalBeds = 0;

      for (const row of bedAgg) {
        const category = row._id?.category;
        const status = row._id?.status;
        const count = row.count || 0;
        if (byCat[category] && statusTotals[status] !== undefined) {
          byCat[category].total += count;
          byCat[category][status] += count;
          statusTotals[status] += count;
          totalBeds += count;
        }
      }

      const patientCounts = { candidate: 0, admitted: 0, discharged: 0 };
      for (const row of patientAgg) {
        if (patientCounts[row._id] !== undefined) {
          patientCounts[row._id] = row.count || 0;
        }
      }

      return {
        stats: {
          total: totalBeds,
          available: statusTotals.Available,
          occupied: statusTotals.Occupied,
          reserved: statusTotals.Reserved,
          maintenance: statusTotals.Maintenance,
          retired: statusTotals.Retired,
          candidates: patientCounts.candidate,
          admitted: patientCounts.admitted,
          discharged: patientCounts.discharged,
          pending: pendingRecs,
          byCat,
        },
        recentActivity: recentActivityDocs.map((doc) => doc.toJSON()),
        pendingRecommendations: pendingRecDocs.map((doc) => {
          const json = doc.toJSON();
          return {
            ...json,
            patientRef: doc.patientRef?._id ? String(doc.patientRef._id) : json.patientRef,
            patientName:
              doc.patientRef && typeof doc.patientRef === 'object' ? doc.patientRef.name : '',
          };
        }),
      };
    },
  };
}
