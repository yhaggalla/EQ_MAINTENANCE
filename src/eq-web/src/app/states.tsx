import type { ReactNode } from 'react';
import { ApiError } from '../api/errors';
import type { AccessStatus } from '../api/portalSession';
import { BASE_PATH, loginUrl, PORTAL_HOME } from './paths';

/** Shared loading, error and empty forms. Every state is text-first and keyboard reachable; none shows server internals. */
export function LoadingState({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="state state-loading" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function StateCard({ title, children, tone = 'info', actions }: { title: string; children?: ReactNode; tone?: 'info' | 'warn' | 'error'; actions?: ReactNode }) {
  return (
    <section className={`state state-card tone-${tone}`} aria-labelledby="state-title">
      <h1 id="state-title">{title}</h1>
      {children ? <div className="state-body">{children}</div> : null}
      {actions ? <div className="state-actions">{actions}</div> : null}
    </section>
  );
}

/** UI-15 (D-586): the application start page (it opens the first tab the role can use). */
const startLink = <a className="btn" href={`${BASE_PATH}/`}>Go to the start page</a>;

/**
 * UI-15 (D-586): `back` is the way out (for example a link to Fleet or Jobs). A 404 is "not found": no Try again, the way back
 * (or the start page) instead.
 */
export function ErrorState({ error, onRetry, back }: { error: unknown; onRetry?: () => void; back?: ReactNode }) {
  const api = error instanceof ApiError ? error : null;
  if (api?.status === 404) return (
    <StateCard title="This record was not found" tone="warn" actions={back ?? startLink}>
      <p role="alert">It may have been removed, or the address is not complete. Nothing was changed.</p>
      {api.correlationId ? <p className="muted">Reference: <code>{api.correlationId}</code></p> : null}
    </StateCard>
  );
  return (
    <StateCard
      title="This page could not be loaded"
      tone="error"
      actions={onRetry || back ? <>{onRetry ? <button type="button" className="btn" onClick={onRetry}>Try again</button> : null}{back}</> : null}
    >
      <p role="alert">{api ? api.message : 'Something went wrong. Try again.'}</p>
      {api?.correlationId ? <p className="muted">Reference: <code>{api.correlationId}</code></p> : null}
    </StateCard>
  );
}

export function SignedOutState({ returnPath }: { returnPath: string }) {
  return (
    <StateCard
      title="Sign in required"
      tone="warn"
      actions={<a className="btn btn-primary" href={loginUrl(returnPath)}>Sign in through the Portal</a>}
    >
      <p>EQ &amp; FAC Asset Management uses the CICT Engineering Portal sign-in. Your session has ended or has not started.</p>
    </StateCard>
  );
}

function Reference({ id }: { id: string | null | undefined }) {
  return id ? <p className="muted">Reference: <code>{id}</code></p> : null;
}

const portalLink = <a className="btn" href={PORTAL_HOME}>Return to the Portal</a>;

/** 403 access_not_ready from EQ: signed in, but the bound local profile is not ready yet (same handling as Portal "pending"). */
export function AccessNotReadyState({ onRetry, correlationId }: { onRetry?: () => void; correlationId?: string | null }) {
  return (
    <StateCard
      title="Your access is not ready"
      tone="warn"
      actions={<>{onRetry ? <button type="button" className="btn" onClick={onRetry}>Check again</button> : null}{portalLink}</>}
    >
      <p>You are signed in, but your EQ &amp; FAC Asset Management account is still being prepared. Try again shortly; if this persists, contact the Portal administrator.</p>
      <Reference id={correlationId} />
    </StateCard>
  );
}

/**
 * The Portal access check itself failed (network failure, 5xx, malformed or unknown answer). The access state is unknown and
 * usually temporary, so it is never shown as "No access" (R03 F7).
 */
export function PortalUnavailableState({ onRetry }: { onRetry?: () => void }) {
  return (
    <StateCard
      title="Your access could not be checked"
      tone="error"
      actions={<>{onRetry ? <button type="button" className="btn" onClick={onRetry}>Check again</button> : null}{portalLink}</>}
    >
      <p role="alert">The CICT Engineering Portal did not answer the access check. This is usually temporary and does not mean your access was removed. Check again in a moment.</p>
    </StateCard>
  );
}

/**
 * The state the Portal reports for this application after EQ answered 401 and one Portal refresh did not help
 * (API_CONTRACT s1.2, PORTAL_INTEGRATION_PLAN s4). Signed-out users are offered the Portal sign-in with this page as the return.
 * `ready` is shown only when EQ still refused the session after the automatic reopen; `onOpenSession` retries the EQ session.
 */
export function PortalAccessState({ access, returnPath, onRetry, onOpenSession }: {
  access: AccessStatus;
  returnPath: string;
  onRetry?: () => void;
  onOpenSession?: () => void;
}) {
  const retry = onRetry ? <button type="button" className="btn" onClick={onRetry}>Check again</button> : null;
  switch (access.status) {
    case 'password-change-required':
      return (
        <StateCard title="Password change required" tone="warn" actions={<a className="btn btn-primary" href={loginUrl(returnPath)}>Change password in the Portal</a>}>
          <p>Complete your temporary password change in the CICT Engineering Portal before opening EQ &amp; FAC Asset Management.</p>
        </StateCard>
      );
    case 'denied':
      return (
        <StateCard title="No EQ & FAC Asset Management access" tone="warn" actions={portalLink}>
          <p>You do not have EQ &amp; FAC Asset Management access. Contact the Portal administrator if you need it.</p>
          <Reference id={access.correlationId} />
        </StateCard>
      );
    case 'pending':
      return (
        <StateCard title="Access is being prepared" tone="warn" actions={<>{retry}{portalLink}</>}>
          <p>Your EQ &amp; FAC Asset Management account is being prepared. Check again shortly.</p>
          <Reference id={access.correlationId} />
        </StateCard>
      );
    case 'ready':
      return (
        <StateCard
          title="Your access is ready"
          tone="warn"
          actions={<>{onOpenSession ? <button type="button" className="btn btn-primary" onClick={onOpenSession}>Open EQ &amp; FAC Asset Management</button> : null}{portalLink}</>}
        >
          <p>The Portal reports that your EQ &amp; FAC Asset Management access is ready, but this session could not be opened yet. Try again; if this continues, return to the Portal and open the application from there.</p>
          <Reference id={access.correlationId} />
        </StateCard>
      );
    case 'failed':
    case 'conflict':
      return (
        <StateCard title="Access could not be prepared" tone="error" actions={<>{retry}{portalLink}</>}>
          <p>Access could not be prepared; contact the Portal administrator and quote the reference below.</p>
          {access.errorCode ? <p className="muted">Error code: <code>{access.errorCode}</code></p> : null}
          <Reference id={access.correlationId} />
        </StateCard>
      );
    default:
      return <SignedOutState returnPath={returnPath} />;
  }
}

export function NoAccessState() {
  return (
    <StateCard title="No access" tone="warn">
      <p>No access - contact the EQ &amp; FAC Asset Management Admin.</p>
    </StateCard>
  );
}

export function NotAvailableState() {
  return (
    <StateCard title="This tab is not available for your role" tone="warn">
      <p>Your role does not include this part of the application. Use the navigation to open a tab you can use.</p>
    </StateCard>
  );
}

export function NotFoundState() {
  return (
    <StateCard title="Page not found" tone="info" actions={startLink}>
      <p>That address does not match a page in EQ &amp; FAC Asset Management.</p>
    </StateCard>
  );
}
