import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  MONGODB_URI: z
    .string({ required_error: 'MONGODB_URI is required.' })
    .trim()
    .min(1, 'MONGODB_URI is required.')
    .refine(
      (value) => value.startsWith('mongodb://') || value.startsWith('mongodb+srv://'),
      'MONGODB_URI must start with mongodb:// or mongodb+srv://'
    ),
  CORS_ORIGIN: z.string().trim().optional(),
  JWT_SECRET: z
    .string({ required_error: 'JWT_SECRET is required.' })
    .min(32, 'JWT_SECRET must be at least 32 characters long.'),
  JWT_EXPIRES_IN: z.string().trim().min(1).default('1d'),
  AUTH_COOKIE_NAME: z.string().trim().min(1).default('bedwise_access_token'),
  CSRF_COOKIE_NAME: z.string().trim().min(1).default('bedwise_csrf_token'),
  COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  BCRYPT_SALT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(15 * 60 * 1000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(20),
  EMAIL_PROVIDER: z.enum(['none', 'smtp']).default('none'),
  EMAIL_FROM: z.string().trim().optional().default(''),
  SMTP_HOST: z.string().trim().optional().default(''),
  SMTP_PORT: z.string().trim().optional().default(''),
  SMTP_USER: z.string().trim().optional().default(''),
  SMTP_PASS: z.string().trim().optional().default(''),
  GEMINI_API_KEY: z.string().trim().optional().default(''),
  GEMINI_MODEL: z.string().trim().min(1).default('gemini-3.8-flash'),
  GEMINI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(15000),
  GEMINI_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  GEMINI_MAX_CONCURRENT: z.coerce.number().int().min(1).max(10).default(3),
  GEMINI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(128).max(2048).default(512),
  GEMINI_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(60 * 1000),
  GEMINI_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(20),
});

export class ConfigurationError extends Error {
  constructor(message, issues = []) {
    super(message);
    this.name = 'ConfigurationError';
    this.issues = issues;
  }
}

export function loadConfig(rawEnv = process.env) {
  const parsed = envSchema.safeParse(rawEnv);

  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => ({
      key: issue.path.join('.') || 'env',
      message: issue.message,
    }));
    const summary = issues.map((item) => `- ${item.key}: ${item.message}`).join('\n');
    throw new ConfigurationError(`Invalid backend configuration:\n${summary}`, issues);
  }

  const data = parsed.data;
  const isProduction = data.NODE_ENV === 'production';

  if (isProduction && data.BCRYPT_SALT_ROUNDS < 10) {
    throw new ConfigurationError(
      'Invalid backend configuration:\n- BCRYPT_SALT_ROUNDS: Must be at least 10 in production.',
      [{ key: 'BCRYPT_SALT_ROUNDS', message: 'Must be at least 10 in production.' }]
    );
  }

  const rawCorsOrigin = data.CORS_ORIGIN ?? (isProduction ? '' : 'http://localhost:5173');
  const corsOrigins = rawCorsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (isProduction && corsOrigins.length === 0) {
    throw new ConfigurationError(
      'Invalid backend configuration:\n- CORS_ORIGIN: CORS_ORIGIN is required in production.',
      [{ key: 'CORS_ORIGIN', message: 'CORS_ORIGIN is required in production.' }]
    );
  }

  const mailConfigured =
    data.EMAIL_PROVIDER !== 'none' &&
    Boolean(data.EMAIL_FROM && data.SMTP_HOST && data.SMTP_PORT);

  return Object.freeze({
    nodeEnv: data.NODE_ENV,
    isProduction,
    isTest: data.NODE_ENV === 'test',
    port: data.PORT,
    mongoUri: data.MONGODB_URI,
    corsOrigins,
    jwt: Object.freeze({
      secret: data.JWT_SECRET,
      expiresIn: data.JWT_EXPIRES_IN,
    }),
    cookies: Object.freeze({
      authName: data.AUTH_COOKIE_NAME,
      csrfName: data.CSRF_COOKIE_NAME,
      sameSite: data.COOKIE_SAMESITE,
      secure: isProduction || data.COOKIE_SAMESITE === 'none',
      maxAgeMs: 24 * 60 * 60 * 1000,
    }),
    bcryptSaltRounds: data.BCRYPT_SALT_ROUNDS,
    rateLimit: Object.freeze({
      windowMs: data.AUTH_RATE_LIMIT_WINDOW_MS,
      max: data.AUTH_RATE_LIMIT_MAX,
    }),
    mail: Object.freeze({
      provider: data.EMAIL_PROVIDER,
      isConfigured: mailConfigured,
      from: data.EMAIL_FROM,
      smtpHost: data.SMTP_HOST,
      smtpPort: data.SMTP_PORT ? Number(data.SMTP_PORT) : null,
      smtpUser: data.SMTP_USER,
      smtpPass: data.SMTP_PASS,
    }),
    gemini: Object.freeze({
      isConfigured: Boolean(data.GEMINI_API_KEY),
      apiKey: data.GEMINI_API_KEY,
      model: data.GEMINI_MODEL,
      timeoutMs: data.GEMINI_TIMEOUT_MS,
      maxRetries: data.GEMINI_MAX_RETRIES,
      maxConcurrent: data.GEMINI_MAX_CONCURRENT,
      maxOutputTokens: data.GEMINI_MAX_OUTPUT_TOKENS,
      rateLimitWindowMs: data.GEMINI_RATE_LIMIT_WINDOW_MS,
      rateLimitMax: data.GEMINI_RATE_LIMIT_MAX,
    }),
  });
}
