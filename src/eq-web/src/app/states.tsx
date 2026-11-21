import type { ReactNode } from 'react';
import { ApiError } from '../api/errors';
import { loginUrl } from './paths';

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

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const api = error instanceof ApiError ? error : null;
  return (
    <StateCard
      title="This page could not be loaded"
      tone="error"
      actions={onRetry ? <button type="button" className="btn" onClick={onRetry}>Try again</button> : null}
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

export function AccessNotReadyState({ onRetry }: { onRetry?: () => void }) {
  return (
    <StateCard
      title="Your access is not ready"
      tone="warn"
      actions={onRetry ? <button type="button" className="btn" onClick={onRetry}>Check again</button> : null}
    >
      <p>You are signed in, but your account has not been set up for this application yet. Contact the EQ &amp; FAC Asset Management Admin.</p>
    </StateCard>
  );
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
    <StateCard title="Page not found" tone="info">
      <p>That address does not match a page in EQ &amp; FAC Asset Management.</p>
    </StateCard>
  );
}
