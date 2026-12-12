const bcrypt = require("bcrypt");
const { User, VALID_ROLES, EMAIL_REGEX } = require("../models/User");
const { signAuthToken, revokeToken } = require("../utils/token");
const { AppError } = require("../middleware/errorMiddleware");

const BCRYPT_ROUNDS = 12;

function validatePasswordStrength(password) {
  if (typeof password !== "string" || password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (password.length > 128) {
    return "Password cannot exceed 128 characters.";
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "Password must include at least one letter and one number.";
  }
  return null;
}

/**
 * POST /api/auth/register
 * Register a new hospital staff member (Admin, Doctor, Nurse, or Receptionist).
 */
async function register(req, res, next) {
  try {
    const rawFullName = req.body?.fullName;
    const rawEmail = req.body?.email;
    const rawRole = req.body?.role;
    const password = req.body?.password;

    const fullName =
      typeof rawFullName === "string" ? rawFullName.trim() : "";
    const email =
      typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
    const role = typeof rawRole === "string" ? rawRole.trim() : "";

    if (fullName.length < 2 || fullName.length > 100) {
      throw new AppError(
        400,
        "Full name must be between 2 and 100 characters."
      );
    }

    if (!EMAIL_REGEX.test(email)) {
      throw new AppError(400, "Enter a valid work email address.");
    }

    if (!VALID_ROLES.includes(role)) {
      throw new AppError(
        400,
        "Role must be Admin, Doctor, Nurse, or Receptionist."
      );
    }

    const passwordError = validatePasswordStrength(password);
    if (passwordError) {
      throw new AppError(400, passwordError);
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      throw new AppError(409, "An account with this email already exists.");
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const user = await User.create({
      fullName,
      email,
      passwordHash,
      role,
      accountStatus: "Active",
    });

    res.status(201).json({
      success: true,
      message: "Staff account registered successfully.",
      user: user.toSafeJSON(),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/login
 * Authenticate hospital staff credentials and issue a signed JWT.
 */
async function login(req, res, next) {
  try {
    const rawEmail = req.body?.email;
    const password = req.body?.password;

    const email =
      typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";

    if (!EMAIL_REGEX.test(email)) {
      throw new AppError(400, "Enter a valid hospital email address.");
    }

    if (typeof password !== "string" || password.length === 0) {
      throw new AppError(400, "Password is required.");
    }

    const user = await User.findOne({ email }).select("+passwordHash");
    if (!user) {
      throw new AppError(401, "Invalid email or password.");
    }

    const isPasswordValid = await user.comparePassword(password);
    if (!isPasswordValid) {
      throw new AppError(401, "Invalid email or password.");
    }

    if (user.accountStatus !== "Active") {
      throw new AppError(
        403,
        `Account is ${user.accountStatus.toLowerCase()}. Contact a hospital administrator.`
      );
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = signAuthToken(user);

    res.status(200).json({
      success: true,
      message: "Sign-in successful.",
      token,
      user: user.toSafeJSON(),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/auth/profile
 * Return the authenticated staff member's profile.
 */
async function getProfile(req, res, next) {
  try {
    res.status(200).json({
      success: true,
      user: req.user.toSafeJSON(),
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/logout
 * Revoke the active JWT so it cannot be reused after sign-out.
 */
async function logout(req, res, next) {
  try {
    revokeToken(req.auth.token, req.auth.decoded);
    res.status(200).json({
      success: true,
      message: "Signed out successfully.",
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  register,
  login,
  getProfile,
  logout,
};
