import { cloneElement, isValidElement, useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { ApiError } from '../api/errors';
import type { AdminClient } from '../api/dataSource';
import { useDataSource } from '../app/DataSourceContext';
import type { OperationalStatus } from './types';
import { Icon, StatusBadge as U1StatusBadge } from '../ui/u1';
import { SearchableSelect } from '../ui/SearchableSelect';

export function useAdmin(): AdminClient | null {
  return useDataSource().admin ?? null;
}

export const STATUS_LABEL: Record<OperationalStatus, string> = { readyForOps: 'Ready for OPS', isolated: 'Isolated' };

/** Display of an instant in Asia/Colombo (UTC+05:30, no daylight saving). Audit instants are UTC on the server. */
export function colombo(utc: string | null | undefined): string {
  if (!utc) return '-';
  const d = new Date(utc);
  if (Number.isNaN(d.getTime())) return '-';
  const local = new Date(d.getTime() + 330 * 60_000);
  return `${local.toISOString().slice(0, 16).replace('T', ' ')} (Colombo)`;
}

/** Server problem rendered as text: title, field errors and the correlation reference. Never server internals. */
export function ProblemText({ error, fieldLabels = {}, fallback = 'The request failed.' }: { error: unknown; fieldLabels?: Record<string, string>; fallback?: string }) {
  if (!error) return null;
  const api = error instanceof ApiError ? error : null;
  const fields = api ? Object.entries(api.fieldErrors) : [];
  return (
    <div className="notice error admin-problem" role="alert">
      <Icon name="alert" />
      <div>
      <strong>{api ? api.message : fallback}</strong>
      {!api && error instanceof Error && error.message ? <div className="muted">Details: {error.name}: {error.message}</div> : null}
      {api && api.code ? <span className="muted"> ({api.code})</span> : null}
      {fields.length > 0 ? (
        <ul>{fields.map(([field, messages]) => <li key={field}>{fieldLabels[field] ?? <code>{field}</code>}: {messages.join(' ')}</li>)}</ul>
      ) : null}
      {api?.correlationId ? <div className="muted">Reference: <code>{api.correlationId}</code></div> : null}
      </div>
    </div>
  );
}

/**
 * Labelled form control. With `error` (Repair-U2c F7, prototype dialogs.js field()) the message is shown below the control and the control
 * is marked aria-invalid and described by it; `id` gives the control an id that an error summary can link to.
 */
export function Field({ label, children, hint, error, id }: { label: string; children: ReactNode; hint?: string; error?: string | null; id?: string }) {
  const labelId = useId();
  const searchable = isValidElement(children) && children.type === SearchableSelect;
  const errId = id ? `${id}-err` : `${labelId}-err`;
  const hintId = searchable && hint ? `${labelId}-hint` : undefined;
  const describedBy = [hintId, error ? errId : null].filter(Boolean).join(' ');
  const control = (id || error || searchable) && isValidElement(children)
    ? cloneElement(children as ReactElement<Record<string, unknown>>, { ...(id ? { id } : {}), ...(searchable ? { 'aria-labelledby': labelId } : {}), ...(error ? { 'aria-invalid': true } : {}), ...(describedBy ? { 'aria-describedby': describedBy } : {}) })
    : children;
  return (
    <label className="field admin-field">
      <span className="label admin-label" id={searchable ? labelId : undefined}>{label}</span>
      {control}
      {hint ? <span className="hint admin-hint" id={hintId}>{hint}</span> : null}
      {error ? <span className="err" id={errId}><Icon name="alert" />{error}</span> : null}
    </label>
  );
}

/** Prototype dialogs.js errorSummary(): "Nothing was saved. n items need attention:" with links that focus each field. */
export function ErrorSummary({ items, focusKey }: { items: Array<[string, string]>; focusKey: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (items.length) ref.current?.focus(); }, [focusKey]); // eslint-disable-line react-hooks/exhaustive-deps -- focus once per submit attempt
  if (!items.length) return null;
  return (
    <div ref={ref} className="err-summary" role="alert" tabIndex={-1}>
      <strong>Nothing was saved. {items.length} {items.length === 1 ? 'item needs' : 'items need'} attention:</strong>
      <ul>{items.map(([id, msg]) => <li key={id}><a href={`#${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.focus(); }}>{msg}</a></li>)}</ul>
    </div>
  );
}

export function StatusBadge({ status }: { status: OperationalStatus }) {
  return <U1StatusBadge status={status} />;
}

export function Pill({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'ok' | 'warn' | 'muted' | 'danger' }) {
  const cls = { neutral: 'tag', ok: 'tag green', warn: 'tag gold', muted: 'tag dashed', danger: 'tag red' }[tone];
  return <span className={`${cls} pill-${tone}`}>{children}</span>;
}

/**
 * Command mutation that invalidates the given queries on success and keeps the server problem for display. A refused command
 * changes nothing on the server, so the form stays as typed for correction.
 */
export function useCommand<TBody, TResult = unknown>(run: (admin: AdminClient, body: TBody) => Promise<TResult>, invalidate: QueryKey[], onSuccess?: (r: TResult) => void) {
  const admin = useAdmin();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: TBody) => {
      if (!admin) throw new ApiError(0, 'admin_unavailable', 'Admin data is not available in this build.');
      return run(admin, body);
    },
    onSuccess: async (result) => {
      await Promise.all(invalidate.map((key) => client.invalidateQueries({ queryKey: key })));
      onSuccess?.(result);
    },
  });
}

export function AdminUnavailable() {
  return (
    <div className="placeholder">
      Admin configuration needs the EQ host and its database. The prototype build shows no Admin data.
    </div>
  );
}

/** Reason prompt kept inline (no blocking browser dialog). */
export function ReasonAction({ label, confirmLabel, onSubmit, busy, danger }: { label: string; confirmLabel?: string; onSubmit: (reason: string) => void; busy?: boolean; danger?: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open) return <button type="button" className={danger ? 'btn btn-small btn-danger' : 'btn btn-small'} onClick={() => setOpen(true)}>{label}</button>;
  return (
    <span className="reason-inline">
      <input aria-label={`Reason for ${label.toLowerCase()}`} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Reason (required)" />
      <button type="button" className="btn btn-small btn-primary" disabled={busy || reason.trim().length === 0} onClick={() => { onSubmit(reason.trim()); setOpen(false); setReason(''); }}>
        {confirmLabel ?? label}
      </button>
      <button type="button" className="btn btn-small" onClick={() => setOpen(false)}>Cancel</button>
    </span>
  );
}
