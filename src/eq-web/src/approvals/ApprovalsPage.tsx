import { useContext, useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Field, ProblemText } from '../admin/common';
import { useDataSource } from '../app/DataSourceContext';
import { useSession } from '../app/session';
import { ErrorState, LoadingState, NoAccessState } from '../app/states';
import { Dialog, fmtDate, fmtInstant } from '../ui/u1';
import { PendingApprovalTargets, useApprovalInbox, type ApprovalItem } from './approvalData';

// UI-14 (D-585): with `link` the badge says a change is waiting and opens Approvals, where the request is listed. Without it the
// badge stays plain text (it sits inside links and table rows elsewhere).
export function ApprovalBadge({ target, link }: { target: string; link?: boolean }) {
  const pending = useContext(PendingApprovalTargets);
  if (!pending?.has(target)) return null;
  return link ? <Link className="tag approval-badge" to="/approvals" title="A requested change to this record is waiting for a decision. The record stays as it is until then.">Change awaiting approval · view request</Link>
    : <span className="tag approval-badge">Awaiting approval</span>;
}

/** UI-06 (D-585): where the subject of a request opens, from its target key. Null when the app has no page for it. */
export function approvalTargetLink(targetKey: string | undefined): string | null {
  const [kind, id] = (targetKey ?? '').split(':');
  if (!id) return null;
  return kind === 'job' ? `/eq/jobs/special/${id}` : kind === 'equipment' ? `/eq/equipment/${id}` : kind === 'fac-job' ? `/fac/jobs/${id}`
    : kind === 'position' ? `/eq/jobs/spare-parts?part=${id}` : null;
}

const stateLabels: Record<ApprovalItem['state'], string> = {
  pending: 'Awaiting approval', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn', selfAuthorised: 'Self-authorised',
};

type Decision = 'approve' | 'reject' | 'withdraw';
const DECIDED_FIRST = 10;
const decisionLabels = { approve: 'Approve', reject: 'Reject', withdraw: 'Withdraw' };

export function ApprovalsPage() {
  const session = useSession();
  const enabled = !!session.data?.engineering?.approvals;
  const inbox = useApprovalInbox(enabled);
  const { work } = useDataSource();
  const client = useQueryClient();
  const [selected, setSelected] = useState<{ item: ApprovalItem; decision: Decision } | null>(null);
  const [reason, setReason] = useState('');
  const [more, setMore] = useState(false);
  const save = useMutation({ mutationFn: ({ item, decision }: NonNullable<typeof selected>) =>
    work!.command('POST', `/approvals/${item.id}/${decision}`, { reason: decision === 'reject' ? reason.trim() : null }),
    onSuccess: () => { setSelected(null); void client.invalidateQueries(); } });
  const open = (item: ApprovalItem, decision: Decision) => { save.reset(); setReason(''); setSelected({ item, decision }); };
  if (!enabled || !work) return <NoAccessState />;
  if (inbox.isPending) return <LoadingState label="Loading approvals" />;
  if (inbox.isError) return <ErrorState error={inbox.error} onRetry={() => void inbox.refetch()} />;
  const close = () => { if (!save.isPending) setSelected(null); };
  const decided = inbox.data.mine.filter((item) => item.state !== 'pending');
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
      {inbox.data.mine.length ? null : <p className="muted">You have not raised any requests.</p>}
      {inbox.data.mine.filter((item) => item.state === 'pending').map((item) => <ApprovalCard key={item.id} item={item}>
        <button type="button" className="btn" onClick={() => open(item, 'withdraw')}>Withdraw</button>
      </ApprovalCard>)}
      {decided.length ? <>
        <h3 className="approval-decided-title">Decided requests <span className="tag">{decided.length}</span></h3>
        <p className="muted small">Newest first. Open a line to see the request.</p>
        {decided.slice(0, more ? decided.length : DECIDED_FIRST).map((item) => <details key={item.id} className="approval-decided">
          <summary><span className={`tag approval-state ${stateTones[item.state]}`}>{stateLabels[item.state]}</span> <span className="approval-decided-label">{item.label}</span> <span className="muted small">{fmtInstant(item.decidedUtc ?? item.requestedUtc)}</span></summary>
          <ApprovalCard item={item}>{null}</ApprovalCard>
        </details>)}
        {decided.length > DECIDED_FIRST ? <button type="button" className="btn" onClick={() => setMore(!more)}>{more ? 'Show fewer' : `Show all ${decided.length} decided requests`}</button> : null}
      </> : null}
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
const stateTones: Record<ApprovalItem['state'], string> = { pending: 'gold', approved: 'green', rejected: 'red', withdrawn: '', selfAuthorised: 'green' };

// U2-C80 (D-577): each request reads as action, subject, who / when, reason, a "What changes" table (current -> requested),
// the current record and, folded, the other details sent with the request. Technical ids and JSON are not shown.
function ApprovalCard({ item, children }: { item: ApprovalItem; children: React.ReactNode }) {
  const cut = item.label.indexOf(': ');
  const action = cut > 0 ? item.label.slice(0, cut) : item.label;
  const subject = cut > 0 ? item.label.slice(cut + 2) : null;
  const { changes, current, other } = describe(item);
  const to = approvalTargetLink(item.targetKey);
  const decidedItem = item.state !== 'pending';
  return <article className="approval-card" aria-label={item.label}>
    <header className="approval-head">
      <div>
        <p className="approval-action">{action}</p>
        <h3>{to ? <Link to={to} title="Open this record">{subject ?? action}</Link> : subject ?? action}</h3>
      </div>
      <span className={`tag approval-state ${stateTones[item.state]}`}>{stateLabels[item.state]}</span>
    </header>
    <dl className="approval-meta">
      <div><dt>Section</dt><dd>{item.section}</dd></div>
      <div><dt>Requested by</dt><dd>{item.requester}</dd></div>
      <div><dt>Requested on</dt><dd>{fmtInstant(item.requestedUtc)}</dd></div>
      {item.decidedUtc ? <div><dt>{stateLabels[item.state]} by</dt><dd>{item.decidedBy}{' · '}{fmtInstant(item.decidedUtc)}</dd></div> : null}
    </dl>
    <div className="approval-reason"><span>Reason for the request</span><p>{item.reason || 'None given'}</p></div>
    {item.decisionReason ? <div className="approval-reason is-decision"><span>Decision reason</span><p>{item.decisionReason}</p></div> : null}
    <section className="approval-section" aria-label="What changes">
      <h4>What changes</h4>
      {changes.length ? <table className="approval-changes">
        <thead><tr><th scope="col">Field</th><th scope="col">{decidedItem ? 'When requested' : 'Current'}</th><th scope="col">Requested</th></tr></thead>
        <tbody>{changes.map((row) => <tr key={row.key} className={row.changed ? 'is-changed' : undefined}>
          <th scope="row">{row.label}</th>
          <td data-label={decidedItem ? 'When requested' : 'Current'}>{row.current}</td>
          <td data-label="Requested"><strong>{row.requested}</strong>{row.note ? <span className="approval-delta">{row.note}</span> : null}
            {row.changed ? null : <span className="approval-same">No change</span>}</td>
        </tr>)}</tbody>
      </table> : <p className="approval-none">The change is the action itself: <strong>{action}</strong>.</p>}
    </section>
    {current.length ? <section className="approval-section" aria-label={decidedItem ? 'Record when requested' : 'Current record'}>
      <h4>{decidedItem ? 'Record when requested' : 'Current record'}</h4>
      {decidedItem ? <p className="muted small">The values at the time of the request. They may have changed since.</p> : null}
      <dl className="approval-facts">{current.map((row) => <div key={row.key}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>
    </section> : null}
    {other.length ? <details className="approval-other"><summary>Other details in the request ({other.length})</summary>
      <dl className="approval-facts">{other.map((row) => <div key={row.key}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>
    </details> : null}
    {children ? <div className="row approval-actions">{children}</div> : null}
  </article>;
}

const spareLabels: Record<string, string> = { replacedOn: 'Replaced on (latest recorded → requested)', nextReplacementOn: 'Next replacement date', expectedLifeMonths: 'Expected life', currentItemOn: 'Replaced / fitted date',
  itemDescription: 'Item description', brand: 'Brand', modelOrPartNumber: 'Model / part number', serialNumber: 'Serial number' };
const fieldLabels: Record<string, string> = { ...spareLabels, replacedOn: 'Replaced on', plannedOn: 'Due date (planned on)', dueOn: 'Due date', workStatus: 'Work status',
  isCancelled: 'Cancelled', currentStatus: 'Status', lifecycle: 'Lifecycle', frequencyCode: 'Frequency', kind: 'Type', openingLastDoneOn: 'Last done on (opening)',
  defaultExpectedLifeMonths: 'Default expected life', activeEquipmentCount: 'Active equipment of the type', workDate: 'Work date', workState: 'Work state',
  replacementDates: 'Recorded replacement dates', responsiblePerson: 'Responsible person', remarks: 'Remarks', condition: 'Condition' };
const enumKeys = new Set(['workStatus', 'kind', 'priority', 'state', 'condition', 'currentStatus', 'lifecycle', 'purpose', 'workState', 'level', 'status']);
const enumWords: Record<string, string> = { readyForOps: 'Ready for OPS', isolated: 'Isolated', oneTime: 'One-time', inProgress: 'In progress' };
const guid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isoDate = /^\d{4}-\d{2}-\d{2}$/;

type Row = { key: string; label: string; current: string; requested: string; changed: boolean; note?: string };
type Fact = { key: string; label: string; value: string };

const record = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const hidden = (key: string, value: unknown) => /^(id|reason|version|target|idempotencyKey)$/i.test(key) || /Ids?$/.test(key)
  || (/^expected/.test(key) && !/LifeMonths$/.test(key)) || (typeof value === 'string' && guid.test(value));
const words = (key: string) => { const text = key.replace(/([A-Z])/g, ' $1').toLowerCase(); return text.charAt(0).toUpperCase() + text.slice(1); };
const labelOf = (key: string) => fieldLabels[key] ?? words(key);

function show(key: string, value: unknown): string {
  if (value == null || value === '') return 'Not recorded';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'number') return /months$/i.test(key) ? `${value} months` : value.toLocaleString('en-GB');
  if (Array.isArray(value)) return value.length ? value.map((entry) => show(key, entry)).join(', ') : 'None';
  if (typeof value === 'object') return Object.entries(value).filter(([inner, field]) => !hidden(inner, field) && field != null)
    .map(([inner, field]) => show(inner, field)).join(' ') || 'Not recorded';
  const text = String(value);
  if (isoDate.test(text)) return fmtDate(text);
  if (/^\d{4}-\d{2}-\d{2}T/.test(text)) return fmtInstant(text);
  if (enumWords[text]) return enumWords[text];
  return enumKeys.has(key) && /^[a-z]+([A-Z][a-z]*)*$/.test(text) ? words(text) : text;
}

function delta(before: unknown, after: unknown): string | undefined {
  if (typeof before !== 'string' || typeof after !== 'string' || !isoDate.test(before) || !isoDate.test(after)) return undefined;
  const days = Math.round((Date.parse(after) - Date.parse(before)) / 86_400_000);
  return days === 0 ? undefined : `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} ${days > 0 ? 'later' : 'earlier'}`;
}

// Requests nest some values (job.correct `job`, fac.correction `cycle`): one level is lifted so they line up with the snapshot.
function flatten(value: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(record(value))) {
    if (field && typeof field === 'object' && !Array.isArray(field) && key !== 'target') {
      for (const [inner, innerField] of Object.entries(field)) if (!(inner in out)) out[inner] = innerField;
    } else out[key] = field;
  }
  return out;
}

function describe(item: ApprovalItem): { changes: Row[]; current: Fact[]; other: Fact[] } {
  const old = record(item.oldValue);
  const requested = flatten(item.requestedValue);
  const spare = spareOperations.includes(item.operation);
  const keys = spare ? Object.keys(spareLabels).filter((key) => requested[key] != null)
    : Object.keys(requested).filter((key) => key in old && !hidden(key, requested[key]));
  const changes = keys.map((key): Row => ({ key, label: spare ? spareLabels[key]! : labelOf(key), current: show(key, old[key]), requested: show(key, requested[key]),
    changed: show(key, old[key]) !== show(key, requested[key]), note: delta(old[key], requested[key]) }))
    .filter((row) => spare || row.changed);
  const used = new Set(spare ? keys : changes.map((row) => row.key));
  const current = Object.entries(old).filter(([key, value]) => !used.has(key) && !hidden(key, value) && value != null)
    .map(([key, value]): Fact => ({ key, label: labelOf(key), value: show(key, value) }));
  const other = Object.entries(requested).filter(([key, value]) => !used.has(key) && !(key in old) && !hidden(key, value) && value != null && value !== '')
    .map(([key, value]): Fact => ({ key, label: labelOf(key), value: show(key, value) }));
  return { changes, current, other };
}
