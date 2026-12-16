import { ApiError } from '../utils/ApiError.js';
import {
  buildDeidentifiedPromptPayload,
  evaluateAndSelectBed,
} from './recommendationMatcher.js';
import { BED_CATEGORIES, CATEGORY_CAPABILITIES } from '../config/constants.js';

export function createRecommendationService({
  repo,
  geminiProvider,
  scheduleBackground = (fn) => setImmediate(fn),
}) {
  const inFlightReviews = new Map();

  async function createCapabilityFallback(patientId, reviewVersion) {
    try {
      const existing = await repo.findRecommendationByPatientAndVersion(patientId, reviewVersion);
      if (existing) return existing;

      const patient = await repo.findPatientById(patientId);
      if (!patient || patient.type === 'discharged') return null;

      const bedsResult = await repo.listBeds({ page: 1, limit: 200 });
      const required = Array.isArray(patient.careReq) ? patient.careReq : [];
      const candidates = BED_CATEGORIES.filter(
        (category) =>
          required.length > 0 &&
          required.every((requirement) => CATEGORY_CAPABILITIES[category]?.includes(requirement))
      ).sort((left, right) => {
        const intensityOrder = ['General', 'Oxygen', 'Cardiac', 'ICU'];
        return intensityOrder.indexOf(left) - intensityOrder.indexOf(right);
      });
      let availableCandidate = null;
      for (const category of candidates) {
        const bed = bedsResult.items
          .filter(
            (item) =>
              item.category === category &&
              item.status === 'Available' &&
              item.no !== patient.bed &&
              !item.patientId &&
              !item.patientRef
          )
          .sort((left, right) => left.no - right.no)[0];
        if (bed) {
          availableCandidate = { category, bed };
          break;
        }
      }
      const matchingCategory = availableCandidate?.category || candidates[0] || null;

      const baselineBed =
        !availableCandidate &&
        required.length === 0 &&
        patient.type === 'candidate' &&
        patient.condition !== 'Critical'
          ? bedsResult.items
              .filter(
                (bed) =>
                  bed.category === 'General' &&
                  bed.status === 'Available' &&
                  !bed.patientId &&
                  !bed.patientRef
              )
              .sort((left, right) => left.no - right.no)[0]
          : null;

      const hasCareRequirements = required.length > 0;
      const validatedOutput = matchingCategory
        ? {
            insufficient: false,
            suggestedCategory: matchingCategory,
            rationale: availableCandidate
              ? 'Gemini is unavailable. This match uses recorded care requirements and bed capabilities only; clinician review is required.'
              : 'The recorded care requirements match this bed category, but no bed in that category is currently available. Clinician review is required.',
            missingInformation: availableCandidate ? [] : ['Available bed in the matching category'],
          }
        : baselineBed
          ? {
              insufficient: false,
              suggestedCategory: 'General',
              rationale: 'No care requirements were recorded. A General bed is shown as a baseline only; a clinician must confirm suitability.',
              missingInformation: ['Recorded care requirements'],
            }
          : {
            insufficient: true,
            suggestedCategory: null,
            rationale: 'Gemini is unavailable and no suitable available bed can be confirmed from the recorded care requirements. Clinician review is required.',
            missingInformation: hasCareRequirements
              ? ['Suitable available bed matching all recorded care requirements']
              : ['Recorded care requirements'],
          };
      const matched = evaluateAndSelectBed({
        validatedOutput,
        patient,
        beds: bedsResult.items,
      });
      if (baselineBed) {
        matched.suggestedBed = baselineBed.no;
        matched.suggestedBedRef = baselineBed._id ? String(baselineBed._id) : null;
      }
      const sequence = await repo.nextSequence('recommendation');

      try {
        const recommendation = await repo.createRecommendation({
          ...matched,
          id: `R-${sequence}`,
          source: 'system',
          reviewVersion,
        });
        await repo.createActivity({
          text: `Bed capability match ${recommendation.id} ready for ${patient.name} (${patient.id})`,
          action: 'recommendation.create',
          entityType: 'recommendation',
          entityId: recommendation.id,
          actorRef: null,
          actor: 'Bed Capability Matching',
          at: new Date(),
        }).catch(() => {});
        return recommendation;
      } catch (error) {
        if (error?.code === 11000) {
          return repo.findRecommendationByPatientAndVersion(patientId, reviewVersion);
        }
        throw error;
      }
    } catch {
      return null;
    }
  }

  async function runReview(patientId, reviewVersion) {
    const key = `${patientId}:${reviewVersion}`;
    if (inFlightReviews.has(key)) {
      return inFlightReviews.get(key);
    }

    const job = (async () => {
      try {
        if (!geminiProvider.isConfigured()) {
          const recommendation = await createCapabilityFallback(patientId, reviewVersion);
          await repo.updatePatientAiStatus(patientId, {
            aiReviewStatus: 'unavailable',
            aiReviewError: recommendation ? 'Showing a care-fit match; Gemini is unavailable.' : '',
            aiReviewUpdatedAt: new Date(),
          });
          return recommendation;
        }

        const existingForVersion = await repo.findRecommendationByPatientAndVersion(
          patientId,
          reviewVersion
        );
        if (existingForVersion) {
          await repo.updatePatientAiStatus(patientId, {
            aiReviewStatus: 'completed',
            aiReviewError: '',
            aiReviewUpdatedAt: new Date(),
          });
          return existingForVersion;
        }

        const patient = await repo.findPatientById(patientId);
        if (!patient || patient.type === 'discharged') {
          return null;
        }

        await repo.updatePatientAiStatus(patientId, {
          aiReviewStatus: 'pending',
          aiReviewError: '',
          aiReviewUpdatedAt: new Date(),
        });

        const [bedsResult, observations] = await Promise.all([
          repo.listBeds({ page: 1, limit: 200 }),
          repo.listObservationsByPatientId(patientId, { order: 'desc' }),
        ]);

        const latestObservation = observations[0] || null;
        const promptPayload = buildDeidentifiedPromptPayload(
          patient,
          bedsResult.items,
          latestObservation
        );

        const validatedOutput = await geminiProvider.suggestBedCategory(promptPayload);
        const matched = evaluateAndSelectBed({
          validatedOutput,
          patient,
          beds: bedsResult.items,
        });

        // Re-check for duplicate before inserting
        const duplicateCheck = await repo.findRecommendationByPatientAndVersion(
          patientId,
          reviewVersion
        );
        if (duplicateCheck) {
          await repo.updatePatientAiStatus(patientId, {
            aiReviewStatus: 'completed',
            aiReviewError: '',
            aiReviewUpdatedAt: new Date(),
          });
          return duplicateCheck;
        }

        let created;
        for (let attempt = 0; attempt < 3; attempt += 1) {
          const seq = await repo.nextSequence('recommendation');
          try {
            created = await repo.createRecommendation({
              ...matched,
              id: `R-${seq}`,
              reviewVersion,
            });
            break;
          } catch (error) {
            if (error?.code === 11000) {
              const existing = await repo.findRecommendationByPatientAndVersion(
                patientId,
                reviewVersion
              );
              if (existing) {
                created = existing;
                break;
              }
              if (attempt < 2) continue;
            }
            throw error;
          }
        }

        await repo.updatePatientAiStatus(patientId, {
          aiReviewStatus: 'completed',
          aiReviewError: '',
          aiReviewUpdatedAt: new Date(),
        });

        await repo.createActivity({
          text: `AI bed review ${created.id} ready for ${patient.name} (${patient.id})`,
          action: 'recommendation.create',
          entityType: 'recommendation',
          entityId: created.id,
          actorRef: null,
          actor: 'Gemini Advisory Service',
          at: new Date(),
        });

        return created;
      } catch (error) {
        const safeMessage =
          error?.code === 'AI_TIMEOUT'
            ? 'AI review timed out. You can retry.'
            : error?.code === 'AI_RATE_LIMITED'
              ? 'Gemini quota or rate limit reached. Check the Google AI project, selected model quota, and billing; a new key in the same project may have the same limit.'
              : error?.code === 'AI_MALFORMED_OUTPUT' || error?.code === 'AI_INVALID_OUTPUT'
                ? 'AI returned an invalid response format. Please retry or review manually.'
                : 'AI recommendation service is currently unavailable. Please retry or review manually.';

        await repo
          .updatePatientAiStatus(patientId, {
            aiReviewStatus: 'failed',
            aiReviewError: safeMessage,
            aiReviewUpdatedAt: new Date(),
          })
          .catch(() => {});

        return createCapabilityFallback(patientId, reviewVersion);
      } finally {
        inFlightReviews.delete(key);
      }
    })();

    inFlightReviews.set(key, job);
    return job;
  }

  return {
    triggerBackgroundReview(patientId, reviewVersion = 1) {
      scheduleBackground(() => {
        runReview(patientId, reviewVersion).catch(() => {});
      });
    },

    runReviewForTest(patientId, reviewVersion = 1) {
      return runReview(patientId, reviewVersion);
    },

    async refreshPatientReview(patientId) {
      if (!geminiProvider.isConfigured()) return { queued: false, unavailable: true };

      const patient = await repo.findPatientById(patientId);
      if (!patient || patient.type === 'discharged') return { queued: false };

      const pendingRec = await repo.findPendingRecommendationByPatientId(patientId);
      if (pendingRec) return { queued: false, alreadyPending: true };

      const currentKey = `${patientId}:${patient.reviewVersion || 1}`;
      if (patient.aiReviewStatus === 'pending' || inFlightReviews.has(currentKey)) {
        return { queued: false, inProgress: true };
      }

      const claimed = await repo.claimPatientForAiRetry(patientId);
      if (!claimed) return { queued: false, inProgress: true };

      this.triggerBackgroundReview(patientId, claimed.reviewVersion);
      return { queued: true, reviewVersion: claimed.reviewVersion };
    },

    async getAiStatus() {
      if (!geminiProvider.isConfigured()) {
        return {
          configured: false,
          status: 'unavailable',
          message: 'Gemini AI is not configured on the server.',
        };
      }

      const summary = await repo.getAiReviewSummary();
      if (summary.pendingCount > 0 || inFlightReviews.size > 0) {
        return {
          configured: true,
          status: 'loading',
          pendingCount: Math.max(summary.pendingCount, inFlightReviews.size),
        };
      }
      if (summary.failedCount > 0) {
        return {
          configured: true,
          status: 'error',
          failedCount: summary.failedCount,
          message: summary.latestError || 'AI review failed for one or more patients.',
        };
      }
      return {
        configured: true,
        status: 'ready',
      };
    },

    async getRecommendationById(recId) {
      const rec = await repo.findRecommendationById(recId);
      if (!rec) {
        throw new ApiError(
          404,
          'RECOMMENDATION_NOT_FOUND',
          `Recommendation ${recId} was not found.`
        );
      }
      return rec;
    },

    async retryPatientReview(patientId, actorUser) {
      if (!geminiProvider.isConfigured()) {
        throw new ApiError(
          503,
          'AI_UNAVAILABLE',
          'Gemini AI is not configured on the server. Registration, monitoring, and manual escalation remain available.'
        );
      }

      const patient = await repo.findPatientById(patientId);
      if (!patient) {
        throw new ApiError(404, 'PATIENT_NOT_FOUND', `Patient ${patientId} was not found.`);
      }
      if (patient.type === 'discharged') {
        throw new ApiError(
          409,
          'PATIENT_DISCHARGED',
          'Cannot generate bed recommendations for a discharged patient.'
        );
      }

      const pendingRec = await repo.findPendingRecommendationByPatientId(patientId);
      if (pendingRec) {
        return {
          queued: false,
          alreadyPending: true,
          recommendation: pendingRec,
        };
      }

      const currentKey = `${patientId}:${patient.reviewVersion || 1}`;
      if (patient.aiReviewStatus === 'pending' || inFlightReviews.has(currentKey)) {
        return {
          queued: false,
          inProgress: true,
          patientId,
          reviewVersion: patient.reviewVersion || 1,
        };
      }

      const claimed = await repo.claimPatientForAiRetry(patientId);
      if (!claimed) {
        return {
          queued: false,
          inProgress: true,
          patientId,
        };
      }

      await repo.createActivity({
        text: `AI bed review queued for ${patient.name} (${patient.id})`,
        action: 'recommendation.retry',
        entityType: 'patient',
        entityId: patient.id,
        actorRef: actorUser.id,
        actor: `${actorUser.name} (${actorUser.role})`,
        at: new Date(),
      });

      this.triggerBackgroundReview(patientId, claimed.reviewVersion);

      return {
        queued: true,
        patientId,
        reviewVersion: claimed.reviewVersion,
      };
    },

    async retryPendingReviews(actorUser) {
      if (!geminiProvider.isConfigured()) {
        throw new ApiError(
          503,
          'AI_UNAVAILABLE',
          'Gemini AI is not configured on the server. Registration, monitoring, and manual escalation remain available.'
        );
      }

      const candidates = await repo.findPatientsNeedingAiRetry({ limit: 5 });
      const queuedPatientIds = [];

      for (const patient of candidates) {
        const result = await this.retryPatientReview(patient.id, actorUser);
        if (result.queued) {
          queuedPatientIds.push(patient.id);
        }
      }

      return {
        queuedCount: queuedPatientIds.length,
        queuedPatientIds,
      };
    },
  };
}
