import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/apiResponse.js';
import {
  clearAuthCookies,
  generateCsrfToken,
  setAuthCookies,
  setCsrfCookie,
} from '../services/tokenService.js';

export function createAuthController({ config, authService }) {
  return {
    getCsrfToken(_req, res) {
      const csrfToken = generateCsrfToken();
      setCsrfCookie(res, csrfToken, config.cookies);

      return sendSuccess(res, 200, {
        message: 'CSRF token issued.',
        data: { csrfToken },
      });
    },

    signup: asyncHandler(async (req, res) => {
      const { user, accessToken, csrfToken } = await authService.signup(req.validatedBody);
      setAuthCookies(res, accessToken, csrfToken, config.cookies);

      return sendSuccess(res, 201, {
        message: 'Account created.',
        data: { user },
        meta: { csrfToken },
      });
    }),

    signin: asyncHandler(async (req, res) => {
      const { user, accessToken, csrfToken } = await authService.signin(req.validatedBody);
      setAuthCookies(res, accessToken, csrfToken, config.cookies);

      return sendSuccess(res, 200, {
        message: 'Signed in.',
        data: { user },
        meta: { csrfToken },
      });
    }),

    signout(_req, res) {
      clearAuthCookies(res, config.cookies);

      return sendSuccess(res, 200, {
        message: 'Signed out.',
        data: { signedOut: true },
      });
    },

    me(req, res) {
      let csrfToken = req.cookies?.[config.cookies.csrfName];
      if (!csrfToken) {
        csrfToken = generateCsrfToken();
        setCsrfCookie(res, csrfToken, config.cookies);
      }

      return sendSuccess(res, 200, {
        data: { user: req.user },
        meta: { csrfToken },
      });
    },

    requestPasswordReset: asyncHandler(async (req, res) => {
      const result = await authService.requestPasswordReset(req.validatedBody);
      const message = result.emailDeliveryConfigured
        ? 'If an account matches that email, password reset instructions have been processed.'
        : 'If an account matches that email, the password reset request was recorded. Email delivery is not configured in this environment.';

      return sendSuccess(res, 202, {
        message,
        data: result,
      });
    }),

    confirmPasswordReset: asyncHandler(async (req, res) => {
      const result = await authService.confirmPasswordReset(req.validatedBody);

      return sendSuccess(res, 200, {
        message: 'Password has been reset.',
        data: result,
      });
    }),

    adminCreateUser: asyncHandler(async (req, res) => {
      const result = await authService.createUserByAdmin(req.validatedBody);

      return sendSuccess(res, 201, {
        message: 'Staff account created by administrator.',
        data: result,
      });
    }),
  };
}
