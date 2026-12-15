import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.js';
import {
  bedNoParamSchema,
  createBedSchema,
  listBedsQuerySchema,
  updateBedStatusSchema,
} from '../validation/domainSchemas.js';

export function createBedRouter({
  bedController,
  requireAuth,
  requirePermission,
  requireCsrf,
}) {
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    requirePermission(PERMISSIONS.BEDS_READ),
    validateQuery(listBedsQuerySchema),
    bedController.list
  );

  router.post(
    '/',
    requirePermission(PERMISSIONS.BEDS_CREATE),
    requireCsrf,
    validateBody(createBedSchema),
    bedController.create
  );

  router.get(
    '/:no',
    requirePermission(PERMISSIONS.BEDS_READ),
    validateParams(bedNoParamSchema),
    bedController.getByNo
  );

  router.patch(
    '/:no/status',
    requirePermission(PERMISSIONS.BEDS_UPDATE),
    requireCsrf,
    validateParams(bedNoParamSchema),
    validateBody(updateBedStatusSchema),
    bedController.updateStatus
  );

  return router;
}
