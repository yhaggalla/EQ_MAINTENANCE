/**
 * Portal session recovery for EQ & FAC Asset Management, following the current Portal and Safety clients:
 * - The access and refresh tokens are HttpOnly cookies owned by Identity; this code never sees, stores or logs them.
 * - The browser CSRF value is kept in memory only (never in web storage) and fetched from the Portal on demand.
 * - One shared refresh at a time (GET /auth/session/csrf, then POST /auth/session/refresh); after it the refresh CSRF value is
 *   the session's current CSRF value.
 * - Access status (signed-out, password-change-required, denied, pending, failed, conflict, ready) comes from the Portal: only
 *   a 200, or a 404 carrying `denied`, is a status. A Portal failure (network, 5xx, another 2xx, malformed or unknown answer)
 *   is reported as a PortalRequestError, never as a status, so an outage is not shown as "No access" (R03 F7).
 * - Sign-out resolves only after the Portal confirmed the revocation (204) or confirmed that no session exists; any other
 *   answer rejects with a PortalSignOutError, because the session may still be active (R03 F3).
 */

export type AccessStatusCode = 'signed-out' | 'password-change-required' | 'denied' | 'pending' | 'failed' | 'conflict' | 'ready';

export interface AccessStatus {
  status: AccessStatusCode;
  correlationId: string | null;
  errorCode: string | null;
}

export interface PortalSession {
  /** In-memory CSRF value for unsafe EQ requests (fetched once, rotated by the Portal when needed). */
  getCsrf(): Promise<string>;
  /** Forgets the value if it is still the one that failed, so the next unsafe request fetches a fresh one. */
  forgetCsrf(failed: string | null): void;
  /** One shared Portal refresh; rejects when the refresh session has ended too. */
  refresh(): Promise<void>;
  /** Rejects with a PortalRequestError when the Portal did not give a usable answer (transient, not a status). */
  accessStatus(signal?: AbortSignal): Promise<AccessStatus>;
  /**
   * Portal logout (refresh CSRF + POST /auth/session/logout). Resolves `signed-out` after the Portal confirmed the revocation,
   * or `no-session` when the Portal confirmed there is no session to end; otherwise rejects with a PortalSignOutError.
   * Always forgets the in-memory value.
   */
  logout(): Promise<SignOutOutcome>;
}

export type SignOutOutcome = 'signed-out' | 'no-session';

export class PortalRequestError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'PortalRequestError';
    this.status = status;
  }
}

/**
 * Sign-out was not confirmed, so the Portal session may still be active. `rejected`: the Portal refused the request (for example
 * 403 for a stale CSRF value); `unavailable`: 5xx, a redirect or an unexpected answer; `network`: the Portal was not reached;
 * `unconfirmed`: no refresh session was found but the browser still holds an access session the Portal accepts.
 */
export class PortalSignOutError extends Error {
  readonly reason: 'rejected' | 'unavailable' | 'network' | 'unconfirmed';
  readonly status: number;
  constructor(reason: PortalSignOutError['reason'], status: number) {
    super('Sign-out could not be confirmed. The Portal session may still be active.');
    this.name = 'PortalSignOutError';
    this.reason = reason;
    this.status = status;
  }
}

const STATUSES: readonly AccessStatusCode[] = ['signed-out', 'password-change-required', 'denied', 'pending', 'failed', 'conflict', 'ready'];

export const PORTAL = {
  csrf: '/auth/csrf',
  refreshCsrf: '/auth/session/csrf',
  refresh: '/auth/session/refresh',
  logout: '/auth/session/logout',
  accessStatus: '/auth/applications/eq-maintenance/access-status',
} as const;

export function createPortalSession(fetchImpl: typeof fetch = (...a) => fetch(...a)): PortalSession {
  let csrf: string | null = null;
  let csrfRequest: Promise<string> | null = null;
  let refreshing: Promise<void> | null = null;

  async function readCsrf(path: string): Promise<string> {
    const response = await fetchImpl(path, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } });
    if (!response.ok) throw new PortalRequestError(response.status, 'The Portal session could not be verified.');
    const body = (await response.json().catch(() => null)) as { csrfToken?: unknown } | null;
    if (typeof body?.csrfToken !== 'string' || body.csrfToken.length < 32) {
      throw new PortalRequestError(500, 'The Portal returned an invalid browser-verification response.');
    }
    return body.csrfToken;
  }

  async function refresh(): Promise<void> {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      csrf = null;
      try {
        const refreshCsrf = await readCsrf(PORTAL.refreshCsrf);
        const response = await fetchImpl(PORTAL.refresh, {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { Accept: 'application/json', 'X-CICT-CSRF': refreshCsrf },
        });
        if (!response.ok) throw new PortalRequestError(response.status, 'The Portal session could not be refreshed.');
        csrf = refreshCsrf;
      } catch (error) {
        csrf = null;
        throw error;
      }
    })();
    try {
      await refreshing;
    } finally {
      refreshing = null;
    }
  }

  async function getCsrf(): Promise<string> {
    if (csrf) return csrf;
    if (refreshing) {
      await refreshing;
      if (csrf) return csrf;
    }
    if (csrfRequest) return csrfRequest;
    csrfRequest = (async () => {
      try {
        csrf = await readCsrf(PORTAL.csrf);
        return csrf;
      } catch (error) {
        if (!(error instanceof PortalRequestError) || error.status !== 401) throw error;
        await refresh();
        if (!csrf) throw new PortalRequestError(401, 'A valid Portal session is required.');
        return csrf;
      }
    })();
    try {
      return await csrfRequest;
    } finally {
      csrfRequest = null;
    }
  }

  /**
   * GET /auth/applications/eq-maintenance/access-status. The Portal answers exactly 200 with a status, or 404 with `denied` for
   * an application it does not know (API_CONTRACT s1.2). Anything else (network failure, another 2xx even with a known status,
   * 5xx, another 4xx, a redirect, a body that is not the contract's JSON or an unknown status value) is a PortalRequestError:
   * the access state is unknown, not "denied" (R03 F7 and its residual). A non-contract success answer is reported as 502.
   */
  async function accessStatus(signal?: AbortSignal): Promise<AccessStatus> {
    let response: Response;
    try {
      response = await fetchImpl(PORTAL.accessStatus, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: signal ?? null,
      });
    } catch (error) {
      if (isAbort(error)) throw error;
      throw new PortalRequestError(0, 'The Portal could not be reached to check your access.');
    }
    const body = (await response.json().catch(() => null)) as { status?: unknown; correlationId?: unknown; errorCode?: unknown } | null;
    const status = STATUSES.find((s) => s === body?.status);
    const answered = !response.redirected && (response.status === 200 || (response.status === 404 && status === 'denied'));
    if (!answered || !status) {
      throw new PortalRequestError(response.ok || response.status === 0 ? 502 : response.status, 'The Portal did not return a usable access status.');
    }
    return {
      status,
      correlationId: typeof body?.correlationId === 'string' ? body.correlationId : null,
      errorCode: typeof body?.errorCode === 'string' ? body.errorCode : null,
    };
  }

  /** A fresh refresh-session CSRF value, or `no-session` when the Portal finds no session for the browser's cookies (401). */
  async function freshRefreshCsrf(): Promise<string | 'no-session'> {
    try {
      return await readCsrf(PORTAL.refreshCsrf);
    } catch (error) {
      if (error instanceof PortalRequestError) {
        if (error.status === 401) return 'no-session';
        throw new PortalSignOutError(error.status >= 500 ? 'unavailable' : 'rejected', error.status);
      }
      throw new PortalSignOutError('network', 0);
    }
  }

  async function postLogout(token: string): Promise<Response> {
    try {
      return await fetchImpl(PORTAL.logout, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json', 'X-CICT-CSRF': token },
      });
    } catch {
      throw new PortalSignOutError('network', 0);
    }
  }

  /**
   * Identity's POST /auth/session/logout revokes the refresh session and deletes both cookies, answering 204; it answers 403
   * before clearing anything when the Origin or the CSRF value is wrong. GET /auth/session/csrf answers 401 only when the
   * Portal finds no session for the browser's cookies. That alone does not prove the browser is signed out (an access cookie
   * of a session revoked elsewhere stays valid for its few remaining minutes), so it is confirmed by the access status, which
   * reports `signed-out` only when the browser presents no valid access session.
   */
  async function signOut(): Promise<SignOutOutcome> {
    for (let attempt = 0; ; attempt++) {
      const token = await freshRefreshCsrf();
      if (token === 'no-session') return confirmNoSession();
      const response = await postLogout(token);
      if (response.status === 204 && !response.redirected) return 'signed-out';
      // One retry with a fresh value: another tab or request may have rotated the session's CSRF value in between.
      if (response.status === 403 && attempt === 0) continue;
      throw new PortalSignOutError(response.status >= 400 && response.status < 500 ? 'rejected' : 'unavailable', response.status);
    }
  }

  async function confirmNoSession(): Promise<SignOutOutcome> {
    let access: AccessStatus;
    try {
      access = await accessStatus();
    } catch (error) {
      const status = error instanceof PortalRequestError ? error.status : 0;
      throw new PortalSignOutError(status === 0 ? 'network' : 'unavailable', status);
    }
    if (access.status === 'signed-out') return 'no-session';
    throw new PortalSignOutError('unconfirmed', 401);
  }

  return {
    getCsrf,
    forgetCsrf(failed) {
      if (failed === null || csrf === failed) csrf = null;
    },
    refresh,
    accessStatus,
    async logout() {
      try {
        return await signOut();
      } finally {
        csrf = null;
      }
    },
  };
}

function isAbort(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError';
}
