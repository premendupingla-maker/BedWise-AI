import { ApiError } from '../utils/ApiError.js';

function formatIssues(error) {
  return error.issues.map((issue) => ({
    field: issue.path.join('.') || 'input',
    message: issue.message,
  }));
}

export function validateBody(schema) {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return next(
        new ApiError(400, 'VALIDATION_ERROR', 'Request validation failed.', formatIssues(parsed.error))
      );
    }

    req.validatedBody = parsed.data;
    return next();
  };
}

export function validateQuery(schema) {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.query ?? {});
    if (!parsed.success) {
      return next(
        new ApiError(400, 'VALIDATION_ERROR', 'Query validation failed.', formatIssues(parsed.error))
      );
    }

    req.validatedQuery = parsed.data;
    return next();
  };
}

export function validateParams(schema) {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.params ?? {});
    if (!parsed.success) {
      return next(
        new ApiError(400, 'VALIDATION_ERROR', 'Parameter validation failed.', formatIssues(parsed.error))
      );
    }

    req.validatedParams = parsed.data;
    return next();
  };
}
