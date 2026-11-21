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
 * Portal sign-in URL with a return path. The Portal's return-URL validator rejects %, #, backslash and //, so the return path
 * is dropped to the application root when it would need encoding (D-20). The final contract is verified in P05.
 */
export function loginUrl(returnPath: string): string {
  const safe = /^\/[A-Za-z0-9_\-/.]*(\?[A-Za-z0-9_\-=&.]*)?$/.test(returnPath) && !returnPath.includes('//') && !returnPath.includes('..');
  const target = safe ? `${BASE_PATH}${returnPath === '/' ? '' : returnPath}` : BASE_PATH;
  return `/login?returnUrl=${target}`;
}
