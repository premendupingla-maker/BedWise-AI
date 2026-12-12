const { User } = require("../models/User");
const { verifyAuthToken } = require("../utils/token");
const { AppError } = require("./errorMiddleware");

/**
 * Verify Bearer JWT authentication and load active staff user onto req.user.
 */
async function protect(req, _res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    if (!authHeader.startsWith("Bearer ")) {
      throw new AppError(
        401,
        "Authentication required. Provide a valid Bearer token."
      );
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError(401, "Authentication token is missing.");
    }

    const decoded = verifyAuthToken(token);
    const user = await User.findById(decoded.sub);

    if (!user) {
      throw new AppError(401, "Authenticated user account no longer exists.");
    }

    if (user.accountStatus !== "Active") {
      throw new AppError(
        403,
        `Account is ${user.accountStatus.toLowerCase()}. Contact a hospital administrator.`
      );
    }

    req.user = user;
    req.auth = { token, decoded };
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { protect };
