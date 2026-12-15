const DEFAULT_API_BASE_URL = 'http://localhost:4000/api/v1';
const CSRF_COOKIE_NAME = 'bedwise_csrf_token';
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export class ApiClientError extends Error {
  constructor(message, { status = 0, code = 'API_ERROR', details = undefined } = {}) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getApiBaseUrl(env = import.meta?.env) {
  const raw = env?.VITE_API_BASE_URL || DEFAULT_API_BASE_URL;
  return String(raw).trim().replace(/\/+$/, '');
}

export function readCookie(name, cookieString = typeof document !== 'undefined' ? document.cookie : '') {
  if (!cookieString) return '';
  const prefix = `${name}=`;
  for (const part of cookieString.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return '';
}

export function createApiClient({
  baseUrl = getApiBaseUrl(),
  fetchImpl = (...args) => globalThis.fetch(...args),
  onUnauthorized = null,
  readCookieImpl = readCookie,
} = {}) {
  let cachedCsrfToken = '';

  const getCsrfToken = () => cachedCsrfToken || readCookieImpl(CSRF_COOKIE_NAME);
  const setCsrfToken = (token) => {
    cachedCsrfToken = token || '';
  };

  async function request(path, { method = 'GET', body = undefined, headers = {}, skipUnauthorizedHook = false } = {}) {
    const normalizedMethod = method.toUpperCase();
    const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const requestHeaders = { ...headers };

    if (body !== undefined && !requestHeaders['Content-Type']) {
      requestHeaders['Content-Type'] = 'application/json';
    }

    if (STATE_CHANGING_METHODS.has(normalizedMethod)) {
      let csrfToken = getCsrfToken();
      if (!csrfToken && path !== '/auth/signin' && path !== '/auth/signup' && path !== '/auth/password-reset-request') {
        const csrfRes = await fetchImpl(`${baseUrl}/auth/csrf-token`, {
          method: 'GET',
          credentials: 'include',
        });
        if (csrfRes.ok) {
          const csrfPayload = await csrfRes.json().catch(() => null);
          csrfToken = csrfPayload?.data?.csrfToken || getCsrfToken();
          if (csrfToken) setCsrfToken(csrfToken);
        }
      }
      if (csrfToken) {
        requestHeaders['X-CSRF-Token'] = csrfToken;
      }
    }

    let response;
    try {
      response = await fetchImpl(url, {
        method: normalizedMethod,
        credentials: 'include',
        headers: requestHeaders,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new ApiClientError('Unable to reach the BedWise AI backend server.', {
        status: 0,
        code: 'NETWORK_ERROR',
      });
    }

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (payload?.meta?.csrfToken) {
      setCsrfToken(payload.meta.csrfToken);
    } else if (payload?.data?.csrfToken) {
      setCsrfToken(payload.data.csrfToken);
    }

    if (!response.ok || payload?.success === false) {
      if (response.status === 401 && !skipUnauthorizedHook && typeof onUnauthorized === 'function') {
        onUnauthorized();
      }
      const errInfo = payload?.error || {};
      throw new ApiClientError(
        errInfo.message || `Request failed with status ${response.status}.`,
        {
          status: response.status,
          code: errInfo.code || 'HTTP_ERROR',
          details: errInfo.details,
        }
      );
    }

    return payload;
  }

  return {
    get: (path, options) => request(path, { ...options, method: 'GET' }),
    post: (path, body, options) => request(path, { ...options, method: 'POST', body }),
    patch: (path, body, options) => request(path, { ...options, method: 'PATCH', body }),
    setCsrfToken,
    getCsrfToken,
  };
}

let unauthorizedHandler = null;

export function registerUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

export const api = createApiClient({
  onUnauthorized: () => {
    if (typeof unauthorizedHandler === 'function') {
      unauthorizedHandler();
    }
  },
});
