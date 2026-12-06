import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useQueryClient } from '@tanstack/react-query';
import { DataSourceContext } from '../app/DataSourceContext';
import { Field } from '../admin/common';
import { newIdempotencyKey, type AdminClient, type EqDataSource } from '../api/dataSource';
import { ApiError } from '../api/errors';
import { Dialog } from '../ui/u1';
import { approvalsKey, isApprovalPending } from './approvalData';

export function ApprovalProvider({ dataSource, children }: { dataSource: EqDataSource; children: ReactNode }) {
  const query = useQueryClient();
  const [prompt, setPrompt] = useState(false);
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState(false);
  const resolver = useRef<((value: string | null) => void) | null>(null);
  const ask = useCallback(() => new Promise<string | null>((resolve) => {
    if (resolver.current) { resolve(null); return; }
    resolver.current = resolve;
    setReason('');
    setPrompt(true);
  }), []);
  const close = (value: string | null) => {
    const settle = resolver.current;
    resolver.current = null;
    setPrompt(false);
    settle?.(value);
  };
  const source = useMemo(() => {
    const wrap = (client: AdminClient | undefined): AdminClient | undefined => client && ({
      ...client,
      command: async <Result,>(method: 'POST' | 'PUT', path: string, body: unknown, idempotencyKey?: string, approvalReason?: string) => {
        const key = idempotencyKey ?? (method === 'POST' || path === '/admin/access' ? newIdempotencyKey() : undefined);
        let result: Result;
        try {
          result = await client.command<Result>(method, path, body, key, approvalReason);
        } catch (error) {
          if (!(error instanceof ApiError) || error.code !== 'approval_reason_required') throw error;
          const entered = await ask();
          if (entered === null) throw new ApiError(422, 'approval_cancelled', 'No change was submitted.');
          result = await client.command<Result>(method, path, body, key, entered);
        }
        if (isApprovalPending(result)) {
          setNotice(true);
          void query.invalidateQueries({ queryKey: approvalsKey });
        }
        return result;
      },
    });
    return { ...dataSource, admin: wrap(dataSource.admin), work: wrap(dataSource.work) };
  }, [ask, dataSource, query]);

  return <DataSourceContext.Provider value={source}>
    {children}
    {notice ? <div className="notice info approval-notice" role="status">
      <span>Awaiting approval. The live value has not changed.</span>
      <button type="button" className="btn-sm" onClick={() => setNotice(false)}>Dismiss</button>
    </div> : null}
    {prompt ? createPortal(<Dialog title="Reason for change" labelledBy="approval-reason-title" onClose={() => close(null)}
      foot={<><button type="button" className="btn" onClick={() => close(null)}>Back</button><button type="submit" form="approval-reason-form" className="btn btn-primary" disabled={!reason.trim()}>Continue</button></>}>
      <form id="approval-reason-form" onSubmit={(event) => { event.preventDefault(); if (reason.trim()) close(reason.trim()); }}>
        <p className="muted">A reason is required. If you do not have approval authority, the change will wait for a decision.</p>
        <Field label="Reason"><textarea required maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} /></Field>
      </form>
    </Dialog>, document.body) : null}
  </DataSourceContext.Provider>;
}
