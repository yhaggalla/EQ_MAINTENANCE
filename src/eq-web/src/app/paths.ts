/** Fixed technical base path of the application (APPROVED_REQUIREMENTS s8). Must match vite `base` and the host's UsePathBase. */
export const BASE_PATH = '/eq-maintenance';
export const API_BASE = `${BASE_PATH}/api/v1`;

/** Build an API URL under /eq-maintenance/api/v1. Rejects anything that could leave the API base. */
export function apiUrl(path: string): string {
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\') || path.includes('..') || /^[a-z][a-z0-9+.-]*:/i.test(path)) {
    throw new Error('Invalid API path');
  }
  return `${API_BASE}${path}`;
}

/**
 * Resolve a static asset shipped with the SPA (public folder) against the base path. Only relative, traversal-free paths of
 * safe characters are accepted, so a data-driven value can never point at another origin or another folder.
 */
export function assetUrl(relative: string): string {
  if (!/^[A-Za-z0-9][A-Za-z0-9._\-/]*$/.test(relative) || relative.includes('..') || relative.includes('//')) {
    throw new Error('Invalid asset path');
  }
  return `${BASE_PATH}/${relative}`;
}

/** Strip the base path from a location pathname (router paths are relative to the basename). */
export function stripBase(pathname: string): string {
  return pathname.startsWith(BASE_PATH) ? pathname.slice(BASE_PATH.length) || '/' : pathname;
}

/**
 * The return path the Portal will accept after sign-in. Identity's IdentityReturnUrlValidator rejects %, #, backslash, // and
 * control characters in the decoded value, so a path that would need percent-encoding falls back to the application root (D-20).
 */
export function portalReturnPath(returnPath: string): string {
  const safe = /^\/[A-Za-z0-9_\-/.]*(\?[A-Za-z0-9_\-=&.]*)?$/.test(returnPath) && !returnPath.includes('//') && !returnPath.includes('..');
  return safe ? `${BASE_PATH}${returnPath === '/' ? '' : returnPath}` : BASE_PATH;
}

/**
 * Portal sign-in URL with a return path. The whole return path is one encoded query value (so its own ? and & survive the
 * Portal's URLSearchParams); the decoded value contains only D-20 characters and passes the Portal validator (verified in P05).
 */
export function loginUrl(returnPath: string): string {
  return `/login?returnUrl=${encodeURIComponent(portalReturnPath(returnPath))}`;
}

/** The Portal launcher (return navigation). */
export const PORTAL_HOME = '/';

/**
 * P08: same-origin URL of a protected document's content. The id must be a UUID; the browser sends the HttpOnly Portal cookie and
 * the server authorizes every request (deep links still need the normal authenticated session).
 */
export function documentContentUrl(documentId: string, disposition: 'inline' | 'attachment' = 'inline'): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(documentId)) throw new Error('Invalid document id');
  return apiUrl(`/documents/${documentId}/content?disposition=${disposition}`);
}
