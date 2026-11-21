/**
 * Portal session recovery for EQ & FAC Asset Management, following the current Portal and Safety clients:
 * - The access and refresh tokens are HttpOnly cookies owned by Identity; this code never sees, stores or logs them.
 * - The browser CSRF value is kept in memory only (never in web storage) and fetched from the Portal on demand.
 * - One shared refresh at a time (GET /auth/session/csrf, then POST /auth/session/refresh); after it the refresh CSRF value is
 *   the session's current CSRF value.
 * - Access status (signed-out, password-change-required, denied, pending, failed, conflict, ready) comes from the Portal.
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
  accessStatus(signal?: AbortSignal): Promise<AccessStatus>;
  /** Portal logout (refresh CSRF + POST /auth/session/logout). Always forgets the in-memory value. */
  logout(): Promise<void>;
}

export class PortalRequestError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'PortalRequestError';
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

  return {
    getCsrf,
    forgetCsrf(failed) {
      if (failed === null || csrf === failed) csrf = null;
    },
    refresh,
    async accessStatus(signal) {
      const response = await fetchImpl(PORTAL.accessStatus, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: signal ?? null,
      });
      const body = (await response.json().catch(() => null)) as { status?: unknown; correlationId?: unknown; errorCode?: unknown } | null;
      const status = STATUSES.find((s) => s === body?.status) ?? 'denied';
      return {
        status,
        correlationId: typeof body?.correlationId === 'string' ? body.correlationId : null,
        errorCode: typeof body?.errorCode === 'string' ? body.errorCode : null,
      };
    },
    async logout() {
      try {
        const token = await readCsrf(PORTAL.refreshCsrf);
        await fetchImpl(PORTAL.logout, {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { Accept: 'application/json', 'X-CICT-CSRF': token },
        });
      } finally {
        csrf = null;
      }
    },
  };
}
