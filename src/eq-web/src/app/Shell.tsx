import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { levelLabels, PendingApprovalTargets, useApprovalInbox, usePendingApprovalTargets } from '../approvals/approvalData';
import { ApiError } from '../api/errors';
import type { Session } from '../api/types';
import { useDataSource } from './DataSourceContext';
import { APP_NAME, hasFeature, permittedTabs, resolveLanding, tabRootForPath, writeLastRoute } from './features';
import { Icon } from '../ui/u1';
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

/** True when the current section offers no writes to this user (prototype rule, UX_SPEC s1: persistent "Read-only access" chip). */
function readOnlyHere(session: Session, section: 'eq' | 'fac' | 'admin' | null): boolean {
  if (section === 'fac') return !hasFeature(session, 'fac.work');
  if (section === 'eq') return !hasFeature(session, 'eq.work');
  return false;
}

const TAB_ICON: Record<string, string> = { fleet: 'home', jobs: 'list', dashboard: 'board' };

/** Top bar in the U1-approved layout (U2-C01): CICT mark, EQ | FAC switch, section tabs, Admin, role chip and Portal controls. */
function TopBar({ session }: { session: Session }) {
  const { pathname } = useLocation();
  const section = currentSection(pathname);
  const eqTabs = permittedTabs(session, 'eq');
  const facTabs = permittedTabs(session, 'fac');
  const bothSections = eqTabs.length > 0 && facTabs.length > 0;
  const shownSection = section === 'fac' || (section !== 'eq' && eqTabs.length === 0) ? 'fac' : 'eq';
  // U1 prototype: Admin keeps the EQ section highlighted with its tabs (Fleet, Jobs, Admin).
  const tabs = shownSection === 'fac' ? facTabs : eqTabs;
  const signOut = usePortalSignOut();
  const roles = session.roles.map((r) => ROLE_LABEL[r] ?? r).join(' + ');
  const approvals = useApprovalInbox(!!session.engineering?.approvals);
  const engineering = session.engineering;

  return (
    <>
      <header className="topbar">
        <Link to="/" className="portal-logo" aria-label={APP_NAME}>
          <span className="logo-mark">CICT</span>
          <span className="logo-copy"><strong>{APP_NAME}</strong><small>Engineering Portal application</small></span>
        </Link>
        {bothSections ? (
          <div className="section-switch" role="group" aria-label="Section">
            <Link className="sec-link" to={eqTabs[0]!.to} aria-current={section === 'eq' || (section === 'admin' && shownSection === 'eq') ? 'true' : undefined}>EQ</Link>
            <Link className="sec-link" to={facTabs[0]!.to} aria-current={section === 'fac' ? 'true' : undefined}>FAC</Link>
          </div>
        ) : null}
        <nav className="topnav" aria-label="Main">
          {tabs.map((t) => (
            <NavLink key={t.to} to={t.to} className="nav-link"><Icon name={TAB_ICON[t.key] ?? 'list'} />{t.label}</NavLink>
          ))}
          {session.access.admin ? (
            <NavLink to="/admin/eq/equipment" className={() => 'nav-link'} aria-current={section === 'admin' ? 'page' : undefined}><Icon name="gear" />Admin</NavLink>
          ) : null}
          {engineering?.approvals ? <NavLink to="/approvals" className="nav-link"><Icon name="list" />Approvals
            {approvals.data?.count ? <span className="approval-count" aria-label={`${approvals.data.count} awaiting your decision`}>{approvals.data.count}</span> : null}
          </NavLink> : null}
        </nav>
        <div className="topbar-right">
          {readOnlyHere(session, section) ? <span className="role-chip readonly-chip" title="Your role can view this section but not change it"><Icon name="lock" />Read-only access</span> : null}
          <span className="role-chip" title={`Portal role assignment: ${roles}`}><Icon name="user" />{session.profile.displayName} · {roles}{engineering?.section ? ` · ${engineering.section} ${levelLabels[engineering.level]}` : ''}</span>
          <PortalControls signOut={signOut} />
        </div>
      </header>
      {signOut.state === 'failed' ? <SignOutFailedAlert onRetry={() => void signOut.run()} /> : null}
    </>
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
      <a className="nav-link portal-link" href={PORTAL_HOME}><Icon name="ext" />Portal</a>
      <button type="button" className="btn-sm portal-signout" onClick={() => void signOut.run()} disabled={busy} aria-busy={busy}>
        {busy ? 'Signing out...' : 'Sign out'}
      </button>
    </span>
  );
}

function SignOutFailedAlert({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="notice error signout-alert" role="alert">
      <Icon name="alert" />
      <span>Sign-out could not be confirmed, so your Portal session may still be active on this device. Try again before you leave it.</span>
      <button type="button" className="btn-sm" onClick={onRetry}>Try sign-out again</button>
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
  const pendingApprovals = usePendingApprovalTargets();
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

  usePageMarks(location.pathname, location.search, !!session && !session.access.noAccess);

  return (
    <div className="app">
      <a className="skip-link" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to content</a>
      {banner}
      {session && !session.access.noAccess ? <TopBar session={session} /> : (
        <header className="topbar"><span className="portal-logo"><span className="logo-mark">CICT</span><span className="logo-copy"><strong>{APP_NAME}</strong><small>Engineering Portal application</small></span></span></header>
      )}
      <main id="main" tabIndex={-1}><PendingApprovalTargets.Provider value={pendingApprovals.data}>{body}</PendingApprovalTargets.Provider></main>
    </div>
  );
}

/**
 * Body marks used by the approved stylesheets (prototype app.js): data-page scopes the Fleet / EQ Jobs / FAC Dashboard page styles,
 * data-section the section, and body.tv hides the shell in the read-only TV views.
 */
function usePageMarks(pathname: string, search: string, ready: boolean) {
  useEffect(() => {
    const p = pathname.toLowerCase();
    const tv = new URLSearchParams(search).get('tv') === '1';
    const eqFleet = p === '/eq/fleet';
    const page = !ready ? '' : eqFleet ? 'eq-fleet' : p.startsWith('/eq/jobs') ? 'eq-jobs' : p === '/fac/dashboard' ? 'fac-dashboard' : p.startsWith('/eq/equipment') ? 'eq-equipment' : '';
    document.body.dataset.page = page;
    document.body.dataset.section = p.startsWith('/fac') ? 'fac' : p.startsWith('/admin') ? 'admin' : 'eq';
    document.body.classList.toggle('tv', ready && tv && (eqFleet || p === '/fac/dashboard'));
    return () => { document.body.classList.remove('tv'); };
  }, [pathname, search, ready]);
}

/** Route gate: shows the tab-not-available state without a session feature. The API enforces the same rule independently. */
export function RequireFeature({ feature, session, children }: { feature: string; session: Session; children: ReactNode }) {
  return hasFeature(session, feature) ? <>{children}</> : <NotAvailableState />;
}

export function Landing({ session }: { session: Session }) {
  const target = resolveLanding(session);
  return target ? <Navigate to={target} replace /> : <NoAccessState />;
}
