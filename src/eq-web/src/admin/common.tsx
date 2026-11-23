import { useState, type ReactNode } from 'react';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { ApiError } from '../api/errors';
import type { AdminClient } from '../api/dataSource';
import { useDataSource } from '../app/DataSourceContext';
import type { OperationalStatus } from './types';
import { Icon, StatusBadge as U1StatusBadge } from '../ui/u1';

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
export function ProblemText({ error }: { error: unknown }) {
  if (!error) return null;
  const api = error instanceof ApiError ? error : null;
  const fields = api ? Object.entries(api.fieldErrors) : [];
  return (
    <div className="notice error admin-problem" role="alert">
      <Icon name="alert" />
      <div>
      <strong>{api ? api.message : 'The request failed.'}</strong>
      {api && api.code ? <span className="muted"> ({api.code})</span> : null}
      {fields.length > 0 ? (
        <ul>{fields.map(([field, messages]) => <li key={field}><code>{field}</code>: {messages.join(' ')}</li>)}</ul>
      ) : null}
      {api?.correlationId ? <div className="muted">Reference: <code>{api.correlationId}</code></div> : null}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field admin-field">
      <span className="label admin-label">{label}</span>
      {children}
      {hint ? <span className="hint admin-hint">{hint}</span> : null}
    </label>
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
