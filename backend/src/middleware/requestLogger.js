import crypto from 'node:crypto';

export function createRequestLogger({ silent = false } = {}) {
  return (req, res, next) => {
    const requestId = req.get('x-request-id') || crypto.randomUUID();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    if (silent) {
      return next();
    }

    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
      const safePath = (req.originalUrl || req.url || '').split('?')[0];
      console.info(
        JSON.stringify({
          level: 'info',
          timestamp: new Date().toISOString(),
          requestId,
          method: req.method,
          path: safePath,
          statusCode: res.statusCode,
          durationMs: Number(durationMs.toFixed(2)),
        })
      );
    });

    return next();
  };
}
