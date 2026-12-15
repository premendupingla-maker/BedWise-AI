import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';

export function createPatientController({ hospitalService }) {
  return {
    register: asyncHandler(async (req, res) => {
      const patient = await hospitalService.registerPatient(req.validatedBody, req.user);
      return sendSuccess(res, 201, {
        message: 'Patient candidate registered.',
        data: { patient },
      });
    }),

    list: asyncHandler(async (req, res) => {
      const result = await hospitalService.listPatients(req.validatedQuery);
      return sendSuccess(res, 200, {
        data: result,
      });
    }),

    getById: asyncHandler(async (req, res) => {
      const patient = await hospitalService.getPatientById(req.validatedParams.id);
      return sendSuccess(res, 200, {
        data: { patient },
      });
    }),

    update: asyncHandler(async (req, res) => {
      const patient = await hospitalService.updatePatient(
        req.validatedParams.id,
        req.validatedBody,
        req.user
      );
      return sendSuccess(res, 200, {
        message: 'Patient record updated.',
        data: { patient },
      });
    }),

    discharge: asyncHandler(async (req, res) => {
      const patient = await hospitalService.dischargePatient(req.validatedParams.id, req.user);
      return sendSuccess(res, 200, {
        message: 'Patient discharged.',
        data: { patient },
      });
    }),

    listObservations: asyncHandler(async (req, res) => {
      const order = req.query.order === 'desc' ? 'desc' : 'asc';
      const data = await hospitalService.listObservations(req.validatedParams.id, { order });
      return sendSuccess(res, 200, { data });
    }),

    addObservation: asyncHandler(async (req, res) => {
      const data = await hospitalService.addObservation(
        req.validatedParams.id,
        req.validatedBody,
        req.user
      );
      return sendSuccess(res, 201, {
        message: 'Observation recorded.',
        data,
      });
    }),
  };
}
