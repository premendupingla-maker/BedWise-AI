export function sendSuccess(res, statusCode, { message, data, meta } = {}) {
  const payload = {
    success: true,
    ...(message !== undefined ? { message } : {}),
    ...(data !== undefined ? { data } : {}),
    ...(meta !== undefined ? { meta } : {}),
  };

  return res.status(statusCode).json(payload);
}

export function sendError(res, statusCode, { code, message, details } = {}) {
  const error = {
    code: code || 'INTERNAL_ERROR',
    message: message || 'An unexpected error occurred.',
    ...(details !== undefined ? { details } : {}),
  };

  return res.status(statusCode).json({
    success: false,
    error,
  });
}
