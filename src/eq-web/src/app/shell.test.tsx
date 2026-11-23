import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';

import type { EqDataSource } from '../api/dataSource';
import { ApiError } from '../api/errors';
import { createPortalSession, PORTAL, PortalRequestError, type AccessStatus } from '../api/portalSession';
import { portalNavigation } from './portalNav';
import type { RoleCode, Session } from '../api/types';
import { createEqQueryClient } from './App';
import { DataSourceContext } from './DataSourceContext';
import { buildRoutes } from './routes';

function session(roles: RoleCode[], features: string[], extra: Partial<Session['access']> = {}): Session {
  const has = (f: string) => features.includes(f);
  return {
    application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' },
    profile: { profileId: '11111111-1111-4111-8111-111111111111', userName: 'test', displayName: 'Test User', email: null },
    roles,
    access: {
      policyVersion: 1,
      features,
      sections: [
        ...(has('eq.fleet.view') || has('eq.jobs.view') ? [{ code: 'eq' as const, tabs: [...(has('eq.fleet.view') ? ['fleet' as const] : []), ...(has('eq.jobs.view') ? ['jobs' as const] : [])] }] : []),
        ...(has('fac.dashboard.view') || has('fac.jobs.view') ? [{ code: 'fac' as const, tabs: [...(has('fac.dashboard.view') ? ['dashboard' as const] : []), ...(has('fac.jobs.view') ? ['jobs' as const] : [])] }] : []),
      ],
      admin: has('admin.access'),
      noAccess: features.length === 0,
      defaultLanding: '/eq/fleet',
      ...extra,
    },
    capabilities: {},
    settings: { fleetRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo', sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60 },
    businessDate: '2026-11-21',
    serverTimeUtc: '2026-11-21T00:00:00.000Z',
  };
}

function mount(path: string, source: () => Promise<Session>, portal?: EqDataSource['portal']) {
  const ds: EqDataSource = { getSession: source, ...(portal ? { portal } : {}) };
  const router = createMemoryRouter(buildRoutes(), { initialEntries: [path] });
  render(
    <DataSourceContext.Provider value={ds}>
      <QueryClientProvider client={createEqQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </DataSourceContext.Provider>,
  );
  return router;
}

const MGMT = session(['eq-maintenance:management'], ['eq.fleet.view', 'eq.jobs.view', 'fac.dashboard.view', 'fac.jobs.view']);

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

function portalStub(status: AccessStatus['status'], correlationId: string | null = 'corr-p05', errorCode: string | null = null) {
  return { accessStatus: vi.fn(async () => ({ status, correlationId, errorCode })), logout: vi.fn(async () => 'signed-out' as const) };
}

const unauthenticated = async (): Promise<Session> => { throw new ApiError(401, 'unauthenticated', 'x'); };

describe('shell', () => {
  it.each(['/eq/jobs/daily', '/eq/jobs/daily-work', '/eq/jobs/daily-jobs', '/jobs/daily', '/cmms/daily-jobs'])('redirects removed work link %s to retained Jobs without obsolete filters', async (path) => {
    const router = mount(`${path}?source=cmms`, async () => MGMT);
    await waitFor(() => expect(router.state.location.pathname).toBe('/eq/jobs/spare-parts'));
    expect(router.state.location.search).toBe('');
  });

  it('resolves removed Admin links to a permitted landing for non-Admins', async () => {
    const router = mount('/admin/eq/cmms/mappings', async () => MGMT);
    await waitFor(() => expect(router.state.location.pathname).toBe('/eq/fleet'));
    expect(await screen.findByRole('heading', { name: 'EQ Fleet' })).toBeTruthy();
  });

  it('resolves removed work links for a FAC-only reader without requesting EQ work', async () => {
    const fac = session(['eq-maintenance:fac-team'], ['fac.dashboard.view', 'fac.jobs.view'], { defaultLanding: '/fac/dashboard' });
    const router = mount('/eq/jobs/daily', async () => fac);
    await waitFor(() => expect(router.state.location.pathname).toBe('/fac/dashboard'));
  });

  it('shows the display name, the EQ and FAC switch, tabs and the read-only indicator for Management', async () => {
    mount('/eq/fleet', async () => MGMT);
    expect(await screen.findByRole('heading', { name: 'EQ Fleet' })).toBeTruthy();
    expect(screen.getAllByText('EQ & FAC Asset Management').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'FAC' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Jobs' })).toBeTruthy();
    expect(screen.getByText('Read-only access')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Admin' })).toBeNull();
  });

  it('opens EQ Jobs on Spare parts condition first, then Special/Projects, EQ status and Technical data (U1-C69, U2-C02)', async () => {
    const router = mount('/eq/jobs', async () => MGMT);
    await screen.findByRole('heading', { name: 'Spare parts condition' });
    expect(router.state.location.pathname).toBe('/eq/jobs/spare-parts');
    const subtabs = screen.getByRole('navigation', { name: 'EQ Jobs parts' }).querySelectorAll('a');
    expect([...subtabs].map((a) => a.textContent)).toEqual(['Spare parts condition', 'Special/Projects', 'EQ status', 'Technical data']);
    expect(subtabs[0]!.getAttribute('aria-current')).toBe('page');
  });

  it('hides the section switch when only one section is permitted', async () => {
    mount('/fac/dashboard', async () => session(['eq-maintenance:fac-team'], ['fac.dashboard.view', 'fac.jobs.view']));
    await screen.findByRole('heading', { name: 'FAC Dashboard' });
    expect(screen.queryByRole('navigation', { name: 'Section' })).toBeNull();
  });

  it('shows the tab-not-available state for a route outside the effective features', async () => {
    mount('/admin/access', async () => MGMT);
    expect(await screen.findByText('This tab is not available for your role')).toBeTruthy();
  });

  it('shows No access when nothing is permitted', async () => {
    mount('/', async () => session(['eq-maintenance:management'], []));
    expect(await screen.findByText(/No access - contact the EQ & FAC Asset Management Admin/)).toBeTruthy();
  });

  it('shows the sign-in state with a Portal link on 401', async () => {
    mount('/eq/equipment/abc?main=01', unauthenticated);
    const link = await screen.findByRole('link', { name: 'Sign in through the Portal' });
    expect(link.getAttribute('href')).toBe('/login?returnUrl=%2Feq-maintenance%2Feq%2Fequipment%2Fabc%3Fmain%3D01');
  });

  it('sends a signed-out user to the Portal sign-in once with the deep link as the return, then explains instead of looping', async () => {
    const assign = vi.spyOn(portalNavigation, 'assign').mockImplementation(() => undefined);
    mount('/eq/equipment/abc?main=01&mode=technical', unauthenticated, portalStub('signed-out'));
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    expect(assign).toHaveBeenCalledWith('/login?returnUrl=%2Feq-maintenance%2Feq%2Fequipment%2Fabc%3Fmain%3D01%26mode%3Dtechnical');
    cleanup();
    mount('/eq/equipment/abc?main=01&mode=technical', unauthenticated, portalStub('signed-out'));
    expect(await screen.findByRole('link', { name: 'Sign in through the Portal' })).toBeTruthy();
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['denied', 'No EQ & FAC Asset Management access'],
    ['password-change-required', 'Password change required'],
    ['pending', 'Access is being prepared'],
    ['failed', 'Access could not be prepared'],
    ['conflict', 'Access could not be prepared'],
  ] as const)('explains the Portal access status %s', async (status, heading) => {
    const assign = vi.spyOn(portalNavigation, 'assign').mockImplementation(() => undefined);
    mount('/eq/fleet', unauthenticated, portalStub(status, 'corr-p05', status === 'failed' ? 'ApplicationUnavailable' : null));
    expect(await screen.findByRole('heading', { name: heading })).toBeTruthy();
    if (status !== 'password-change-required') expect(screen.getByRole('link', { name: 'Return to the Portal' }).getAttribute('href')).toBe('/');
    if (status === 'failed' || status === 'denied') expect(screen.getByText('corr-p05')).toBeTruthy();
    expect(assign).not.toHaveBeenCalled();
  });

  it('offers return navigation and Portal sign-out without touching web storage for credentials', async () => {
    const assign = vi.spyOn(portalNavigation, 'assign').mockImplementation(() => undefined);
    const portal = portalStub('ready');
    mount('/eq/fleet', async () => MGMT, portal);
    expect((await screen.findByRole('link', { name: 'Portal' })).getAttribute('href')).toBe('/');
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/login'));
    expect(portal.logout).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('shows the access-not-ready state on 403 access_not_ready with its reference', async () => {
    mount('/eq/fleet', async () => { throw new ApiError(403, 'access_not_ready', 'x', 'corr-anr'); });
    expect(await screen.findByText('Your access is not ready')).toBeTruthy();
    expect(screen.getByText('corr-anr')).toBeTruthy();
  });

  it('shows a retryable error with the correlation reference, without server internals', async () => {
    mount('/eq/fleet', async () => { throw new ApiError(500, 'server_error', 'The server could not complete the request.', 'corr-9'); });
    await waitFor(() => expect(screen.getByText('corr-9')).toBeTruthy(), { timeout: 4000 });
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('redirects legacy prototype paths and keeps their query', async () => {
    const router = mount('/equipment/abc-1?panel=history', async () => MGMT);
    await screen.findByRole('heading', { name: 'Equipment' });
    expect(router.state.location.pathname).toBe('/eq/equipment/abc-1');
    expect(router.state.location.search).toBe('?panel=special');
  });

  it('lands the role default and remembers only the tab path', async () => {
    const router = mount('/', async () => MGMT);
    await screen.findByRole('heading', { name: 'EQ Fleet' });
    expect(router.state.location.pathname).toBe('/eq/fleet');
    expect(window.localStorage.getItem('eq-maintenance:last-route:11111111-1111-4111-8111-111111111111')).toBe('/eq/fleet');
  });
});

// R03 F3: the top-bar Sign out runs the real Portal session client over a scripted Portal; it navigates only after a confirmed
// revocation and otherwise stays with a retryable warning.
describe('Portal sign-out from EQ', () => {
  type Failure = 'none' | '4xx' | '5xx' | 'csrf' | 'network' | 'expired' | 'absent';
  function scriptedPortal(initial: Failure) {
    const script = { failure: initial };
    const fetchImpl = vi.fn(async (url: string) => {
      if (url === PORTAL.refreshCsrf) {
        if (script.failure === 'expired' || script.failure === 'absent')
          return new Response(JSON.stringify({ cookiesAbsent: script.failure === 'absent' }), { status: 401 });
        if (script.failure === 'csrf') return new Response(null, { status: 503 });
        return new Response(JSON.stringify({ csrfToken: 'c'.repeat(43) }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url === PORTAL.logout) {
        if (script.failure === '4xx') return new Response(null, { status: 403 });
        if (script.failure === '5xx') return new Response(null, { status: 500 });
        if (script.failure === 'network') throw new TypeError('Failed to fetch');
        return new Response(null, { status: 204 });
      }
      throw new Error('unexpected ' + url);
    });
    return { script, fetchImpl, portal: createPortalSession(fetchImpl as unknown as typeof fetch) };
  }

  it('goes to the Portal sign-in after the Portal confirmed the revocation (204)', async () => {
    const assign = vi.spyOn(portalNavigation, 'assign').mockImplementation(() => undefined);
    const { portal, fetchImpl } = scriptedPortal('none');
    mount('/eq/fleet', async () => MGMT, portal);
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/login'));
    expect(fetchImpl.mock.calls.filter(([url]) => url === PORTAL.logout)).toHaveLength(1);
    expect(screen.queryByText(/Sign-out could not be confirmed/)).toBeNull();
  });

  it.each([
    ['4xx (CSRF or Origin refused, retried once)', '4xx'],
    ['5xx', '5xx'],
    ['CSRF-fetch failure', 'csrf'],
    ['network failure', 'network'],
    ['absolute session expiry with an outstanding access cookie', 'expired'],
  ] as const)('stays on the page with a retryable warning after %s, then signs out on retry', async (_name, failure) => {
    const assign = vi.spyOn(portalNavigation, 'assign').mockImplementation(() => undefined);
    const { portal, script } = scriptedPortal(failure);
    mount('/eq/fleet', async () => MGMT, portal);
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    const warning = await screen.findByText(/Sign-out could not be confirmed, so your Portal session may still be active/);
    expect(warning.closest('[role="alert"]')).toBeTruthy();
    expect(assign).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'EQ Fleet' })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Sign out' }) as HTMLButtonElement).disabled).toBe(false);

    script.failure = 'none';
    fireEvent.click(screen.getByRole('button', { name: 'Try sign-out again' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/login'));
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it('leaves for sign-in after Identity explicitly observes both cookies absent', async () => {
    const assign = vi.spyOn(portalNavigation, 'assign').mockImplementation(() => undefined);
    const { portal, fetchImpl } = scriptedPortal('absent');
    mount('/eq/fleet', async () => MGMT, portal);
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/login'));
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([PORTAL.refreshCsrf]);
  });
});

// R03 F7: the access-recovery page distinguishes a failed Portal check from "No access" and reopens the EQ session as soon as
// the Portal reports the account ready.
describe('Portal access recovery', () => {
  it.each([
    ['a 5xx answer', new PortalRequestError(503, 'x')],
    ['a malformed answer', new PortalRequestError(502, 'x')],
    ['a network failure', new PortalRequestError(0, 'x')],
  ])('shows a failed Portal check (%s) as transient, never as No access, and recovers on Check again', async (_name, failure) => {
    const assign = vi.spyOn(portalNavigation, 'assign').mockImplementation(() => undefined);
    const accessStatus = vi.fn<() => Promise<AccessStatus>>()
      .mockRejectedValueOnce(failure)
      .mockResolvedValue({ status: 'denied', correlationId: 'corr-d', errorCode: null });
    mount('/eq/fleet', unauthenticated, { accessStatus, logout: vi.fn(async () => 'signed-out' as const) });
    expect(await screen.findByRole('heading', { name: 'Your access could not be checked' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'No EQ & FAC Asset Management access' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Sign in required' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Return to the Portal' }).getAttribute('href')).toBe('/');
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByRole('heading', { name: 'No EQ & FAC Asset Management access' })).toBeTruthy();
    expect(accessStatus).toHaveBeenCalledTimes(2);
    expect(assign).not.toHaveBeenCalled();
  });

  // R03 repeat, F7 residual: the real session client over a Portal that answers a non-contract 2xx carrying `denied`.
  it('shows a non-contract success answer (201 carrying denied) as a failed check, not No access, and reads the real status on Check again', async () => {
    const assign = vi.spyOn(portalNavigation, 'assign').mockImplementation(() => undefined);
    const codes = [201, 200];
    const fetchImpl = vi.fn(async (url: string) => {
      if (url !== PORTAL.accessStatus) throw new Error('unexpected ' + url);
      return new Response(JSON.stringify({ applicationCode: 'eq-maintenance', status: 'denied', correlationId: 'corr-2xx' }), { status: codes.shift() ?? 200, headers: { 'content-type': 'application/json' } });
    });
    mount('/eq/fleet', unauthenticated, createPortalSession(fetchImpl as unknown as typeof fetch));
    expect(await screen.findByRole('heading', { name: 'Your access could not be checked' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'No EQ & FAC Asset Management access' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByRole('heading', { name: 'No EQ & FAC Asset Management access' })).toBeTruthy();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(assign).not.toHaveBeenCalled();
  });

  it('retries the EQ session immediately when Check again finds the pending account ready', async () => {
    let ready = false;
    const getSession = vi.fn(async (): Promise<Session> => {
      if (!ready) throw new ApiError(401, 'unauthenticated', 'x');
      return MGMT;
    });
    const accessStatus = vi.fn(async (): Promise<AccessStatus> => ({ status: ready ? 'ready' : 'pending', correlationId: 'corr-p', errorCode: null }));
    mount('/eq/fleet', getSession, { accessStatus, logout: vi.fn(async () => 'signed-out' as const) });
    expect(await screen.findByRole('heading', { name: 'Access is being prepared' })).toBeTruthy();
    expect(getSession).toHaveBeenCalledTimes(1);

    ready = true; // Identity finished the projection; the next Portal refresh issues a token with the EQ claims.
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByRole('heading', { name: 'EQ Fleet' })).toBeTruthy();
    expect(getSession).toHaveBeenCalledTimes(2);
    expect(accessStatus).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('heading', { name: 'Access is being prepared' })).toBeNull();
  });

  it('reopens the EQ session without a click when the first Portal answer is already ready', async () => {
    const getSession = vi.fn<() => Promise<Session>>()
      .mockRejectedValueOnce(new ApiError(401, 'unauthenticated', 'x'))
      .mockResolvedValue(MGMT);
    const accessStatus = vi.fn(async (): Promise<AccessStatus> => ({ status: 'ready', correlationId: 'corr-r', errorCode: null }));
    mount('/eq/fleet', getSession, { accessStatus, logout: vi.fn(async () => 'signed-out' as const) });
    expect(await screen.findByRole('heading', { name: 'EQ Fleet' })).toBeTruthy();
    expect(getSession).toHaveBeenCalledTimes(2);
    expect(accessStatus).toHaveBeenCalledTimes(1);
  });

  it('retries automatically only once when EQ keeps refusing a ready account, then offers a manual retry', async () => {
    const getSession = vi.fn(unauthenticated);
    const accessStatus = vi.fn(async (): Promise<AccessStatus> => ({ status: 'ready', correlationId: 'corr-r', errorCode: null }));
    mount('/eq/fleet', getSession, { accessStatus, logout: vi.fn(async () => 'signed-out' as const) });
    const open = await screen.findByRole('button', { name: 'Open EQ & FAC Asset Management' });
    expect(screen.getByRole('heading', { name: 'Your access is ready' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Access is being prepared' })).toBeNull();
    expect(getSession).toHaveBeenCalledTimes(2);
    await new Promise((r) => setTimeout(r, 300));
    expect(getSession).toHaveBeenCalledTimes(2);

    fireEvent.click(open);
    await waitFor(() => expect(getSession).toHaveBeenCalledTimes(3));
    expect(await screen.findByRole('heading', { name: 'Your access is ready' })).toBeTruthy();
    await new Promise((r) => setTimeout(r, 300));
    expect(getSession).toHaveBeenCalledTimes(3);
  });
});

describe('3D dependency set', () => {
  it('resolves three, @react-three/fiber and @react-three/drei at the pinned compatible versions', async () => {
    const three = await import('three');
    const fiber = await import('@react-three/fiber');
    const drei = await import('@react-three/drei');
    expect(three.REVISION).toBe('186');
    expect(typeof fiber.Canvas).toBe('function');
    expect(typeof drei.CameraControls).toBe('object');
    // A cold transform of drei takes longer than vitest's 5 s default on this machine (P05 validate run); not a functional limit.
  }, 30_000);
});
