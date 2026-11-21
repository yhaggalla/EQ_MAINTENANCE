import { useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '../api/errors';
import type { Session } from '../api/types';
import { useDataSource } from './DataSourceContext';
import { APP_NAME, EQ_JOBS_PARTS, Feature, hasFeature, permittedTabs, resolveLanding, tabRootForPath, writeLastRoute } from './features';
import { PORTAL_HOME } from './paths';
import { clearPortalRedirectGuard, portalNavigation, redirectToPortalSignIn } from './portalNav';
import { useSession } from './session';
import { AccessNotReadyState, ErrorState, LoadingState, NoAccessState, NotAvailableState, PortalAccessState, SignedOutState } from './states';

const ROLE_LABEL: Record<string, string> = {
  'eq-maintenance:admin': 'Admin',
  'eq-maintenance:management': 'Management',
  'eq-maintenance:eq-team': 'EQ Team',
  'eq-maintenance:fac-team': 'FAC Team',
};

function currentSection(pathname: string): 'eq' | 'fac' | 'admin' | null {
  if (pathname.startsWith('/eq')) return 'eq';
  if (pathname.startsWith('/fac')) return 'fac';
  if (pathname.startsWith('/admin')) return 'admin';
  return null;
}

function TopBar({ session }: { session: Session }) {
  const { pathname } = useLocation();
  const section = currentSection(pathname);
  const eqTabs = permittedTabs(session, 'eq');
  const facTabs = permittedTabs(session, 'fac');
  const bothSections = eqTabs.length > 0 && facTabs.length > 0;
  const tabs = section === 'fac' ? facTabs : section === 'eq' ? eqTabs : [];
  const readOnly = session.roles.length > 0 && session.roles.every((r) => r === 'eq-maintenance:management');

  return (
    <header className="topbar">
      <div className="topbar-row">
        <Link to="/" className="brand" aria-label={`${APP_NAME} home`}>
          <span className="brand-mark" aria-hidden="true">EQ</span>
          <span className="brand-name">{APP_NAME}</span>
        </Link>
        {bothSections ? (
          <nav className="section-switch" aria-label="Section">
            <NavLink to={eqTabs[0]!.to} className={() => (section === 'eq' ? 'active' : '')} aria-current={section === 'eq' ? 'page' : undefined}>EQ</NavLink>
            <NavLink to={facTabs[0]!.to} className={() => (section === 'fac' ? 'active' : '')} aria-current={section === 'fac' ? 'page' : undefined}>FAC</NavLink>
          </nav>
        ) : null}
        <nav className="tabs" aria-label={section === 'fac' ? 'FAC tabs' : 'EQ tabs'}>
          {tabs.map((t) => (
            <NavLink key={t.to} to={t.to} className={({ isActive }) => (isActive ? 'tab active' : 'tab')}>{t.label}</NavLink>
          ))}
          {session.access.admin ? (
            <NavLink to="/admin/eq/equipment" className={({ isActive }) => (isActive ? 'tab active' : 'tab')}>Admin</NavLink>
          ) : null}
        </nav>
        <div className="user-chip">
          {readOnly ? <span className="chip chip-readonly">Read-only access</span> : null}
          <span className="user-name">{session.profile.displayName}</span>
          <span className="user-roles">{session.roles.map((r) => ROLE_LABEL[r] ?? r).join(', ')}</span>
          <PortalControls />
        </div>
      </div>
      {section === 'eq' && pathname.startsWith('/eq/jobs') && hasFeature(session, Feature.EqJobsView) ? (
        <nav className="subtabs" aria-label="EQ Jobs">
          {EQ_JOBS_PARTS.map((p) => (
            <NavLink key={p.to} to={p.to} className={({ isActive }) => (isActive ? 'subtab active' : 'subtab')}>{p.label}</NavLink>
          ))}
        </nav>
      ) : null}
    </header>
  );
}

/** Return navigation to the Portal launcher and Portal sign-out (cookies are cleared by Identity, the CSRF value is forgotten). */
function PortalControls() {
  const ds = useDataSource();
  const [busy, setBusy] = useState(false);
  if (!ds.portal) return null;
  const portal = ds.portal;
  const signOut = async () => {
    setBusy(true);
    try {
      await portal.logout();
    } catch {
      // Already signed out or the Portal is unreachable: the sign-in page shows the real state.
    }
    portalNavigation.assign('/login');
  };
  return (
    <span className="portal-controls">
      <a className="portal-link" href={PORTAL_HOME}>Portal</a>
      <button type="button" className="btn btn-small" onClick={() => void signOut()} disabled={busy}>Sign out</button>
    </span>
  );
}

/**
 * After EQ answered 401 (and the API client's one shared Portal refresh did not help), ask the Portal which state applies:
 * signed-out goes to the Portal sign-in once, everything else is explained on the page.
 */
function UnauthenticatedState({ returnPath }: { returnPath: string }) {
  const ds = useDataSource();
  const portal = ds.portal;
  const status = useQuery({
    queryKey: ['portal-access-status', returnPath],
    queryFn: async ({ signal }) => {
      const access = await portal!.accessStatus(signal);
      // Signed out: go to the Portal sign-in once (loop-guarded); the page explains if the guard stops it.
      const redirected = access.status === 'signed-out' && redirectToPortalSignIn(returnPath);
      return { access, redirected };
    },
    enabled: !!portal,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });

  if (!portal || status.isError) return <SignedOutState returnPath={returnPath} />;
  if (status.isPending || status.data.redirected) return <LoadingState label="Opening the Portal sign-in" />;
  return <PortalAccessState access={status.data.access} returnPath={returnPath} onRetry={() => void status.refetch()} />;
}

/** Root layout: session bootstrap, sign-in / not-ready / error states, top bar and the routed content. */
export function ShellLayout({ banner }: { banner?: ReactNode }) {
  const { data: session, error, isPending, refetch } = useSession();
  const location = useLocation();

  useEffect(() => {
    if (session) clearPortalRedirectGuard();
  }, [session]);

  const profileId = session?.profile.profileId;
  useEffect(() => {
    // Remember only the section/tab path (no query or record data).
    if (!profileId) return;
    const tabRoot = tabRootForPath(location.pathname);
    if (tabRoot) writeLastRoute(profileId, tabRoot);
  }, [profileId, location.pathname]);

  let body: ReactNode;
  if (isPending) body = <LoadingState label="Loading your access" />;
  else if (error) {
    const api = error instanceof ApiError ? error : null;
    if (api?.isUnauthenticated) body = <UnauthenticatedState returnPath={location.pathname + location.search} />;
    else if (api?.code === 'access_not_ready') body = <AccessNotReadyState onRetry={() => void refetch()} correlationId={api.correlationId} />;
    else body = <ErrorState error={error} onRetry={() => void refetch()} />;
  } else if (session.access.noAccess) body = <NoAccessState />;
  else body = <Outlet context={session} />;

  return (
    <div className="app">
      {banner}
      {session && !session.access.noAccess ? <TopBar session={session} /> : (
        <header className="topbar"><div className="topbar-row"><span className="brand"><span className="brand-mark" aria-hidden="true">EQ</span><span className="brand-name">{APP_NAME}</span></span></div></header>
      )}
      <main className="content" id="main" tabIndex={-1}>{body}</main>
    </div>
  );
}

/** Route gate: shows the tab-not-available state without a session feature. The API enforces the same rule independently. */
export function RequireFeature({ feature, session, children }: { feature: string; session: Session; children: ReactNode }) {
  return hasFeature(session, feature) ? <>{children}</> : <NotAvailableState />;
}

export function Landing({ session }: { session: Session }) {
  const target = resolveLanding(session);
  return target ? <Navigate to={target} replace /> : <NoAccessState />;
}
