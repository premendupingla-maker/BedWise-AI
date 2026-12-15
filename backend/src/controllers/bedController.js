import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';

export function createBedController({ hospitalService }) {
  return {
    list: asyncHandler(async (req, res) => {
      const data = await hospitalService.listBeds(req.validatedQuery);
      return sendSuccess(res, 200, { data });
    }),

    getByNo: asyncHandler(async (req, res) => {
      const bed = await hospitalService.getBedByNo(req.validatedParams.no);
      return sendSuccess(res, 200, { data: { bed } });
    }),

    create: asyncHandler(async (req, res) => {
      const bed = await hospitalService.addBed(req.validatedBody, req.user);
      return sendSuccess(res, 201, {
        message: `Bed ${bed.no} added.`,
        data: { bed },
      });
    }),

    updateStatus: asyncHandler(async (req, res) => {
      const bed = await hospitalService.setBedStatus(
        req.validatedParams.no,
        req.validatedBody.status,
        req.user
      );
      return sendSuccess(res, 200, {
        message: `Bed ${bed.no} set to ${bed.status}.`,
        data: { bed },
      });
    }),
  };
}
