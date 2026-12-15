import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';

export function createOperationsController({ hospitalService, recommendationService }) {
  return {
    getDashboard: asyncHandler(async (_req, res) => {
      const data = await hospitalService.getDashboard();
      return sendSuccess(res, 200, { data });
    }),

    listEscalations: asyncHandler(async (req, res) => {
      const data = await hospitalService.listEscalations(req.validatedQuery);
      return sendSuccess(res, 200, { data });
    }),

    createEscalation: asyncHandler(async (req, res) => {
      const escalation = await hospitalService.createEscalation(req.validatedBody, req.user);
      return sendSuccess(res, 201, {
        message: 'Manual escalation logged.',
        data: { escalation },
      });
    }),

    listActivity: asyncHandler(async (req, res) => {
      const data = await hospitalService.listActivity(req.validatedQuery);
      return sendSuccess(res, 200, { data });
    }),

    listTransfers: asyncHandler(async (req, res) => {
      const data = await hospitalService.listTransfers(req.validatedQuery);
      return sendSuccess(res, 200, { data });
    }),

    listRecommendations: asyncHandler(async (req, res) => {
      const data = await hospitalService.listRecommendations(req.validatedQuery);
      return sendSuccess(res, 200, { data });
    }),

    getRecommendationById: asyncHandler(async (req, res) => {
      const recommendation = await recommendationService.getRecommendationById(
        req.validatedParams.id
      );
      return sendSuccess(res, 200, { data: { recommendation } });
    }),

    retryRecommendations: asyncHandler(async (req, res) => {
      const data = await recommendationService.retryPendingReviews(req.user);
      return sendSuccess(res, 202, {
        message: 'AI recommendation review retry queued.',
        data,
      });
    }),

    retryPatientRecommendation: asyncHandler(async (req, res) => {
      const data = await recommendationService.retryPatientReview(
        req.validatedParams.id,
        req.user
      );
      const statusCode = data.queued ? 202 : data.inProgress ? 202 : 200;
      return sendSuccess(res, statusCode, {
        message: data.queued
          ? 'AI recommendation review queued.'
          : data.alreadyPending
            ? 'A pending recommendation already exists for this patient.'
            : 'AI recommendation review is already in progress.',
        data,
      });
    }),

    decideRecommendation: asyncHandler(async (req, res) => {
      const data = await hospitalService.decideRecommendation(
        req.validatedParams.id,
        req.validatedBody,
        req.user
      );
      return sendSuccess(res, 200, {
        message:
          req.validatedBody.action === 'approve'
            ? 'Transfer recommendation approved.'
            : 'Transfer recommendation rejected.',
        data,
      });
    }),
  };
}
