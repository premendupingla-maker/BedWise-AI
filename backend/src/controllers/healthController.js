import { sendSuccess } from '../utils/apiResponse.js';

export function createHealthController({ getDatabaseHealth, getAiHealth = null }) {
  return {
    getHealth(_req, res) {
      const database = getDatabaseHealth();
      const isReady = Boolean(database.connected);
      const ai = getAiHealth
        ? getAiHealth()
        : { configured: false, status: 'unavailable', model: null };

      return sendSuccess(res, isReady ? 200 : 503, {
        message: isReady ? 'Service is ready.' : 'Service is degraded: database not connected.',
        data: {
          status: isReady ? 'ok' : 'degraded',
          service: 'bedwise-ai-backend',
          database,
          ai,
          timestamp: new Date().toISOString(),
        },
      });
    },
  };
}
