import { Router } from 'express';
import { PERMISSIONS } from '../config/permissions.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../middleware/validate.js';
import {
  createObservationSchema,
  listPatientsQuerySchema,
  patientIdParamSchema,
  registerPatientSchema,
  updatePatientSchema,
} from '../validation/domainSchemas.js';

export function createPatientRouter({
  patientController,
  requireAuth,
  requirePermission,
  requireCsrf,
}) {
  const router = Router();
  router.use(requireAuth);

  router.get(
    '/',
    requirePermission(PERMISSIONS.PATIENTS_READ),
    validateQuery(listPatientsQuerySchema),
    patientController.list
  );

  router.post(
    '/',
    requirePermission(PERMISSIONS.PATIENTS_CREATE),
    requireCsrf,
    validateBody(registerPatientSchema),
    patientController.register
  );

  router.get(
    '/:id',
    requirePermission(PERMISSIONS.PATIENTS_READ),
    validateParams(patientIdParamSchema),
    patientController.getById
  );

  router.patch(
    '/:id',
    requirePermission(PERMISSIONS.PATIENTS_UPDATE),
    requireCsrf,
    validateParams(patientIdParamSchema),
    validateBody(updatePatientSchema),
    patientController.update
  );

  router.post(
    '/:id/discharge',
    requirePermission(PERMISSIONS.PATIENTS_DISCHARGE),
    requireCsrf,
    validateParams(patientIdParamSchema),
    patientController.discharge
  );

  router.get(
    '/:id/observations',
    requirePermission(PERMISSIONS.OBSERVATIONS_READ),
    validateParams(patientIdParamSchema),
    patientController.listObservations
  );

  router.post(
    '/:id/observations',
    requirePermission(PERMISSIONS.OBSERVATIONS_CREATE),
    requireCsrf,
    validateParams(patientIdParamSchema),
    validateBody(createObservationSchema),
    patientController.addObservation
  );

  return router;
}
