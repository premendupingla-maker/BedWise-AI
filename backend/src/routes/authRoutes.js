import { Router } from 'express';
import { validateBody } from '../middleware/validate.js';
import {
  adminCreateUserSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
  signinSchema,
  signupSchema,
} from '../validation/authSchemas.js';

export function createAuthRouter({
  authController,
  authRateLimiter,
  requireAuth,
  requireRole,
  requireCsrf,
  requireCsrfIfAuthenticated,
}) {
  const router = Router();

  router.get('/csrf-token', authController.getCsrfToken);
  router.post('/signup', authRateLimiter, validateBody(signupSchema), authController.signup);
  router.post('/signin', authRateLimiter, validateBody(signinSchema), authController.signin);
  router.post('/signout', requireCsrfIfAuthenticated, authController.signout);
  router.get('/me', requireAuth, authController.me);
  router.post(
    '/password-reset-request',
    authRateLimiter,
    validateBody(passwordResetRequestSchema),
    authController.requestPasswordReset
  );
  router.post(
    '/password-reset-confirm',
    authRateLimiter,
    validateBody(passwordResetConfirmSchema),
    authController.confirmPasswordReset
  );
  router.post(
    '/admin/users',
    requireAuth,
    requireRole('Administrator'),
    requireCsrf,
    validateBody(adminCreateUserSchema),
    authController.adminCreateUser
  );

  return router;
}
