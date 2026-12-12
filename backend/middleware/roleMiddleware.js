const { AppError } = require("./errorMiddleware");

/**
 * Restrict route access to specific hospital staff roles.
 */
function authorizeRoles(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, "Authentication required."));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(
          403,
          `Access denied. Required role: ${allowedRoles.join(" or ")}.`
        )
      );
    }

    return next();
  };
}

module.exports = { authorizeRoles };
