import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

export function signAccessToken(user, jwtConfig) {
  const payload = {
    sub: String(user.id || user._id),
    role: user.role,
    tokenVersion: user.tokenVersion ?? 0,
  };

  return jwt.sign(payload, jwtConfig.secret, {
    algorithm: 'HS256',
    expiresIn: jwtConfig.expiresIn,
  });
}

export function verifyAccessToken(token, jwtConfig) {
  return jwt.verify(token, jwtConfig.secret, {
    algorithms: ['HS256'],
  });
}

export function generateCsrfToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function generateResetToken() {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashResetToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashResetToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export function setAuthCookies(res, accessToken, csrfToken, cookieConfig) {
  res.cookie(cookieConfig.authName, accessToken, {
    httpOnly: true,
    secure: cookieConfig.secure,
    sameSite: cookieConfig.sameSite,
    maxAge: cookieConfig.maxAgeMs,
    path: '/',
  });

  setCsrfCookie(res, csrfToken, cookieConfig);
}

export function setCsrfCookie(res, csrfToken, cookieConfig) {
  res.cookie(cookieConfig.csrfName, csrfToken, {
    httpOnly: false,
    secure: cookieConfig.secure,
    sameSite: cookieConfig.sameSite,
    maxAge: cookieConfig.maxAgeMs,
    path: '/',
  });
}

export function clearAuthCookies(res, cookieConfig) {
  res.clearCookie(cookieConfig.authName, {
    httpOnly: true,
    secure: cookieConfig.secure,
    sameSite: cookieConfig.sameSite,
    path: '/',
  });

  res.clearCookie(cookieConfig.csrfName, {
    httpOnly: false,
    secure: cookieConfig.secure,
    sameSite: cookieConfig.sameSite,
    path: '/',
  });
}
