import crypto from 'node:crypto';
import { ApiError } from '../utils/ApiError.js';
import { verifyAccessToken } from '../services/tokenService.js';
import { roleHasPermission } from '../config/permissions.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function tokensEqual(a, b) {
  if (!a || !b || typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createRequireCsrf(config, { onlyWhenAuthenticated = false } = {}) {
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) {
      return next();
    }

    const authCookie = req.cookies?.[config.cookies.authName];
    if (onlyWhenAuthenticated && !authCookie) {
      return next();
    }

    const cookieToken = req.cookies?.[config.cookies.csrfName];
    const headerToken = req.get('x-csrf-token');

    if (!tokensEqual(cookieToken, headerToken)) {
      return next(new ApiError(403, 'CSRF_INVALID', 'Missing or invalid CSRF token.'));
    }

    return next();
  };
}

export function createRequireAuth(config, userRepo) {
  return async (req, _res, next) => {
    try {
      const token = req.cookies?.[config.cookies.authName];
      if (!token) {
        return next(new ApiError(401, 'AUTH_REQUIRED', 'Authentication is required.'));
      }

      let payload;
      try {
        payload = verifyAccessToken(token, config.jwt);
      } catch {
        return next(new ApiError(401, 'INVALID_TOKEN', 'Session is invalid or expired.'));
      }

      const user = await userRepo.findByIdForAuth(payload.sub);
      if (!user || !user.isActive || user.tokenVersion !== payload.tokenVersion) {
        return next(new ApiError(401, 'INVALID_TOKEN', 'Session is invalid or expired.'));
      }

      req.user = typeof user.toSafeJSON === 'function' ? user.toSafeJSON() : user;
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'AUTH_REQUIRED', 'Authentication is required.'));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new ApiError(403, 'FORBIDDEN', 'You do not have permission to perform this action.')
      );
    }

    return next();
  };
}

export function requirePermission(...requiredPermissions) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'AUTH_REQUIRED', 'Authentication is required.'));
    }

    const allowed = requiredPermissions.every((perm) =>
      roleHasPermission(req.user.role, perm)
    );

    if (!allowed) {
      return next(
        new ApiError(403, 'FORBIDDEN', 'You do not have permission to perform this action.')
      );
    }

    return next();
  };
}
