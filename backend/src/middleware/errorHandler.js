import { ApiError } from '../utils/ApiError.js';
import { sendError } from '../utils/apiResponse.js';

export function notFoundHandler(req, _res, next) {
  next(new ApiError(404, 'NOT_FOUND', `Route ${req.method} ${req.path} not found.`));
}

export function createErrorHandler({ isProduction = false, silent = false } = {}) {
  return (err, req, res, _next) => {
    if (err instanceof ApiError) {
      return sendError(res, err.statusCode, {
        code: err.code,
        message: err.message,
        details: err.details,
      });
    }

    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return sendError(res, 400, {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body.',
      });
    }

    if (err?.code === 'CORS_FORBIDDEN') {
      return sendError(res, 403, {
        code: 'CORS_FORBIDDEN',
        message: 'Origin not allowed by CORS policy.',
      });
    }

    if (err?.name === 'ValidationError') {
      const details = Object.values(err.errors || {}).map((item) => ({
        field: item.path,
        message: item.message,
      }));
      return sendError(res, 400, {
        code: 'VALIDATION_ERROR',
        message: 'Validation failed.',
        details,
      });
    }

    if (err?.name === 'CastError') {
      return sendError(res, 400, {
        code: 'INVALID_IDENTIFIER',
        message: 'Invalid identifier format.',
      });
    }

    if (err?.code === 11000) {
      return sendError(res, 409, {
        code: 'CONFLICT',
        message: 'A record with the same unique identifier already exists.',
      });
    }

    if (!silent) {
      console.error(
        JSON.stringify({
          level: 'error',
          timestamp: new Date().toISOString(),
          requestId: req.requestId || null,
          name: err?.name || 'Error',
          message: isProduction ? 'Unhandled internal error' : err?.message || 'Unknown error',
        })
      );
    }

    return sendError(res, 500, {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected internal error occurred.',
    });
  };
}
