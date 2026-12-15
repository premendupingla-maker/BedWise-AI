import { z } from 'zod';
import { USER_ROLES } from '../config/constants.js';

const USERNAME_REGEX = /^[a-zA-Z0-9_.-]+$/;

const nameField = z
  .string({ required_error: 'Full name is required.' })
  .trim()
  .min(2, 'Full name must be at least 2 characters.')
  .max(100, 'Full name must be at most 100 characters.');

const usernameField = z
  .string({ required_error: 'Username is required.' })
  .trim()
  .min(3, 'Username must be at least 3 characters.')
  .max(40, 'Username must be at most 40 characters.')
  .regex(USERNAME_REGEX, 'Username may only contain letters, numbers, dots, underscores, and hyphens.');

const emailField = z
  .string({ required_error: 'Email is required.' })
  .trim()
  .toLowerCase()
  .max(254, 'Email must be at most 254 characters.')
  .email('Please enter a valid email address.');

const passwordField = z
  .string({ required_error: 'Password is required.' })
  .min(8, 'Password must be at least 8 characters.')
  .max(128, 'Password must be at most 128 characters.');

export const signupSchema = z.object({
  name: nameField,
  username: usernameField,
  email: emailField,
  password: passwordField,
  role: z.enum(USER_ROLES).optional(),
});

export const adminCreateUserSchema = z.object({
  name: nameField,
  username: usernameField,
  email: emailField,
  password: passwordField,
  role: z.enum(USER_ROLES, {
    required_error: 'Role is required.',
    invalid_type_error: 'Role must be one of Nurse, Doctor, Hospital Staff, or Administrator.',
  }),
});

export const signinSchema = z.object({
  identifier: z
    .string({ required_error: 'Username or email is required.' })
    .trim()
    .min(1, 'Username or email is required.')
    .max(254, 'Identifier is too long.'),
  password: z
    .string({ required_error: 'Password is required.' })
    .min(1, 'Password is required.')
    .max(128, 'Password is too long.'),
});

export const passwordResetRequestSchema = z.object({
  email: emailField,
});

export const passwordResetConfirmSchema = z.object({
  token: z
    .string({ required_error: 'Reset token is required.' })
    .trim()
    .min(16, 'Reset token is invalid.')
    .max(256, 'Reset token is invalid.'),
  password: passwordField,
});
