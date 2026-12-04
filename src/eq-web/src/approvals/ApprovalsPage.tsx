import { useContext, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Field, ProblemText } from '../admin/common';
import { useDataSource } from '../app/DataSourceContext';
import { useSession } from '../app/session';
import { ErrorState, LoadingState, NoAccessState } from '../app/states';
import { Dialog, fmtDate, fmtInstant } from '../ui/u1';
import { PendingApprovalTargets, useApprovalInbox, type ApprovalItem } from './approvalData';

export function ApprovalBadge({ target }: { target: string }) {
  const pending = useContext(PendingApprovalTargets);
  return pending?.has(target) ? <span className="tag approval-badge">Awaiting approval</span> : null;
}

const stateLabels: Record<ApprovalItem['state'], string> = {
  pending: 'Awaiting approval', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn', selfAuthorised: 'Self-authorised',
};

type Decision = 'approve' | 'reject' | 'withdraw';
const decisionLabels = { approve: 'Approve', reject: 'Reject', withdraw: 'Withdraw' };

export function ApprovalsPage() {
  const session = useSession();
  const enabled = !!session.data?.engineering?.approvals;
  const inbox = useApprovalInbox(enabled);
  const { work } = useDataSource();
  const client = useQueryClient();
  const [selected, setSelected] = useState<{ item: ApprovalItem; decision: Decision } | null>(null);
  const [reason, setReason] = useState('');
  const save = useMutation({ mutationFn: ({ item, decision }: NonNullable<typeof selected>) =>
    work!.command('POST', `/approvals/${item.id}/${decision}`, { reason: decision === 'reject' ? reason.trim() : null }),
    onSuccess: () => { setSelected(null); void client.invalidateQueries(); } });
  const open = (item: ApprovalItem, decision: Decision) => { save.reset(); setReason(''); setSelected({ item, decision }); };
  if (!enabled || !work) return <NoAccessState />;
  if (inbox.isPending) return <LoadingState label="Loading approvals" />;
  if (inbox.isError) return <ErrorState error={inbox.error} onRetry={() => void inbox.refetch()} />;
  const close = () => { if (!save.isPending) setSelected(null); };
  return <section className="admin-page approval-page" aria-labelledby="approvals-title">
    <h1 id="approvals-title">Approvals</h1>
    <div className="admin-card">
      <h2>For your decision <span className="tag">{inbox.data.count}</span></h2>
      {inbox.data.pending.length ? inbox.data.pending.map((item) => <ApprovalCard key={item.id} item={item}>
        <button type="button" className="btn btn-primary" onClick={() => open(item, 'approve')}>Approve</button>
        <button type="button" className="btn" onClick={() => open(item, 'reject')}>Reject</button>
      </ApprovalCard>) : <p className="muted">No requests for your decision.</p>}
    </div>
    <div className="admin-card">
      <h2>My requests</h2>
      {inbox.data.mine.length ? inbox.data.mine.map((item) => <ApprovalCard key={item.id} item={item}>
        {item.state === 'pending' ? <button type="button" className="btn" onClick={() => open(item, 'withdraw')}>Withdraw</button> : null}
      </ApprovalCard>) : <p className="muted">You have not raised any requests.</p>}
    </div>
    {selected ? <Dialog title={`${decisionLabels[selected.decision]} request`} onClose={close}
      foot={<><button type="button" className="btn" onClick={close} disabled={save.isPending}>Back</button>
        <button form="approval-decision" type="submit" className="btn btn-primary" disabled={save.isPending || (selected.decision === 'reject' && !reason.trim())}>{decisionLabels[selected.decision]}</button></>}>
      <form id="approval-decision" onSubmit={(event) => { event.preventDefault(); save.mutate(selected); }}>
        <p>{selected.item.label}</p>
        {selected.decision === 'reject' ? <Field label="Rejection reason"><textarea required maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} /></Field> : null}
        <ProblemText error={save.error} />
      </form>
    </Dialog> : null}
  </section>;
}

// Spare-part requests compared field by field (Repair-U2ac, D-528: back-dated register replacements too).
const spareOperations = ['sparepart.changeNextReplacement', 'sparepart.amend', 'sparepart.recordReplacement', 'sparepart.add'];

function ApprovalCard({ item, children }: { item: ApprovalItem; children: React.ReactNode }) {
  const spare = spareOperations.includes(item.operation);
  return <article className="approval-card">
    <h3>{item.label}</h3>
    <p className="muted small">{item.section}{' \u00b7 '}{item.requester}{' \u00b7 '}{fmtInstant(item.requestedUtc)} <span className="tag">{stateLabels[item.state]}</span></p>
    <p><strong>Reason:</strong> {item.reason}</p>
    {item.decidedUtc ? <p className="muted small">{stateLabels[item.state]} by {item.decidedBy}{' \u00b7 '}{fmtInstant(item.decidedUtc)}{item.decisionReason ? ` \u00b7 ${item.decisionReason}` : ''}</p> : null}
    <details open={spare ? true : undefined}><summary>Compare current and requested values</summary>
      {spare ? <SpareChanges item={item} /> :
      <div className="approval-values"><div><h4>At request time</h4><Values value={item.oldValue} /></div><div><h4>Requested</h4><Values value={item.requestedValue} /></div></div>
      }
    </details>
    {children ? <div className="row approval-actions">{children}</div> : null}
  </article>;
}

const spareLabels = { replacedOn: 'Replaced on (latest recorded → requested)', nextReplacementOn: 'Next replacement date', expectedLifeMonths: 'Expected life', currentItemOn: 'Replaced / fitted date',
  itemDescription: 'Item description', brand: 'Brand', modelOrPartNumber: 'Model / part number', serialNumber: 'Serial number' };

function SpareChanges({ item }: { item: ApprovalItem }) {
  const values = (value: unknown): Record<string, unknown> => value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const old = values(item.oldValue);
  const requested = values(item.requestedValue);
  const display = (key: string, value: unknown) => value == null || value === '' ? 'Not recorded'
    : key === 'expectedLifeMonths' ? `${String(value)} months`
      : key === 'nextReplacementOn' || key === 'currentItemOn' || key === 'replacedOn' ? fmtDate(String(value)) : String(value);
  return <dl>{Object.entries(spareLabels).filter(([key]) => requested[key] != null).map(([key, label]) =>
    <div key={key}><dt>{label}</dt><dd>{display(key, old[key])} → <strong>{display(key, requested[key])}</strong></dd></div>)}</dl>;
}

function Values({ value }: { value: unknown }) {
  const entries = value && typeof value === 'object' ? Object.entries(value).filter(([key, field]) =>
    field != null && !/^(reason|version|expected)/i.test(key)) : [];
  return entries.length ? <dl>{entries.map(([key, field]) => <div key={key}><dt>{key.replace(/([A-Z])/g, ' $1')}</dt>
    <dd>{field === 'readyForOps' ? 'Ready for OPS' : field === 'isolated' ? 'Isolated' : typeof field === 'object' ? JSON.stringify(field) : String(field)}</dd></div>)}</dl> : <p className="muted">None recorded</p>;
}
