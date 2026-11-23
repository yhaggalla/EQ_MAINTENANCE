import type { Session } from '../api/types';

/** Feature keys (DATA_CONTRACT s6). Mirrors the server table for presentation only; the API enforces every request. */
export const Feature = {
  EqFleetView: 'eq.fleet.view',
  EqJobsView: 'eq.jobs.view',
  FacDashboardView: 'fac.dashboard.view',
  FacJobsView: 'fac.jobs.view',
  AdminAccess: 'admin.access',
} as const;

export const APP_NAME = 'EQ & FAC Asset Management';

export function hasFeature(session: Session, feature: string): boolean {
  return session.access.features.includes(feature);
}

export interface TabDef {
  section: 'eq' | 'fac';
  key: 'fleet' | 'jobs' | 'dashboard';
  label: string;
  to: string;
  feature: string;
}

/** Tabs in display order (DATA_CONTRACT s14.1). */
export const TABS: TabDef[] = [
  { section: 'eq', key: 'fleet', label: 'Fleet', to: '/eq/fleet', feature: Feature.EqFleetView },
  { section: 'eq', key: 'jobs', label: 'Jobs', to: '/eq/jobs', feature: Feature.EqJobsView },
  { section: 'fac', key: 'dashboard', label: 'FAC Dashboard', to: '/fac/dashboard', feature: Feature.FacDashboardView },
  { section: 'fac', key: 'jobs', label: 'FAC Jobs', to: '/fac/jobs', feature: Feature.FacJobsView },
];

export function permittedTabs(session: Session, section: 'eq' | 'fac'): TabDef[] {
  const allowed = session.access.sections.find((s) => s.code === section)?.tabs ?? [];
  return TABS.filter((t) => t.section === section && allowed.includes(t.key));
}

/** EQ Jobs tabs in the U1-approved order: Spare parts condition first/default, Special/Projects, EQ status, Technical data (U2-C02). */
export const EQ_JOBS_PARTS = [
  { to: '/eq/jobs/spare-parts', label: 'Spare parts condition', tip: 'Major spare parts per equipment: condition, fitted date and the predicted replacement date.' },
  { to: '/eq/jobs/special', label: 'Special/Projects', tip: 'Projects and special work entered manually for equipment, a mechanism or a part.' },
  { to: '/eq/jobs/status', label: 'EQ status', tip: 'Manual Ready for OPS / Isolated status of every active equipment, with its history.' },
  { to: '/eq/jobs/technical', label: 'Technical data', tip: 'Model and component specifications, source observations and recorded values.' },
] as const;

/**
 * The server's role-default landing predates U1-C69 and still names /eq/jobs/special for the Jobs tab. The Jobs tab opens on
 * Spare parts condition, so the SPA maps it to the tab entry point /eq/jobs, which redirects there.
 */
export function normalizeLanding(landing: string | null): string | null {
  if (landing === '/eq/jobs/special') return '/eq/jobs';
  return landing;
}

const LAST_ROUTE_PREFIX = 'eq-maintenance:last-route:';

/** Last used section/tab path (path only, no query or record data). Storage failures fall back to the role default (D-90). */
export function readLastRoute(profileId: string): string | null {
  try {
    return window.localStorage.getItem(LAST_ROUTE_PREFIX + profileId);
  } catch {
    return null;
  }
}

export function writeLastRoute(profileId: string, path: string): void {
  try {
    window.localStorage.setItem(LAST_ROUTE_PREFIX + profileId, path);
  } catch {
    /* storage blocked: ignore */
  }
}

/** Feature required by a router path (relative to the base path); null when the route is not feature-gated. */
export function featureForPath(path: string): string | null {
  const p = '/' + path.replace(/^\/+|\/+$/g, '').toLowerCase();
  const under = (prefix: string) => p === prefix || p.startsWith(prefix + '/');
  if (under('/eq/fleet') || under('/eq/equipment')) return Feature.EqFleetView;
  if (under('/eq/jobs')) return Feature.EqJobsView;
  if (under('/fac/dashboard')) return Feature.FacDashboardView;
  if (under('/fac/jobs')) return Feature.FacJobsView;
  if (under('/admin')) return Feature.AdminAccess;
  return null;
}

/** Tab entry route for a path (equipment detail belongs to the Fleet tab); null for non-tab routes such as Admin. */
export function tabRootForPath(path: string): string | null {
  const p = '/' + path.replace(/^\/+|\/+$/g, '').toLowerCase();
  const under = (prefix: string) => p === prefix || p.startsWith(prefix + '/');
  if (under('/eq/fleet') || under('/eq/equipment')) return '/eq/fleet';
  if (under('/eq/jobs')) return '/eq/jobs';
  if (under('/fac/dashboard')) return '/fac/dashboard';
  if (under('/fac/jobs')) return '/fac/jobs';
  return null;
}

/** Landing route (D-90): last used permitted route, else the server role default, else the first permitted tab. */
export function resolveLanding(session: Session): string | null {
  if (session.access.noAccess) return null;
  const last = readLastRoute(session.profile.profileId);
  if (last && /^\/[A-Za-z0-9_\-/]*$/.test(last)) {
    const needed = featureForPath(last);
    if (needed && hasFeature(session, needed)) return last;
  }
  const byRole = normalizeLanding(session.access.defaultLanding);
  if (byRole) return byRole;
  const first = TABS.find((t) => hasFeature(session, t.feature));
  return first?.to ?? (hasFeature(session, Feature.AdminAccess) ? '/admin/eq/equipment' : null);
}
