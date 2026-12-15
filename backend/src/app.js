import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { getDatabaseHealth as defaultGetDatabaseHealth } from './db/connection.js';
import { runWithOptionalTransaction } from './db/transaction.js';
import { createMongooseUserRepository } from './services/userRepository.js';
import { createMongooseHospitalRepository } from './services/hospitalRepository.js';
import { createMailService } from './services/mailService.js';
import { createAuthService } from './services/authService.js';
import { createGeminiProvider } from './services/geminiClient.js';
import { createRecommendationService } from './services/recommendationService.js';
import { createHospitalService } from './services/hospitalService.js';
import { createHealthController } from './controllers/healthController.js';
import { createAuthController } from './controllers/authController.js';
import { createPatientController } from './controllers/patientController.js';
import { createBedController } from './controllers/bedController.js';
import { createOperationsController } from './controllers/operationsController.js';
import { createHealthRouter } from './routes/healthRoutes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createPatientRouter } from './routes/patientRoutes.js';
import { createBedRouter } from './routes/bedRoutes.js';
import { createOperationsRouters } from './routes/operationsRoutes.js';
import { createApiV1Router } from './routes/index.js';
import { createRequestLogger } from './middleware/requestLogger.js';
import { createErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { createAiRateLimiter, createAuthRateLimiter } from './middleware/rateLimit.js';
import {
  createRequireAuth,
  createRequireCsrf,
  requirePermission,
  requireRole,
} from './middleware/auth.js';

export function createApp({
  config,
  userRepo = createMongooseUserRepository(),
  hospitalRepo = createMongooseHospitalRepository(),
  withTransaction = runWithOptionalTransaction,
  mailService = createMailService(config.mail),
  geminiProvider = createGeminiProvider({ geminiConfig: config.gemini }),
  scheduleBackground = undefined,
  getDatabaseHealth = defaultGetDatabaseHealth,
  loggerOptions = {},
} = {}) {
  if (!config) {
    throw new Error('createApp requires a validated config object.');
  }

  const app = express();
  app.disable('x-powered-by');

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || config.corsOrigins.includes(origin)) {
          return callback(null, true);
        }
        const err = new Error('Origin not allowed by CORS');
        err.code = 'CORS_FORBIDDEN';
        return callback(err);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'X-Request-Id'],
    })
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(cookieParser());
  app.use(
    createRequestLogger({
      silent: loggerOptions.silent ?? config.isTest,
    })
  );

  const authService = createAuthService({ config, userRepo, mailService });
  const recommendationService = createRecommendationService({
    repo: hospitalRepo,
    geminiProvider,
    ...(scheduleBackground ? { scheduleBackground } : {}),
  });
  const hospitalService = createHospitalService({
    repo: hospitalRepo,
    withTransaction,
    recommendationService,
  });

  const healthController = createHealthController({
    getDatabaseHealth,
    getAiHealth: () => geminiProvider.getStatus(),
  });
  const authController = createAuthController({ config, authService });
  const patientController = createPatientController({ hospitalService });
  const bedController = createBedController({ hospitalService });
  const operationsController = createOperationsController({
    hospitalService,
    recommendationService,
  });

  const authRateLimiter = createAuthRateLimiter(config.rateLimit);
  const aiRateLimiter = createAiRateLimiter({
    windowMs: config.gemini.rateLimitWindowMs,
    max: config.gemini.rateLimitMax,
  });
  const requireAuth = createRequireAuth(config, userRepo);
  const requireCsrf = createRequireCsrf(config, { onlyWhenAuthenticated: false });
  const requireCsrfIfAuthenticated = createRequireCsrf(config, { onlyWhenAuthenticated: true });

  const healthRouter = createHealthRouter({ healthController });
  const authRouter = createAuthRouter({
    authController,
    authRateLimiter,
    requireAuth,
    requireRole,
    requireCsrf,
    requireCsrfIfAuthenticated,
  });
  const patientRouter = createPatientRouter({
    patientController,
    requireAuth,
    requirePermission,
    requireCsrf,
  });
  const bedRouter = createBedRouter({
    bedController,
    requireAuth,
    requirePermission,
    requireCsrf,
  });
  const {
    dashboardRouter,
    escalationRouter,
    activityRouter,
    transferRouter,
    recommendationRouter,
  } = createOperationsRouters({
    operationsController,
    requireAuth,
    requirePermission,
    requireCsrf,
    aiRateLimiter,
  });

  app.use(
    '/api/v1',
    createApiV1Router({
      healthRouter,
      authRouter,
      patientRouter,
      bedRouter,
      dashboardRouter,
      escalationRouter,
      activityRouter,
      transferRouter,
      recommendationRouter,
    })
  );

  app.use(notFoundHandler);
  app.use(
    createErrorHandler({
      isProduction: config.isProduction,
      silent: loggerOptions.silent ?? config.isTest,
    })
  );

  return app;
}
