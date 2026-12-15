import mongoose from 'mongoose';
import { DEFAULT_SIGNUP_ROLE, USER_ROLES } from '../config/constants.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_REGEX = /^[a-zA-Z0-9_.-]+$/;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Full name is required.'],
      trim: true,
      minlength: [2, 'Full name must be at least 2 characters.'],
      maxlength: [100, 'Full name must be at most 100 characters.'],
    },
    username: {
      type: String,
      required: [true, 'Username is required.'],
      trim: true,
      minlength: [3, 'Username must be at least 3 characters.'],
      maxlength: [40, 'Username must be at most 40 characters.'],
      match: [USERNAME_REGEX, 'Username may only contain letters, numbers, dots, underscores, and hyphens.'],
    },
    usernameNormalized: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
    },
    email: {
      type: String,
      required: [true, 'Email is required.'],
      trim: true,
      lowercase: true,
      maxlength: [254, 'Email must be at most 254 characters.'],
      match: [EMAIL_REGEX, 'Please enter a valid email address.'],
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      required: true,
      enum: {
        values: USER_ROLES,
        message: 'Role must be one of Nurse, Doctor, Hospital Staff, or Administrator.',
      },
      default: DEFAULT_SIGNUP_ROLE,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    tokenVersion: {
      type: Number,
      default: 0,
      select: false,
    },
    passwordResetTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    passwordResetExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        delete ret.passwordResetTokenHash;
        delete ret.passwordResetExpiresAt;
        delete ret.tokenVersion;
        delete ret.usernameNormalized;
        return ret;
      },
    },
    toObject: {
      transform: (_doc, ret) => {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        delete ret.passwordResetTokenHash;
        delete ret.passwordResetExpiresAt;
        delete ret.tokenVersion;
        delete ret.usernameNormalized;
        return ret;
      },
    },
  }
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ usernameNormalized: 1 }, { unique: true });
userSchema.index({ role: 1 });
userSchema.index({ passwordResetTokenHash: 1 }, { sparse: true });

userSchema.pre('validate', function syncNormalizedUsername(next) {
  if (typeof this.username === 'string') {
    this.username = this.username.trim();
    this.usernameNormalized = this.username.toLowerCase();
  }
  if (typeof this.email === 'string') {
    this.email = this.email.trim().toLowerCase();
  }
  next();
});

userSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: String(this._id),
    name: this.name,
    username: this.username,
    email: this.email,
    role: this.role,
    isActive: this.isActive,
    lastLoginAt: this.lastLoginAt,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const User = mongoose.model('User', userSchema);
