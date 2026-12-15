import { GoogleGenAI } from '@google/genai';
import {
  GEMINI_RESPONSE_JSON_SCHEMA,
  parseAndValidateGeminiOutput,
} from './recommendationMatcher.js';

const SYSTEM_INSTRUCTION = [
  'You are an educational hospital bed-category advisory assistant for BedWise AI.',
  'You do NOT diagnose, prescribe treatment, triage emergencies, or make admission/transfer decisions.',
  'Never invent missing symptoms, vitals, care requirements, or bed availability.',
  'Evaluate only the de-identified patient profile and bed category capabilities provided.',
  'If care requirements or clinical context are insufficient to suggest a bed category (ICU, General, Oxygen, or Cardiac), set insufficient=true, suggestedCategory=null, and list specific missingInformation items.',
  'Return strictly valid JSON matching the requested schema with no extra keys.',
].join(' ');

export class GeminiServiceError extends Error {
  constructor(code, message, { transient = false } = {}) {
    super(message);
    this.name = 'GeminiServiceError';
    this.code = code;
    this.transient = transient;
  }
}

function defaultSleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function classifySdkError(error) {
  if (error instanceof GeminiServiceError) {
    return error;
  }
  const msg = String(error?.message || '');
  const status = error?.status ?? error?.statusCode ?? error?.code;

  if (
    error?.name === 'AbortError' ||
    error?.name === 'RequestTimeoutError' ||
    /timeout|aborted/i.test(msg)
  ) {
    return new GeminiServiceError('AI_TIMEOUT', 'Gemini request timed out.', {
      transient: true,
    });
  }

  if (status === 429 || /rate limit|quota|resource_exhausted/i.test(msg)) {
    return new GeminiServiceError('AI_RATE_LIMITED', 'Gemini rate limit reached.', {
      transient: false,
    });
  }

  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    /ECONNRESET|ETIMEDOUT|ENOTFOUND|network|unavailable/i.test(msg)
  ) {
    return new GeminiServiceError(
      'AI_UPSTREAM_ERROR',
      'Gemini service temporarily unavailable.',
      { transient: true }
    );
  }

  if (status === 401 || status === 403) {
    return new GeminiServiceError(
      'AI_AUTH_ERROR',
      'Gemini authentication failed on the server.',
      { transient: false }
    );
  }

  return new GeminiServiceError('AI_UPSTREAM_ERROR', 'Gemini recommendation request failed.', {
    transient: false,
  });
}

function createConcurrencyLimiter(maxConcurrent) {
  let active = 0;
  const queue = [];

  return async function runLimited(fn) {
    if (active >= maxConcurrent) {
      await new Promise((resolve) => queue.push(resolve));
    }
    active += 1;
    try {
      return await fn();
    } finally {
      active -= 1;
      const next = queue.shift();
      if (next) next();
    }
  };
}

export function createGeminiProvider({
  geminiConfig,
  sdkClient = null,
  sleep = defaultSleep,
} = {}) {
  const isConfigured = Boolean(geminiConfig?.isConfigured && (geminiConfig?.apiKey || sdkClient));
  const limitConcurrency = createConcurrencyLimiter(geminiConfig?.maxConcurrent || 3);

  let clientInstance = sdkClient;
  const getClient = () => {
    if (!clientInstance) {
      clientInstance = new GoogleGenAI({ apiKey: geminiConfig.apiKey });
    }
    return clientInstance;
  };

  async function invokeOnce(promptPayload) {
    const client = getClient();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), geminiConfig.timeoutMs);

    try {
      const interaction = await client.interactions.create(
        {
          model: geminiConfig.model,
          system_instruction: SYSTEM_INSTRUCTION,
          input: JSON.stringify(promptPayload),
          store: false,
          generation_config: {
            max_output_tokens: geminiConfig.maxOutputTokens,
            temperature: 0.1,
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: GEMINI_RESPONSE_JSON_SCHEMA,
          },
        },
        {
          timeout_ms: geminiConfig.timeoutMs,
          signal: controller.signal,
          retries: { strategy: 'none' },
        }
      );

      const rawText = interaction?.output_text ?? '';
      return parseAndValidateGeminiOutput(rawText);
    } catch (error) {
      if (
        error?.code === 'AI_MALFORMED_OUTPUT' ||
        error?.code === 'AI_INVALID_OUTPUT' ||
        error?.code === 'AI_RESPONSE_TOO_LARGE'
      ) {
        throw new GeminiServiceError(error.code, error.message, { transient: false });
      }
      throw classifySdkError(error);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    isConfigured() {
      return isConfigured;
    },

    getStatus() {
      return {
        configured: isConfigured,
        status: isConfigured ? 'ready' : 'unavailable',
        model: isConfigured ? geminiConfig.model : null,
      };
    },

    async suggestBedCategory(promptPayload) {
      if (!isConfigured) {
        throw new GeminiServiceError(
          'AI_NOT_CONFIGURED',
          'Gemini AI is not configured on the server.'
        );
      }

      return limitConcurrency(async () => {
        let lastError;
        const maxAttempts = (geminiConfig.maxRetries ?? 2) + 1;

        for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
          try {
            return await invokeOnce(promptPayload);
          } catch (error) {
            lastError = error;
            if (!error.transient || attempt === maxAttempts - 1) {
              throw error;
            }
            const backoffMs = Math.min(2000, 200 * 2 ** attempt);
            await sleep(backoffMs);
          }
        }

        throw lastError;
      });
    },
  };
}
