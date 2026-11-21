import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '../api/errors';
import type { Session } from '../api/types';
import { useDataSource } from './DataSourceContext';
import { APP_NAME, EQ_JOBS_PARTS, Feature, hasFeature, permittedTabs, resolveLanding, tabRootForPath, writeLastRoute } from './features';
import { PORTAL_HOME } from './paths';
import { clearPortalRedirectGuard, portalNavigation, redirectToPortalSignIn } from './portalNav';
import { useSession } from './session';
import { AccessNotReadyState, ErrorState, LoadingState, NoAccessState, NotAvailableState, PortalAccessState, PortalUnavailableState, SignedOutState } from './states';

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
  const signOut = usePortalSignOut();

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
          <PortalControls signOut={signOut} />
        </div>
      </div>
      {signOut.state === 'failed' ? <SignOutFailedAlert onRetry={() => void signOut.run()} /> : null}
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

type SignOutState = 'idle' | 'busy' | 'failed';

/**
 * Portal sign-out (cookies are cleared by Identity, the CSRF value is forgotten). The page leaves for the Portal sign-in only
 * after the Portal confirmed the revocation or confirmed that no session exists. Any other result keeps the user here with a
 * retryable warning, because the shared session may still be active (R03 F3).
 */
function usePortalSignOut() {
  const ds = useDataSource();
  const portal = ds.portal;
  const [state, setState] = useState<SignOutState>('idle');
  const run = useCallback(async () => {
    if (!portal) return;
    setState('busy');
    try {
      await portal.logout();
    } catch {
      setState('failed');
      return;
    }
    portalNavigation.assign('/login');
  }, [portal]);
  return { available: !!portal, state, run };
}

/** Return navigation to the Portal launcher and Portal sign-out. */
function PortalControls({ signOut }: { signOut: ReturnType<typeof usePortalSignOut> }) {
  if (!signOut.available) return null;
  const busy = signOut.state === 'busy';
  return (
    <span className="portal-controls">
      <a className="portal-link" href={PORTAL_HOME}>Portal</a>
      <button type="button" className="btn btn-small" onClick={() => void signOut.run()} disabled={busy} aria-busy={busy}>
        {busy ? 'Signing out...' : 'Sign out'}
      </button>
    </span>
  );
}

function SignOutFailedAlert({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="signout-alert" role="alert">
      <span>Sign-out could not be confirmed, so your Portal session may still be active on this device. Try again before you leave it.</span>
      <button type="button" className="btn btn-small" onClick={onRetry}>Try sign-out again</button>
    </div>
  );
}

/**
 * After EQ answered 401 (and the API client's one shared Portal refresh did not help), ask the Portal which state applies:
 * signed-out goes to the Portal sign-in once; ready reopens the EQ session at once; a failed check is shown as such (never as
 * "No access"); everything else is explained on the page (R03 F7).
 */
function UnauthenticatedState({ returnPath, readyRetryAvailable, sessionFetching, onReady, onOpenSession }: {
  returnPath: string;
  /** False after one automatic reopen for this session state, so a persistent EQ refusal cannot loop. */
  readyRetryAvailable: boolean;
  sessionFetching: boolean;
  onReady: () => void;
  onOpenSession: () => void;
}) {
  const ds = useDataSource();
  const portal = ds.portal;
  const status = useQuery({
    queryKey: ['portal-access-status', returnPath],
    queryFn: async ({ signal }) => {
      const access = await portal!.accessStatus(signal);
      // Signed out: go to the Portal sign-in once (loop-guarded); the page explains if the guard stops it.
      const redirected = access.status === 'signed-out' && redirectToPortalSignIn(returnPath);
      // Ready: the account was prepared after this session's token was issued. Reopen the EQ session now (its 401 recovery
      // refreshes the Portal token); if EQ still refuses, the page offers a manual retry instead of looping.
      if (access.status === 'ready' && readyRetryAvailable) onReady();
      return { access, redirected };
    },
    enabled: !!portal,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });

  if (!portal) return <SignedOutState returnPath={returnPath} />;
  if (status.isError) return <PortalUnavailableState onRetry={() => void status.refetch()} />;
  if (status.isPending) return <LoadingState label="Checking your Portal access" />;
  if (status.data.redirected) return <LoadingState label="Opening the Portal sign-in" />;
  if (status.data.access.status === 'ready' && sessionFetching) return <LoadingState label="Opening EQ & FAC Asset Management" />;
  return <PortalAccessState access={status.data.access} returnPath={returnPath} onRetry={() => void status.refetch()} onOpenSession={onOpenSession} />;
}

/** Root layout: session bootstrap, sign-in / not-ready / error states, top bar and the routed content. */
export function ShellLayout({ banner }: { banner?: ReactNode }) {
  const { data: session, error, isPending, isFetching, refetch, dataUpdatedAt } = useSession();
  const location = useLocation();
  // One automatic EQ session retry when the Portal reports "ready", per successful-session state: the mark is the time of the
  // last successful session read (0 before the first), so a later success makes the retry available again.
  const [readyRetryMark, setReadyRetryMark] = useState<number | null>(null);
  const reopenAfterReady = useCallback(() => {
    setReadyRetryMark(dataUpdatedAt);
    void refetch();
  }, [dataUpdatedAt, refetch]);
  const reopenSession = useCallback(() => void refetch(), [refetch]);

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
    if (api?.isUnauthenticated) {
      body = (
        <UnauthenticatedState
          returnPath={location.pathname + location.search}
          readyRetryAvailable={readyRetryMark !== dataUpdatedAt}
          sessionFetching={isFetching}
          onReady={reopenAfterReady}
          onOpenSession={reopenSession}
        />
      );
    } else if (api?.code === 'access_not_ready') body = <AccessNotReadyState onRetry={() => void refetch()} correlationId={api.correlationId} />;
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
