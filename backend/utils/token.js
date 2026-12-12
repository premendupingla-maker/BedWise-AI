const crypto = require("crypto");
const jwt = require("jsonwebtoken");

// Tracks logged-out JWT IDs until their natural expiration time (unix seconds).
const revokedTokens = new Map();

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length < 16) {
    throw new Error(
      "JWT_SECRET must be configured with at least 16 characters."
    );
  }
  return secret;
}

function pruneExpiredRevocations() {
  const nowSec = Math.floor(Date.now() / 1000);
  for (const [key, exp] of revokedTokens.entries()) {
    if (exp && exp <= nowSec) {
      revokedTokens.delete(key);
    }
  }
}

/**
 * Issue a signed HS256 JWT for an authenticated staff member.
 */
function signAuthToken(user) {
  const secret = getJwtSecret();
  const expiresIn = process.env.JWT_EXPIRES_IN || "1d";

  return jwt.sign(
    {
      sub: user._id.toString(),
      role: user.role,
      email: user.email,
      jti: crypto.randomUUID(),
    },
    secret,
    {
      algorithm: "HS256",
      expiresIn,
      issuer: "bedwise-ai",
    }
  );
}

/**
 * Verify JWT signature, issuer, expiration, and logout revocation state.
 */
function verifyAuthToken(token) {
  const secret = getJwtSecret();
  const decoded = jwt.verify(token, secret, {
    algorithms: ["HS256"],
    issuer: "bedwise-ai",
  });

  pruneExpiredRevocations();

  const key = decoded.jti || token;
  if (revokedTokens.has(key)) {
    const err = new Error("Session has been signed out. Please sign in again.");
    err.statusCode = 401;
    throw err;
  }

  return decoded;
}

/**
 * Revoke a token upon logout so it cannot be reused before expiry.
 */
function revokeToken(token, decoded) {
  pruneExpiredRevocations();
  const key = decoded?.jti || token;
  const exp = decoded?.exp || Math.floor(Date.now() / 1000) + 86400;
  revokedTokens.set(key, exp);
}

function clearRevokedTokens() {
  revokedTokens.clear();
}

module.exports = {
  signAuthToken,
  verifyAuthToken,
  revokeToken,
  clearRevokedTokens,
};
