import { loginUrl } from './paths';

/** Indirection so tests can observe full-page navigations that jsdom cannot perform. */
export const portalNavigation = { assign: (url: string) => window.location.assign(url) };

const REDIRECT_KEY = 'eq-maintenance:portal-sign-in-redirect';
const REDIRECT_WINDOW_MS = 2 * 60 * 1000;

/**
 * A protected EQ page opened without a session goes to the Portal sign-in once and comes back to the same page (AUTH01, AUTH05).
 * If the same target was already tried within two minutes (for example a Portal user whose EQ access is not ready), the page
 * explains instead of bouncing between the two applications. Only the target path and a time are stored; never a credential.
 * Returns false when it did not navigate.
 */
export function redirectToPortalSignIn(returnPath: string): boolean {
  const target = loginUrl(returnPath);
  try {
    const previous = JSON.parse(window.sessionStorage.getItem(REDIRECT_KEY) ?? 'null') as { target?: string; at?: number } | null;
    if (previous?.target === target && typeof previous.at === 'number' && Date.now() - previous.at < REDIRECT_WINDOW_MS) return false;
    window.sessionStorage.setItem(REDIRECT_KEY, JSON.stringify({ target, at: Date.now() }));
  } catch {
    return false;
  }
  portalNavigation.assign(target);
  return true;
}

/** Called once a session works again, so a later expiry can redirect immediately. */
export function clearPortalRedirectGuard(): void {
  try {
    window.sessionStorage.removeItem(REDIRECT_KEY);
  } catch {
    // Storage may be blocked; the guard then never engages.
  }
}
