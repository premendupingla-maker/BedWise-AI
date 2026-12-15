import bcrypt from 'bcryptjs';
import {
  DEFAULT_SIGNUP_ROLE,
  PUBLIC_SIGNUP_ROLES,
  USER_ROLES,
} from '../config/constants.js';
import { ApiError } from '../utils/ApiError.js';
import {
  generateCsrfToken,
  generateResetToken,
  hashResetToken,
  signAccessToken,
} from './tokenService.js';

const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('bedwise-dummy-timing-check-password', 10);

export async function hashPassword(plainPassword, saltRounds = 12) {
  return bcrypt.hash(plainPassword, saltRounds);
}

export async function verifyPassword(plainPassword, passwordHash) {
  return bcrypt.compare(plainPassword, passwordHash);
}

function toSafeUser(user) {
  if (typeof user.toSafeJSON === 'function') {
    return user.toSafeJSON();
  }
  return {
    id: String(user.id || user._id),
    name: user.name,
    username: user.username,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function createAuthService({ config, userRepo, mailService }) {
  return {
    async signup({ name, username, email, password, role }) {
      if (role === 'Administrator') {
        throw new ApiError(
          403,
          'ROLE_NOT_ALLOWED',
          'Administrator accounts cannot be self-assigned during public signup.'
        );
      }

      if (role !== undefined && !PUBLIC_SIGNUP_ROLES.includes(role)) {
        throw new ApiError(400, 'INVALID_ROLE', 'Requested role is not allowed for signup.');
      }

      const assignedRole = role || DEFAULT_SIGNUP_ROLE;
      const normalizedUsername = username.trim();
      const usernameNormalized = normalizedUsername.toLowerCase();
      const normalizedEmail = email.trim().toLowerCase();

      const existing = await userRepo.findDuplicate({
        email: normalizedEmail,
        usernameNormalized,
      });

      if (existing) {
        throw new ApiError(
          409,
          'DUPLICATE_USER',
          'An account with that username or email already exists.'
        );
      }

      const passwordHash = await hashPassword(password, config.bcryptSaltRounds);

      let user;
      try {
        user = await userRepo.createUser({
          name: name.trim(),
          username: normalizedUsername,
          usernameNormalized,
          email: normalizedEmail,
          passwordHash,
          role: assignedRole,
          isActive: true,
          tokenVersion: 0,
        });
      } catch (err) {
        if (err?.code === 11000) {
          throw new ApiError(
            409,
            'DUPLICATE_USER',
            'An account with that username or email already exists.'
          );
        }
        throw err;
      }

      const accessToken = signAccessToken(user, config.jwt);
      const csrfToken = generateCsrfToken();

      return {
        user: toSafeUser(user),
        accessToken,
        csrfToken,
      };
    },

    async signin({ identifier, password }) {
      const normalizedIdentifier = identifier.trim().toLowerCase();
      const user = await userRepo.findByIdentifierForAuth(normalizedIdentifier);

      const candidateHash = user?.passwordHash || DUMMY_PASSWORD_HASH;
      const passwordValid = await verifyPassword(password, candidateHash);

      if (!user || !user.isActive || !passwordValid) {
        throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid credentials.');
      }

      user.lastLoginAt = new Date();
      await userRepo.saveUser(user);

      const accessToken = signAccessToken(user, config.jwt);
      const csrfToken = generateCsrfToken();

      return {
        user: toSafeUser(user),
        accessToken,
        csrfToken,
      };
    },

    async createUserByAdmin({ name, username, email, password, role }) {
      if (!USER_ROLES.includes(role)) {
        throw new ApiError(400, 'INVALID_ROLE', 'Invalid staff role.');
      }

      const normalizedUsername = username.trim();
      const usernameNormalized = normalizedUsername.toLowerCase();
      const normalizedEmail = email.trim().toLowerCase();

      const existing = await userRepo.findDuplicate({
        email: normalizedEmail,
        usernameNormalized,
      });

      if (existing) {
        throw new ApiError(
          409,
          'DUPLICATE_USER',
          'An account with that username or email already exists.'
        );
      }

      const passwordHash = await hashPassword(password, config.bcryptSaltRounds);

      let user;
      try {
        user = await userRepo.createUser({
          name: name.trim(),
          username: normalizedUsername,
          usernameNormalized,
          email: normalizedEmail,
          passwordHash,
          role,
          isActive: true,
          tokenVersion: 0,
        });
      } catch (err) {
        if (err?.code === 11000) {
          throw new ApiError(
            409,
            'DUPLICATE_USER',
            'An account with that username or email already exists.'
          );
        }
        throw err;
      }

      return {
        user: toSafeUser(user),
      };
    },

    async requestPasswordReset({ email }) {
      const normalizedEmail = email.trim().toLowerCase();
      const user = await userRepo.findByEmailForReset(normalizedEmail);

      if (user) {
        const { rawToken, tokenHash } = generateResetToken();
        const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

        user.passwordResetTokenHash = tokenHash;
        user.passwordResetExpiresAt = expiresAt;
        await userRepo.saveUser(user);

        await mailService.sendPasswordReset({
          to: user.email,
          name: user.name,
          resetToken: rawToken,
          expiresAt,
        });
      }

      return {
        accepted: true,
        emailDeliveryConfigured: mailService.isConfigured(),
      };
    },

    async confirmPasswordReset({ token, password }) {
      const tokenHash = hashResetToken(token.trim());
      const user = await userRepo.findByValidResetTokenHash(tokenHash, new Date());

      if (!user) {
        throw new ApiError(
          400,
          'INVALID_RESET_TOKEN',
          'Password reset token is invalid or expired.'
        );
      }

      user.passwordHash = await hashPassword(password, config.bcryptSaltRounds);
      user.passwordResetTokenHash = null;
      user.passwordResetExpiresAt = null;
      user.tokenVersion = (user.tokenVersion ?? 0) + 1;

      await userRepo.saveUser(user);

      return {
        reset: true,
      };
    },
  };
}
