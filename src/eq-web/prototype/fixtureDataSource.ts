import type { EqDataSource } from '../src/api/dataSource';
import { ApiError } from '../src/api/errors';
import type { RoleCode, Session } from '../src/api/types';

/** Synthetic sessions for the prototype build. Mirrors the server's compiled ceilings closely enough for layout review only. */
const FEATURES: Record<string, string[]> = {
  admin: ['eq.fleet.view', 'eq.jobs.view', 'eq.work', 'eq.work.admin', 'fac.dashboard.view', 'fac.jobs.view', 'fac.work', 'fac.oneTimeJobs.add', 'fac.masterList.manage', 'fac.work.admin', 'export.excel', 'admin.access'],
  management: ['eq.fleet.view', 'eq.jobs.view', 'fac.dashboard.view', 'fac.jobs.view', 'export.excel'],
  'eq-team': ['eq.fleet.view', 'eq.jobs.view', 'eq.work', 'fac.dashboard.view', 'fac.jobs.view', 'export.excel'],
  'fac-team': ['eq.fleet.view', 'eq.jobs.view', 'fac.dashboard.view', 'fac.jobs.view', 'fac.work', 'fac.oneTimeJobs.add', 'export.excel'],
};

export function createFixtureDataSource(): EqDataSource {
  return {
    async getSession() {
      const role = new URLSearchParams(window.location.search).get('role') ?? 'admin';
      if (role === 'unauth') throw new ApiError(401, 'unauthenticated', 'Sign in through the CICT Engineering Portal to use this application.');
      if (role === 'notready') throw new ApiError(403, 'access_not_ready', 'Your access to this application is not ready.');
      const key = role;
      const features = role === 'none' ? [] : (FEATURES[key] ?? FEATURES.admin!);
      const roles = [`eq-maintenance:${key === 'none' ? 'management' : key}` as RoleCode];
      const has = (f: string) => features.includes(f);
      const session: Session = {
        application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' },
        profile: { profileId: '00000000-0000-4000-8000-000000000001', userName: 'prototype.user', displayName: 'Prototype User', email: null },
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
          defaultLanding: features.length === 0 ? null : key === 'fac-team' ? '/fac/dashboard' : '/eq/fleet',
        },
        capabilities: { read: true },
        settings: { fleetRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo', sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60 },
        businessDate: new Date().toISOString().slice(0, 10),
        serverTimeUtc: new Date().toISOString(),
      };
      return session;
    },
  };
}
