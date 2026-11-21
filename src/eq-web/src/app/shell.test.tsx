import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';

import type { EqDataSource } from '../api/dataSource';
import { ApiError } from '../api/errors';
import type { AccessStatus } from '../api/portalSession';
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
  return { accessStatus: vi.fn(async () => ({ status, correlationId, errorCode })), logout: vi.fn(async () => undefined) };
}

const unauthenticated = async (): Promise<Session> => { throw new ApiError(401, 'unauthenticated', 'x'); };

describe('shell', () => {
  it('shows the display name, the EQ and FAC switch, tabs and the read-only indicator for Management', async () => {
    mount('/eq/fleet', async () => MGMT);
    expect(await screen.findByRole('heading', { name: 'EQ Fleet' })).toBeTruthy();
    expect(screen.getAllByText('EQ & FAC Asset Management').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'FAC' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Jobs' })).toBeTruthy();
    expect(screen.getByText('Read-only access')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Admin' })).toBeNull();
  });

  it('opens EQ Jobs on Spare parts condition first, then Projects / Special, then EQ status', async () => {
    const router = mount('/eq/jobs', async () => MGMT);
    await screen.findByRole('heading', { name: 'Spare parts condition' });
    expect(router.state.location.pathname).toBe('/eq/jobs/spare-parts');
    const subtabs = screen.getByRole('navigation', { name: 'EQ Jobs' }).querySelectorAll('a');
    expect([...subtabs].map((a) => a.textContent)).toEqual(['Spare parts condition', 'Projects / Special', 'EQ status']);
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
