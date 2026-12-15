import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.js';
import {
  createEscalationSchema,
  decideRecommendationSchema,
  listRecommendationsQuerySchema,
  listTransfersQuerySchema,
  paginationQuerySchema,
  patientIdParamSchema,
  recIdParamSchema,
} from '../validation/domainSchemas.js';

export function createOperationsRouters({
  operationsController,
  requireAuth,
  requirePermission,
  requireCsrf,
  aiRateLimiter,
}) {
  const dashboardRouter = Router();
  dashboardRouter.use(requireAuth);
  dashboardRouter.get(
    '/',
    requirePermission(PERMISSIONS.DASHBOARD_READ),
    operationsController.getDashboard
  );

  const escalationRouter = Router();
  escalationRouter.use(requireAuth);
  escalationRouter.get(
    '/',
    requirePermission(PERMISSIONS.ESCALATIONS_READ),
    validateQuery(paginationQuerySchema),
    operationsController.listEscalations
  );
  escalationRouter.post(
    '/',
    requirePermission(PERMISSIONS.ESCALATIONS_CREATE),
    requireCsrf,
    validateBody(createEscalationSchema),
    operationsController.createEscalation
  );

  const activityRouter = Router();
  activityRouter.use(requireAuth);
  activityRouter.get(
    '/',
    requirePermission(PERMISSIONS.ACTIVITY_READ),
    validateQuery(paginationQuerySchema),
    operationsController.listActivity
  );

  const transferRouter = Router();
  transferRouter.use(requireAuth);
  transferRouter.get(
    '/',
    requirePermission(PERMISSIONS.TRANSFERS_READ),
    validateQuery(listTransfersQuerySchema),
    operationsController.listTransfers
  );

  const recommendationRouter = Router();
  recommendationRouter.use(requireAuth);
  recommendationRouter.get(
    '/',
    requirePermission(PERMISSIONS.RECOMMENDATIONS_READ),
    validateQuery(listRecommendationsQuerySchema),
    operationsController.listRecommendations
  );
  recommendationRouter.post(
    '/retry',
    requirePermission(PERMISSIONS.RECOMMENDATIONS_RETRY),
    requireCsrf,
    aiRateLimiter,
    operationsController.retryRecommendations
  );
  recommendationRouter.post(
    '/patients/:id/retry',
    requirePermission(PERMISSIONS.RECOMMENDATIONS_RETRY),
    requireCsrf,
    aiRateLimiter,
    validateParams(patientIdParamSchema),
    operationsController.retryPatientRecommendation
  );
  recommendationRouter.get(
    '/:id',
    requirePermission(PERMISSIONS.RECOMMENDATIONS_READ),
    validateParams(recIdParamSchema),
    operationsController.getRecommendationById
  );
  recommendationRouter.post(
    '/:id/decide',
    requirePermission(PERMISSIONS.RECOMMENDATIONS_DECIDE),
    requireCsrf,
    validateParams(recIdParamSchema),
    validateBody(decideRecommendationSchema),
    operationsController.decideRecommendation
  );

  return {
    dashboardRouter,
    escalationRouter,
    activityRouter,
    transferRouter,
    recommendationRouter,
  };
}
