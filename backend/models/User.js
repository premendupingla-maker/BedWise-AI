const mongoose = require("mongoose");
const bcrypt = require("bcrypt");

const VALID_ROLES = ["Admin", "Doctor", "Nurse", "Receptionist"];
const VALID_STATUSES = ["Active", "Inactive", "Suspended"];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, "Full name is required."],
      trim: true,
      minlength: [2, "Full name must be at least 2 characters."],
      maxlength: [100, "Full name cannot exceed 100 characters."],
    },
    email: {
      type: String,
      required: [true, "Work email is required."],
      unique: true,
      lowercase: true,
      trim: true,
      match: [EMAIL_REGEX, "Provide a valid email address."],
    },
    passwordHash: {
      type: String,
      required: [true, "Password hash is required."],
      select: false,
    },
    role: {
      type: String,
      required: [true, "Hospital role is required."],
      enum: {
        values: VALID_ROLES,
        message: "Role must be Admin, Doctor, Nurse, or Receptionist.",
      },
    },
    accountStatus: {
      type: String,
      enum: {
        values: VALID_STATUSES,
        message: "Invalid account status.",
      },
      default: "Active",
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

userSchema.methods.comparePassword = async function comparePassword(
  candidatePassword
) {
  if (!candidatePassword || !this.passwordHash) {
    return false;
  }
  return bcrypt.compare(candidatePassword, this.passwordHash);
};

userSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id.toString(),
    fullName: this.fullName,
    email: this.email,
    role: this.role,
    accountStatus: this.accountStatus,
    lastLoginAt: this.lastLoginAt,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

const User = mongoose.model("User", userSchema);

module.exports = {
  User,
  VALID_ROLES,
  VALID_STATUSES,
  EMAIL_REGEX,
};
