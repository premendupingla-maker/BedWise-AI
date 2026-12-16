import { runWithOptionalTransaction } from '../db/transaction.js';
import { ApiError } from '../utils/ApiError.js';

function formatActor(user) {
  return `${user.name} (${user.role})`;
}

function mergeVitals(existing = {}, incoming = {}) {
  const merged = {
    hr: existing.hr ?? null,
    bp: existing.bp ?? '',
    spo2: existing.spo2 ?? null,
    temp: existing.temp ?? null,
    weight: existing.weight ?? null,
  };

  for (const key of ['hr', 'bp', 'spo2', 'temp', 'weight']) {
    const value = incoming[key];
    if (value !== undefined && value !== null && value !== '') {
      merged[key] = value;
    }
  }

  return merged;
}

export function createHospitalService({
  repo,
  withTransaction = runWithOptionalTransaction,
  recommendationService = null,
}) {
  return {
    async registerPatient(input, actorUser) {
      const patient = await withTransaction(async (session) => {
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const seq = await repo.nextSequence('patient', session);
          const id = `P-${seq}`;
          try {
            const created = await repo.createPatient(
              {
                patientId: `BEDWISE-${id}`,
                id,
                type: 'candidate',
                bed: null,
                bedRef: null,
                name: input.name,
                age: input.age,
                gender: input.gender,
                problem: input.problem,
                condition: input.condition,
                bloodGroup: input.bloodGroup ?? '',
                notes: input.notes ?? '',
                vitals: mergeVitals({}, input.vitals),
                careReq: input.careReq ?? [],
                createdBy: actorUser.id,
              },
              session
            );

            await repo.createActivity(
              {
                text: `New candidate registered: ${created.name} (${created.id})`,
                action: 'patient.register',
                entityType: 'patient',
                entityId: created.id,
                actorRef: actorUser.id,
                actor: formatActor(actorUser),
                at: new Date(),
              },
              session
            );

            return created;
          } catch (error) {
            if (error?.code === 11000 && attempt < 2) {
              continue;
            }
            throw error;
          }
        }
        throw new ApiError(409, 'PATIENT_ID_CONFLICT', 'Could not allocate unique patient ID.');
      });

      // Trigger AI advisory review after registration commits; never block or fail registration.
      recommendationService?.triggerBackgroundReview(patient.id, patient.reviewVersion || 1);

      return patient;
    },

    async listPatients(query) {
      return repo.listPatients(query);
    },

    async getPatientById(patientId) {
      const patient = await repo.findPatientById(patientId);
      if (!patient) {
        throw new ApiError(404, 'PATIENT_NOT_FOUND', `Patient ${patientId} was not found.`);
      }

      const observations = await repo.listObservationsByPatientId(patientId, { order: 'asc' });
      return {
        ...patient,
        observations,
      };
    },

    async updatePatient(patientId, input, actorUser) {
      const existing = await repo.findPatientById(patientId);
      if (!existing) {
        throw new ApiError(404, 'PATIENT_NOT_FOUND', `Patient ${patientId} was not found.`);
      }

      const updates = {};
      for (const field of [
        'name',
        'age',
        'gender',
        'problem',
        'condition',
        'bloodGroup',
        'notes',
        'careReq',
      ]) {
        if (input[field] !== undefined) {
          updates[field] = input[field];
        }
      }
      if (input.vitals !== undefined) {
        updates.vitals = mergeVitals(existing.vitals, input.vitals);
      }

      const updated = await repo.updatePatientById(patientId, updates);
      await repo.createActivity({
        text: `Patient record updated: ${updated.name} (${updated.id})`,
        action: 'patient.update',
        entityType: 'patient',
        entityId: updated.id,
        actorRef: actorUser.id,
        actor: formatActor(actorUser),
        at: new Date(),
      });

      const observations = await repo.listObservationsByPatientId(patientId, { order: 'asc' });
      return {
        ...updated,
        observations,
      };
    },

    async dischargePatient(patientId, actorUser) {
      return withTransaction(async (session) => {
        const existing = await repo.findPatientById(patientId, session);
        if (!existing) {
          throw new ApiError(404, 'PATIENT_NOT_FOUND', `Patient ${patientId} was not found.`);
        }
        if (existing.type !== 'admitted') {
          throw new ApiError(
            409,
            'PATIENT_NOT_ADMITTED',
            'Only admitted patients can be discharged.'
          );
        }

        const discharged = await repo.dischargeAdmittedPatient(patientId, session);
        if (!discharged) {
          throw new ApiError(
            409,
            'PATIENT_STATE_CONFLICT',
            'Patient admission status changed concurrently. Please refresh and retry.'
          );
        }

        if (existing.bed) {
          await repo.releaseBedFromPatient(existing.bed, existing.id, session);
        }

        await repo.createActivity(
          {
            text: `Patient discharged: ${discharged.name} (${discharged.id})`,
            action: 'patient.discharge',
            entityType: 'patient',
            entityId: discharged.id,
            actorRef: actorUser.id,
            actor: formatActor(actorUser),
            at: new Date(),
          },
          session
        );

        return discharged;
      });
    },

    async listObservations(patientId, { order = 'asc' } = {}) {
      const patient = await repo.findPatientById(patientId);
      if (!patient) {
        throw new ApiError(404, 'PATIENT_NOT_FOUND', `Patient ${patientId} was not found.`);
      }
      const observations = await repo.listObservationsByPatientId(patientId, { order });
      return { patientId, observations };
    },

    async addObservation(patientId, input, actorUser) {
      const result = await withTransaction(async (session) => {
        const patient = await repo.findPatientById(patientId, session);
        if (!patient) {
          throw new ApiError(404, 'PATIENT_NOT_FOUND', `Patient ${patientId} was not found.`);
        }
        if (patient.type !== 'admitted') {
          throw new ApiError(
            409,
            'PATIENT_NOT_ADMITTED',
            'Daily observations can only be recorded for admitted patients.'
          );
        }

        const now = new Date();
        const actor = formatActor(actorUser);
        const observation = await repo.createObservation(
          {
            patientRef: patient._id,
            patientId: patient.id,
            at: now,
            recordedBy: actorUser.id,
            by: actor,
            note: input.note,
            trend: input.trend ?? '',
            vitals: input.vitals ?? {},
            careReq: input.careReq ?? patient.careReq ?? [],
          },
          session
        );

        const nextVitals = mergeVitals(patient.vitals, input.vitals);
        const patientUpdates = {
          vitals: nextVitals,
          ...(input.careReq !== undefined ? { careReq: input.careReq } : {}),
        };

        const updatedPatient = await repo.updatePatientById(patientId, patientUpdates, session);

        await repo.createActivity(
          {
            text: `Daily observation saved for ${patient.name} (${patient.id})`,
            action: 'observation.create',
            entityType: 'observation',
            entityId: observation.id,
            actorRef: actorUser.id,
            actor: actor,
            at: now,
          },
          session
        );

        const observations = await repo.listObservationsByPatientId(patientId, { order: 'asc' });

        return {
          observation,
          patient: {
            ...updatedPatient,
            observations,
          },
        };
      });

      await recommendationService?.refreshPatientReview(patientId).catch(() => {});
      return result;
    },

    async listBeds(query) {
      return repo.listBeds(query);
    },

    async getBedByNo(no) {
      const bed = await repo.findBedByNo(no);
      if (!bed) {
        throw new ApiError(404, 'BED_NOT_FOUND', `Bed ${no} was not found.`);
      }
      return bed;
    },

    async addBed(input, actorUser) {
      const autoNumber = input.no === undefined;

      for (let attempt = 0; attempt < (autoNumber ? 3 : 1); attempt += 1) {
        const bedNo = autoNumber ? (await repo.findMaxBedNo()) + 1 : input.no;
        if (!autoNumber) {
          const existing = await repo.findBedByNo(bedNo);
          if (existing) {
            throw new ApiError(409, 'DUPLICATE_BED', `Bed ${bedNo} already exists.`);
          }
        }

        try {
          const bed = await repo.createBed({
            no: bedNo,
            category: input.category,
            status: input.status || 'Available',
            patientRef: null,
            patientId: null,
            notes: input.notes ?? '',
          });

          await repo.createActivity({
            text: `Bed ${bed.no} added (${bed.category}, ${bed.status})`,
            action: 'bed.create',
            entityType: 'bed',
            entityId: String(bed.no),
            actorRef: actorUser.id,
            actor: formatActor(actorUser),
            at: new Date(),
          });

          return bed;
        } catch (error) {
          if (error?.code === 11000) {
            if (autoNumber && attempt < 2) {
              continue;
            }
            throw new ApiError(409, 'DUPLICATE_BED', `Bed ${bedNo} already exists.`);
          }
          throw error;
        }
      }

      throw new ApiError(409, 'DUPLICATE_BED', 'Could not assign a unique bed number.');
    },

    async setBedStatus(bedNo, newStatus, actorUser) {
      const updated = await repo.updateUnoccupiedBedStatus(bedNo, newStatus);

      if (!updated) {
        const existing = await repo.findBedByNo(bedNo);
        if (!existing) {
          throw new ApiError(404, 'BED_NOT_FOUND', `Bed ${bedNo} was not found.`);
        }
        if (existing.status === 'Occupied' || existing.patientId || existing.patientRef) {
          throw new ApiError(
            409,
            'BED_OCCUPIED',
            'Occupied beds linked to a patient must be changed through the patient record.'
          );
        }
        throw new ApiError(409, 'BED_CONFLICT', 'Bed status could not be updated.');
      }

      await repo.createActivity({
        text: `Bed ${bedNo} set to ${newStatus}`,
        action: 'bed.status',
        entityType: 'bed',
        entityId: String(bedNo),
        actorRef: actorUser.id,
        actor: formatActor(actorUser),
        at: new Date(),
      });

      return updated;
    },

    async getDashboard() {
      const [summary, ai] = await Promise.all([
        repo.getDashboardCounts(),
        recommendationService
          ? recommendationService.getAiStatus()
          : Promise.resolve({ configured: false, status: 'unavailable' }),
      ]);
      return {
        ...summary,
        ai,
      };
    },

    async createEscalation(input, actorUser) {
      let patientRef = null;
      if (input.patientId) {
        const patient = await repo.findPatientById(input.patientId);
        if (!patient) {
          throw new ApiError(
            404,
            'PATIENT_NOT_FOUND',
            `Patient ${input.patientId} was not found.`
          );
        }
        patientRef = patient._id;
      }

      const now = new Date();
      const actor = formatActor(actorUser);
      const escalation = await repo.createEscalation({
        note: input.note,
        contacted: input.contacted ?? '',
        patientRef,
        patientId: input.patientId ?? null,
        actorRef: actorUser.id,
        actor,
        at: now,
      });

      await repo.createActivity({
        text: `Manual emergency escalation logged${input.contacted ? `: ${input.contacted}` : ''}`,
        action: 'escalation.create',
        entityType: 'escalation',
        entityId: String(escalation._id),
        actorRef: actorUser.id,
        actor: actor,
        at: now,
      });

      return escalation;
    },

    async listEscalations(query) {
      return repo.listEscalations(query);
    },

    async listActivity(query) {
      return repo.listActivities(query);
    },

    async listTransfers(query) {
      return repo.listTransfers(query);
    },

    async listRecommendations(query) {
      const [result, ai] = await Promise.all([
        repo.listRecommendations(query),
        recommendationService
          ? recommendationService.getAiStatus()
          : Promise.resolve({ configured: false, status: 'unavailable' }),
      ]);
      return {
        ...result,
        ai,
      };
    },

    async decideRecommendation(recId, input, actorUser) {
      const result = await withTransaction(async (session) => {
        const rec = await repo.findRecommendationById(recId, session);
        if (!rec) {
          throw new ApiError(
            404,
            'RECOMMENDATION_NOT_FOUND',
            `Recommendation ${recId} was not found.`
          );
        }
        if (rec.status !== 'Pending') {
          throw new ApiError(
            409,
            'RECOMMENDATION_ALREADY_DECIDED',
            `Recommendation ${recId} has already been ${rec.status.toLowerCase()}.`
          );
        }

        const patient = await repo.findPatientById(rec.patientId, session);
        if (!patient) {
          throw new ApiError(
            404,
            'PATIENT_NOT_FOUND',
            `Patient ${rec.patientId} was not found.`
          );
        }

        const approver = formatActor(actorUser);
        const now = new Date();
        const fromLabel = patient.bed ? `Bed ${patient.bed}` : 'New Admission';

        if (input.action === 'reject') {
          const claimedRec = await repo.claimPendingRecommendation(
            recId,
            {
              status: 'Rejected',
              approvedBy: approver,
              decidedBy: actorUser.id,
              decisionNote: input.decisionNote ?? '',
              decidedAt: now,
            },
            session
          );

          if (!claimedRec) {
            throw new ApiError(
              409,
              'RECOMMENDATION_ALREADY_DECIDED',
              'Recommendation was already decided concurrently.'
            );
          }

          const transferSeq = await repo.nextSequence('transfer', session);
          const transfer = await repo.createTransfer(
            {
              id: `T-${transferSeq}`,
              recRef: rec._id,
              recId: rec.id,
              patientRef: patient._id,
              patientId: patient.id,
              name: patient.name,
              type: patient.type,
              from: fromLabel,
              fromBed: patient.bed ?? null,
              to: rec.suggestedBed
                ? `Bed ${rec.suggestedBed} (${rec.suggestedCategory || ''})`
                : rec.suggestedCategory || '-',
              toBed: rec.suggestedBed ?? null,
              toCategory: rec.suggestedCategory ?? null,
              outcome: 'Rejected',
              approver,
              approverRef: actorUser.id,
              at: now,
            },
            session
          );

          await repo.createActivity(
            {
              text: `Recommendation for ${patient.name} (${patient.id}) rejected`,
              action: 'recommendation.reject',
              entityType: 'recommendation',
              entityId: rec.id,
              actorRef: actorUser.id,
              actor: approver,
              at: now,
            },
            session
          );

          return { recommendation: claimedRec, transfer, patient };
        }

        // Approve flow: validate target bed, claim recommendation + bed atomically
        const targetBedDoc = await repo.findBedByNo(input.bed, session);
        if (!targetBedDoc) {
          throw new ApiError(404, 'BED_NOT_FOUND', `Bed ${input.bed} was not found.`);
        }
        if (targetBedDoc.category !== input.category) {
          throw new ApiError(
            400,
            'BED_CATEGORY_MISMATCH',
            `Bed ${input.bed} belongs to category ${targetBedDoc.category}, not ${input.category}.`
          );
        }

        const claimedRec = await repo.claimPendingRecommendation(
          recId,
          {
            status: 'Approved',
            humanCategory: input.category,
            humanBed: input.bed,
            humanBedRef: targetBedDoc._id,
            approvedBy: approver,
            decidedBy: actorUser.id,
            decisionNote: input.decisionNote ?? '',
            decidedAt: now,
          },
          session
        );

        if (!claimedRec) {
          throw new ApiError(
            409,
            'RECOMMENDATION_ALREADY_DECIDED',
            'Recommendation was already decided concurrently.'
          );
        }

        const claimedBed = await repo.claimAvailableBed(
          input.bed,
          {
            category: input.category,
            patientRef: patient._id,
            patientId: patient.id,
          },
          session
        );

        if (!claimedBed) {
          if (!session) {
            await repo.restorePendingRecommendation(recId);
          }
          throw new ApiError(
            409,
            'BED_UNAVAILABLE',
            'The selected bed is no longer available. Choose another available bed.'
          );
        }

        try {
          if (patient.bed && patient.bed !== claimedBed.no) {
            await repo.releaseBedFromPatient(patient.bed, patient.id, session);
          }

          const updatedPatient = await repo.updatePatientById(
            patient.id,
            {
              bed: claimedBed.no,
              bedRef: claimedBed._id,
              type: 'admitted',
            },
            session
          );

          const transferSeq = await repo.nextSequence('transfer', session);
          const transfer = await repo.createTransfer(
            {
              id: `T-${transferSeq}`,
              recRef: rec._id,
              recId: rec.id,
              patientRef: patient._id,
              patientId: patient.id,
              name: patient.name,
              type: patient.type,
              from: fromLabel,
              fromBed: patient.bed ?? null,
              to: `Bed ${claimedBed.no} (${claimedBed.category})`,
              toBed: claimedBed.no,
              toCategory: claimedBed.category,
              outcome: 'Approved',
              approver,
              approverRef: actorUser.id,
              at: now,
            },
            session
          );

          await repo.createActivity(
            {
              text: `${patient.name} (${patient.id}) moved to Bed ${claimedBed.no}`,
              action: 'recommendation.approve',
              entityType: 'transfer',
              entityId: transfer.id,
              actorRef: actorUser.id,
              actor: approver,
              at: now,
            },
            session
          );

          return {
            recommendation: claimedRec,
            transfer,
            patient: updatedPatient,
            bed: claimedBed,
          };
        } catch (error) {
          if (!session) {
            await repo.releaseBedFromPatient(claimedBed.no, patient.id);
            await repo.restorePendingRecommendation(recId);
          }
          throw error;
        }
      });

      if (input.action === 'approve' && result.patient?.type === 'admitted') {
        await recommendationService?.refreshPatientReview(result.patient.id).catch(() => {});
      }

      return result;
    },
  };
}
