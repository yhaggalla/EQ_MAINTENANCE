import { useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../api/errors';
import { ErrorState, LoadingState } from '../app/states';
import { Field, Pill, ProblemText, colombo } from '../admin/common';
import { KIND_LABEL, WORK_KEY, WORK_LABEL, WorkUnavailable, useWork, useWorkCommand, useWorkRights } from './common';
import { EvidencePart } from './EvidencePart';
import { historyLink } from './HistoryPart';
import { TargetPicker, targetBody, targetText } from './SpecialJobsPart';
import type { JobDetail, LineView, PositionState, Selectable, SelectablePosition, TargetLevel } from './types';

type Panel = 'none' | 'edit' | 'progress' | 'complete' | 'cancel' | 'reopen' | 'correct';

/** One special job: record, replacement lines, timeline, corrections and the role-appropriate commands (S08, S09, S13). */
export function JobDetailPage() {
  const { jobId = '' } = useParams();
  const work = useWork();
  const rights = useWorkRights();
  const [panel, setPanel] = useState<Panel>('none');
  const job = useQuery({ queryKey: [...WORK_KEY, 'job', jobId], queryFn: ({ signal }) => work!.get<JobDetail>(`/jobs/${jobId}`, signal), enabled: !!work });
  const move = useWorkCommand((w, x: { to: 'start' | 'return-to-pending'; version: string }) => w.command('POST', `/jobs/${jobId}/${x.to}`, { version: x.version }));
  const display = useWorkCommand((w, x: { version: string; show: boolean }) => w.command('PUT', `/jobs/${jobId}/display`, { version: x.version, showOnDashboard: x.show, reason: null }));
  if (!work) return <section className="page"><h1>Special job</h1><WorkUnavailable /></section>;
  if (job.isPending) return <LoadingState label="Loading the special job" />;
  if (job.isError) return <ErrorState error={job.error} onRetry={() => void job.refetch()} />;
  const j = job.data;
  const open = !j.isCancelled && j.workStatus !== 'completed';
  const canCancel = open && (rights.admin || (j.createdBy.profileId === rights.profileId && j.reopenCount === 0));
  const close = () => setPanel('none');

  return (
    <section className="page work-page" aria-labelledby="page-title">
      <p><Link to="/eq/jobs/special">Back to Projects / Special</Link></p>
      <h1 id="page-title">{j.number}: {j.title}</h1>
      <div className="work-badges">
        <Pill tone={j.workStatus === 'completed' ? 'ok' : 'neutral'}>{WORK_LABEL[j.workStatus]}</Pill> <Pill>{KIND_LABEL[j.kind]}</Pill>
        {j.isCancelled ? <Pill tone="muted">Cancelled</Pill> : null}{j.reopenCount > 0 ? <Pill tone="warn">Reopened {j.reopenCount}x</Pill> : null}
        {!j.showOnDashboard ? <Pill tone="muted">Hidden from dashboard / 3D</Pill> : null}
      </div>
      <dl className="work-facts">
        <dt>Scope</dt><dd>{j.equipment ? j.equipment.code : `All active ${j.equipmentTypeCode} equipment`}{j.members ? ` (${j.members.map((m) => m.code).join(', ')})` : ''}</dd>
        <dt>Target</dt><dd>{targetText(j)}{j.equipment ? <> · <Link to={historyLink(j.equipment.id, j.target.level, j.target.partPositionId ?? j.target.subInstanceId ?? j.target.mainInstanceId)}>Scoped history</Link></> : null}</dd>
        <dt>Progress</dt><dd>{j.progressPercent !== null ? `${j.progressPercent}%` : 'Not updated'}{j.progressUpdatedOn ? ` (work date ${j.progressUpdatedOn})` : ''}{j.progressNote ? `: ${j.progressNote}` : ''}</dd>
        <dt>Planned</dt><dd>{j.plannedOn ?? '-'}{j.priority ? ` · priority ${j.priority}` : ''}{j.responsiblePerson ? ` · ${j.responsiblePerson}` : ''}</dd>
        <dt>Created</dt><dd>{j.createdBy.displayName}, {colombo(j.createdUtc)}</dd>
        {j.completion ? <><dt>{j.completion.previouslyCompleted ? 'Previously completed' : 'Completed'}</dt><dd>{j.completion.completedOn} (work date) · recorded {colombo(j.completion.completedUtc)} by {j.completion.completedBy?.displayName ?? '-'}{j.completion.completionNote ? `: ${j.completion.completionNote}` : ''}</dd></> : null}
        {j.cancellation ? <><dt>Cancelled</dt><dd>{j.cancellation.by.displayName}, {colombo(j.cancellation.utc)}: {j.cancellation.reason}</dd></> : null}
        {j.description ? <><dt>Description</dt><dd>{j.description}</dd></> : null}
      </dl>
      <p className="muted small">Operational status (Ready for OPS / Isolated) is independent of this job and changes only in EQ status.</p>

      {rights.write ? (
        <div className="admin-actions" role="group" aria-label="Job actions">
          {open && j.workStatus === 'pending' ? <button type="button" className="btn" disabled={move.isPending} onClick={() => move.mutate({ to: 'start', version: j.version })}>Start</button> : null}
          {open && j.workStatus === 'current' ? <button type="button" className="btn" disabled={move.isPending} onClick={() => move.mutate({ to: 'return-to-pending', version: j.version })}>Return to pending</button> : null}
          {open ? <button type="button" className="btn" onClick={() => setPanel('edit')}>Edit</button> : null}
          {open ? <button type="button" className="btn" onClick={() => setPanel('progress')}>Update progress</button> : null}
          {open ? <button type="button" className="btn btn-primary" onClick={() => setPanel('complete')}>Complete</button> : null}
          {canCancel ? <button type="button" className="btn btn-danger" onClick={() => setPanel('cancel')}>Cancel job</button> : null}
          {rights.admin && !j.isCancelled && j.workStatus === 'completed' ? <button type="button" className="btn" onClick={() => setPanel('reopen')}>Reopen (Admin)</button> : null}
          {rights.admin && !j.isCancelled && (j.workStatus === 'completed' || j.reopenCount > 0) ? <button type="button" className="btn" onClick={() => setPanel('correct')}>Correct (Admin)</button> : null}
          <button type="button" className="btn" disabled={display.isPending} onClick={() => display.mutate({ version: j.version, show: !j.showOnDashboard })}>{j.showOnDashboard ? 'Hide from dashboard / 3D' : 'Show on dashboard / 3D'}</button>
        </div>
      ) : <Pill tone="muted">Read-only</Pill>}
      <ProblemText error={move.error ?? display.error} />
      {panel === 'edit' ? <EditPanel job={j} onClose={close} /> : null}
      {panel === 'progress' ? <ProgressPanel job={j} onClose={close} /> : null}
      {panel === 'complete' ? <CompletePanel job={j} onClose={close} /> : null}
      {panel === 'cancel' ? <ReasonPanel job={j} path="cancel" title="Cancel job" hint="The job stays findable with Include cancelled, with who cancelled it and why. It is not deleted or counted as Completed." onClose={close} /> : null}
      {panel === 'reopen' ? <ReasonPanel job={j} path="reopen" title="Reopen completed job" hint="Reopening never reverses a recorded installation; committed lines stay as they are." onClose={close} /> : null}
      {panel === 'correct' ? <CorrectPanel job={j} onClose={close} /> : null}

      <h2>Replacement lines</h2>
      {j.lines.length === 0 ? <p className="muted">No replacement lines.</p> : (
        <table className="admin-table compact" data-testid="job-lines">
          <thead><tr><th>Position</th><th>Date</th><th>Removed</th><th>Installed</th><th>Qty</th><th>State</th><th>Register</th></tr></thead>
          <tbody>{j.lines.map((l) => (
            <tr key={l.id}>
              <td>{l.position.equipment.code} · {l.position.displayName}<div className="muted small">{l.position.mainCode} / {l.position.subCode}</div></td>
              <td>{l.replacedOn}</td>
              <td className="small">{l.removed.installation ? `${l.removed.installation.itemDescription}${l.removed.installation.serialNumber ? `, S/N ${l.removed.installation.serialNumber}` : ''}` : l.removed.itemKnown ? `${l.removed.description ?? ''} ${l.removed.serial ?? ''}`.trim() : 'Unknown (not tracked)'}</td>
              <td className="small">{l.itemDescription}{l.manufacturer ? ` · ${l.manufacturer}` : ''}{l.serialNumber ? ` · S/N ${l.serialNumber}` : ' · serial unknown'}</td>
              <td>{l.quantity} {l.uom}{l.mode === 'partial' ? ' (partial)' : ''}</td>
              <td>{l.state === 'voided' ? <Pill tone="muted">Voided</Pill> : 'Committed'}</td>
              <td className="small">{l.sparePart ? `${l.sparePart.condition ?? 'not recorded'}${l.sparePart.nextPredictedReplacement ? `, next ${l.sparePart.nextPredictedReplacement}` : ''}` : '-'}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      <EvidencePart job={j} />
      <h2>Timeline</h2>
      <ol className="work-timeline">{[...j.progress].reverse().map((e) => (
        <li key={e.id}><strong>{e.kind}</strong> {e.fromStatus && e.toStatus && e.fromStatus !== e.toStatus ? `${e.fromStatus} -> ${e.toStatus}` : ''} {e.percent !== null ? `${e.previousPercent ?? '-'}% -> ${e.percent}%` : ''} {e.businessDate ? `(work date ${e.businessDate})` : ''} · {e.actor.displayName}, {colombo(e.occurredUtc)}{e.reason ? `: ${e.reason}` : ''}</li>
      ))}</ol>
      {j.corrections.length > 0 ? (
        <>
          <h2>Admin corrections</h2>
          <ul>{j.corrections.map((c) => <li key={c.id}>#{c.number} {c.actor.displayName}, {colombo(c.occurredUtc)}: {c.reason} <code className="small mono-wrap">{JSON.stringify(c.items)}</code></li>)}</ul>
        </>
      ) : null}
    </section>
  );
}

function Conflict({ error, onReload }: { error: unknown; onReload: () => void }) {
  if (!(error instanceof ApiError) || error.status !== 409) return <ProblemText error={error} />;
  return <div><ProblemText error={error} /><button type="button" className="btn btn-small" onClick={onReload}>Reload and review</button></div>;
}

function useReload(jobId: string) {
  const work = useWork();
  const job = useQuery({ queryKey: [...WORK_KEY, 'job', jobId], queryFn: ({ signal }) => work!.get<JobDetail>(`/jobs/${jobId}`, signal), enabled: false });
  return () => void job.refetch();
}

function EditPanel({ job, onClose }: { job: JobDetail; onClose: () => void }) {
  const [f, setF] = useState({ kind: job.kind, title: job.title, description: job.description ?? '', priority: job.priority ?? '', plannedOn: job.plannedOn ?? '', responsiblePerson: job.responsiblePerson ?? '' });
  const [target, setTarget] = useState<{ level: TargetLevel; main: string; sub: string; part: string }>({ level: job.target.level, main: job.target.mainInstanceId ?? '', sub: job.target.subInstanceId ?? '', part: job.target.partPositionId ?? '' });
  const save = useWorkCommand((w, body: object) => w.command('PUT', `/jobs/${job.id}`, body), onClose);
  const reload = useReload(job.id);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({ version: job.version, target: job.equipment ? targetBody(target) : { level: 'equipment' }, kind: f.kind, title: f.title, description: f.description || null, priority: f.priority || null, plannedOn: f.plannedOn || null, responsiblePerson: f.responsiblePerson || null });
  };
  return (
    <form className="admin-card" onSubmit={submit} aria-label="Edit job">
      <h2>Edit</h2>
      {job.equipment ? <TargetPicker equipmentId={job.equipment.id} value={target} onChange={setTarget} /> : null}
      <div className="admin-grid">
        <Field label="Kind"><select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as typeof f.kind })}><option value="repair">Repair</option><option value="replacement">Replacement</option><option value="project">Project</option></select></Field>
        <Field label="Title"><input value={f.title} maxLength={200} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Priority"><select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}><option value="">None</option><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select></Field>
        <Field label="Planned date"><input type="date" value={f.plannedOn} onChange={(e) => setF({ ...f, plannedOn: e.target.value })} /></Field>
        <Field label="Responsible person"><input value={f.responsiblePerson} maxLength={200} onChange={(e) => setF({ ...f, responsiblePerson: e.target.value })} /></Field>
      </div>
      <Field label="Description"><textarea value={f.description} maxLength={4000} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      <Conflict error={save.error} onReload={reload} />
      <div className="admin-actions"><button type="submit" className="btn btn-primary" disabled={save.isPending}>Save</button><button type="button" className="btn" onClick={onClose}>Close</button></div>
    </form>
  );
}

function ProgressPanel({ job, onClose }: { job: JobDetail; onClose: () => void }) {
  const rights = useWorkRights();
  const [f, setF] = useState({ percent: String(job.progressPercent ?? 0), workDate: rights.today, note: '' });
  const save = useWorkCommand((w, body: object) => w.command('POST', `/jobs/${job.id}/progress`, body), onClose);
  return (
    <form className="admin-card" aria-label="Update progress" onSubmit={(e) => { e.preventDefault(); save.mutate({ version: job.version, percent: Number(f.percent), workDate: f.workDate, note: f.note }); }}>
      <h2>Update progress</h2>
      <div className="admin-grid">
        <Field label="Percent (0-99; use Complete for 100%)"><input inputMode="numeric" value={f.percent} onChange={(e) => setF({ ...f, percent: e.target.value.replace(/\D/g, '').slice(0, 2) })} /></Field>
        <Field label="Work date"><input type="date" max={rights.today} value={f.workDate} onChange={(e) => setF({ ...f, workDate: e.target.value })} /></Field>
      </div>
      <Field label="Progress note (required)"><textarea value={f.note} maxLength={2000} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
      <ProblemText error={save.error} />
      <div className="admin-actions"><button type="submit" className="btn btn-primary" disabled={save.isPending || !f.note.trim()}>Save progress</button><button type="button" className="btn" onClick={onClose}>Close</button></div>
    </form>
  );
}

function ReasonPanel({ job, path, title, hint, onClose }: { job: JobDetail; path: 'cancel' | 'reopen'; title: string; hint: string; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const save = useWorkCommand((w, body: object) => w.command('POST', `/jobs/${job.id}/${path}`, body), onClose);
  return (
    <form className="admin-card" aria-label={title} onSubmit={(e) => { e.preventDefault(); save.mutate({ version: job.version, reason }); }}>
      <h2>{title}</h2>
      <p className="muted">{hint}</p>
      <Field label="Reason (required)"><input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
      <ProblemText error={save.error} />
      <div className="admin-actions"><button type="submit" className={path === 'cancel' ? 'btn btn-danger' : 'btn btn-primary'} disabled={save.isPending || !reason.trim()}>{title}</button><button type="button" className="btn" onClick={onClose}>Close</button></div>
    </form>
  );
}

interface DraftLine {
  key: string; equipmentId: string; positionId: string; mode: 'full' | 'partial'; expected: string | null; removedQuantity: string; removedKnown: boolean; removedDescription: string;
  itemDescription: string; manufacturer: string; modelOrPartNumber: string; serialNumber: string; quantity: string; uom: string; replacedOn: string; note: string; conditionRemarks: string;
}

function inTarget(job: JobDetail, mainId: string, subId: string, posId: string): boolean {
  if (job.target.level === 'main') return mainId === job.target.mainInstanceId;
  if (job.target.level === 'sub') return subId === job.target.subInstanceId;
  if (job.target.level === 'part') return posId === job.target.partPositionId;
  return true;
}

function LineEditor({ job, line, onChange, onRemove, taken }: { job: JobDetail; line: DraftLine; onChange: (l: DraftLine) => void; onRemove: () => void; taken: string[] }) {
  const work = useWork();
  const rights = useWorkRights();
  const sel = useQuery({ queryKey: [...WORK_KEY, 'selectable', line.equipmentId], queryFn: ({ signal }) => work!.get<Selectable>(`/catalog/selectable?equipmentId=${line.equipmentId}`, signal), enabled: !!work && !!line.equipmentId });
  const options = useMemo(() => (sel.data?.mains ?? []).flatMap((m) => m.subs.flatMap((s) => s.positions.filter((p) => inTarget(job, m.instanceId, s.instanceId, p.id)).map((p) => ({ ...p, path: `${m.code} / ${s.code}` })))), [sel.data, job]);
  const position: (SelectablePosition & { path: string }) | undefined = options.find((p) => p.id === line.positionId);
  const state = useQuery({ queryKey: [...WORK_KEY, 'position', line.positionId], queryFn: ({ signal }) => work!.get<PositionState>(`/equipment/${line.equipmentId}/positions/${line.positionId}/installations`, signal), enabled: !!work && !!line.positionId });
  const choose = (id: string) => {
    const p = options.find((o) => o.id === id);
    onChange({ ...line, positionId: id, uom: p?.uom ?? 'ea', quantity: p?.kind === 'quantityLot' ? String(p.nominalQuantity ?? '') : '1', mode: 'full', expected: null });
  };
  const tracked = state.data?.current ?? [];
  return (
    <fieldset className="admin-subcard work-line">
      <legend>Replacement line</legend>
      <div className="admin-grid">
        {job.members ? <Field label="Equipment"><select value={line.equipmentId} onChange={(e) => onChange({ ...line, equipmentId: e.target.value, positionId: '' })}><option value="">Choose</option>{job.members.map((m) => <option key={m.id} value={m.id}>{m.code}</option>)}</select></Field> : null}
        <Field label="Main-part position"><select value={line.positionId} onChange={(e) => choose(e.target.value)}><option value="">Choose the specific position</option>{options.filter((o) => o.id === line.positionId || !taken.includes(o.id)).map((o) => <option key={o.id} value={o.id}>{o.path} · {o.displayName}{o.isMajorSparePart ? ' (major spare part)' : ''}</option>)}</select></Field>
        <Field label="Replaced date"><input type="date" max={rights.today} value={line.replacedOn} onChange={(e) => onChange({ ...line, replacedOn: e.target.value })} /></Field>
      </div>
      {line.positionId ? (
        <>
          <p className="small">Currently installed: {tracked.length === 0 ? 'nothing tracked (the removed item can be described or left Unknown)' : tracked.map((t) => `${t.itemDescription}${t.serialNumber ? `, S/N ${t.serialNumber}` : ', serial unknown'} (${t.remainingQuantity} ${t.uom}${t.installedOn ? `, since ${t.installedOn}` : ''})`).join('; ')}{state.data?.latestEventDate ? `. Latest recorded event ${state.data.latestEventDate}.` : ''}</p>
          <div className="admin-grid">
            {position?.kind === 'quantityLot' ? (
              <Field label="Mode"><select value={line.mode} onChange={(e) => onChange({ ...line, mode: e.target.value as 'full' | 'partial', expected: null })}><option value="full">Full (all open lots)</option><option value="partial">Partial (from one lot)</option></select></Field>
            ) : null}
            {line.mode === 'partial' ? (
              <>
                <Field label="Lot removed from"><select value={line.expected ?? ''} onChange={(e) => onChange({ ...line, expected: e.target.value || null })}><option value="">Choose</option>{tracked.map((t) => <option key={t.id} value={t.id}>{t.itemDescription} ({t.remainingQuantity} {t.uom})</option>)}</select></Field>
                <Field label={`Removed quantity (${line.uom})`}><input inputMode="decimal" value={line.removedQuantity} onChange={(e) => onChange({ ...line, removedQuantity: e.target.value })} /></Field>
              </>
            ) : null}
            <Field label={`Installed quantity (${line.uom})`}><input inputMode="decimal" value={line.quantity} disabled={position?.kind !== 'quantityLot'} onChange={(e) => onChange({ ...line, quantity: e.target.value })} /></Field>
          </div>
          {tracked.length === 0 ? (
            <div className="admin-grid">
              <label className="admin-check"><input type="checkbox" checked={line.removedKnown} onChange={(e) => onChange({ ...line, removedKnown: e.target.checked })} /> Removed item is known</label>
              {line.removedKnown ? <Field label="Removed item description"><input value={line.removedDescription} maxLength={500} onChange={(e) => onChange({ ...line, removedDescription: e.target.value })} /></Field> : null}
            </div>
          ) : null}
          <div className="admin-grid">
            <Field label="Installed item description"><input value={line.itemDescription} maxLength={500} onChange={(e) => onChange({ ...line, itemDescription: e.target.value })} /></Field>
            <Field label={position?.isMajorSparePart ? 'Brand (condition form)' : 'Manufacturer (optional)'}><input value={line.manufacturer} maxLength={200} onChange={(e) => onChange({ ...line, manufacturer: e.target.value })} /></Field>
            <Field label="Model / part no. (optional)"><input value={line.modelOrPartNumber} maxLength={200} onChange={(e) => onChange({ ...line, modelOrPartNumber: e.target.value })} /></Field>
            <Field label="Serial (optional)"><input value={line.serialNumber} maxLength={100} onChange={(e) => onChange({ ...line, serialNumber: e.target.value })} /></Field>
          </div>
          {position?.isMajorSparePart ? (
            <div className="admin-note" aria-label="Spare-part condition form">
              <strong>Spare-part condition (saved with the completion):</strong> condition Replaced, replaced date {line.replacedOn || '-'}, brand {line.manufacturer || 'unknown'}, model {line.modelOrPartNumber || 'unknown'}, serial {line.serialNumber || 'unknown'}.
              <Field label="Condition remarks (optional)"><textarea value={line.conditionRemarks} maxLength={2000} onChange={(e) => onChange({ ...line, conditionRemarks: e.target.value })} /></Field>
            </div>
          ) : null}
        </>
      ) : null}
      <button type="button" className="btn btn-small" onClick={onRemove}>Remove line</button>
    </fieldset>
  );
}

function newLine(job: JobDetail, date: string): DraftLine {
  return {
    key: crypto.randomUUID(), equipmentId: job.equipment?.id ?? '', positionId: '', mode: 'full', expected: null, removedQuantity: '', removedKnown: false, removedDescription: '',
    itemDescription: '', manufacturer: '', modelOrPartNumber: '', serialNumber: '', quantity: '1', uom: 'ea', replacedOn: date, note: '', conditionRemarks: '',
  };
}

/**
 * The user's view of the position is sent as expectedCurrentInstallationId: for a full replacement the newest open item/lot shown
 * in the form, for a partial one the chosen lot. If it changed meanwhile the server answers 409 installation_changed.
 */
function lineBody(l: DraftLine, shown: PositionState | undefined) {
  const expected = l.mode === 'partial' ? l.expected : shown?.newestOpenInstallationId ?? null;
  return {
    partPositionId: l.positionId || null, mode: l.mode, expectedCurrentInstallationId: expected, removedQuantity: l.mode === 'partial' && l.removedQuantity ? Number(l.removedQuantity) : null,
    removedItemKnown: expected ? false : l.removedKnown, removedItemDescription: !expected && l.removedKnown ? l.removedDescription || null : null, removedItemSerial: null,
    itemDescription: l.itemDescription || null, manufacturer: l.manufacturer || null, modelOrPartNumber: l.modelOrPartNumber || null, serialNumber: l.serialNumber || null,
    quantity: l.quantity ? Number(l.quantity) : null, uom: l.uom, replacedOn: l.replacedOn || null, note: l.note || null, conditionRemarks: l.conditionRemarks || null,
  };
}

function CompletePanel({ job, onClose }: { job: JobDetail; onClose: () => void }) {
  const rights = useWorkRights();
  const [completedOn, setCompletedOn] = useState(rights.today);
  const [note, setNote] = useState('');
  const committed = job.lines.filter((l) => l.state === 'committed');
  const [lines, setLines] = useState<DraftLine[]>(job.kind === 'replacement' && committed.length === 0 ? [newLine(job, rights.today)] : []);
  // One Idempotency-Key per dialog: a double-click or a resubmission after a timeout replays the same completion (JOB06).
  const [key] = useState(() => crypto.randomUUID());
  const save = useWorkCommand((w, body: object) => w.command('POST', `/jobs/${job.id}/complete`, body, key), onClose);
  const client = useQueryClient();
  const reload = useReload(job.id);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = { version: job.version, completedOn, completionNote: note, lines: lines.map((l) => lineBody(l, client.getQueryData<PositionState>([...WORK_KEY, 'position', l.positionId]))) };
    save.mutate(body);
  };
  return (
    <form className="admin-card" aria-label="Complete job" onSubmit={submit}>
      <h2>Complete</h2>
      <p className="muted small">The completion date is the business date the work was done (Asia/Colombo); the recording time is kept separately. No approval step follows.</p>
      <div className="admin-grid">
        <Field label="Completion date (work date)"><input type="date" max={rights.today} value={completedOn} onChange={(e) => setCompletedOn(e.target.value)} /></Field>
      </div>
      <Field label="Completion note (required)"><textarea value={note} maxLength={4000} onChange={(e) => setNote(e.target.value)} /></Field>
      {committed.length > 0 ? <p className="small">Committed lines kept from the earlier completion: {committed.map((l: LineView) => l.position.displayName).join(', ')}.</p> : null}
      {job.kind !== 'repair' ? (
        <>
          {lines.map((l, i) => (
            <LineEditor key={l.key} job={job} line={l} taken={[...lines.filter((_, k) => k !== i).map((x) => x.positionId), ...committed.map((c) => c.position.id)]}
              onChange={(n) => setLines((all) => all.map((x) => (x.key === l.key ? n : x)))} onRemove={() => setLines((all) => all.filter((x) => x.key !== l.key))} />
          ))}
          <button type="button" className="btn btn-small" onClick={() => setLines([...lines, newLine(job, completedOn)])}>Add replacement line</button>
        </>
      ) : <p className="muted small">A repair job records no replacement lines.</p>}
      <Conflict error={save.error} onReload={reload} />
      <div className="admin-actions"><button type="submit" className="btn btn-primary" disabled={save.isPending || !note.trim()}>Complete job</button><button type="button" className="btn" onClick={onClose}>Close</button></div>
    </form>
  );
}

function CorrectPanel({ job, onClose }: { job: JobDetail; onClose: () => void }) {
  const completed = job.workStatus === 'completed';
  const [reason, setReason] = useState('');
  const [fields, setFields] = useState({ completionNote: job.completion?.completionNote ?? '', completedOn: job.completion?.completedOn ?? '' });
  const [voids, setVoids] = useState<string[]>([]);
  const [serials, setSerials] = useState<Record<string, string>>({});
  const save = useWorkCommand((w, body: object) => w.command('POST', `/jobs/${job.id}/corrections`, body), onClose);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const jobFields = completed && (fields.completionNote !== (job.completion?.completionNote ?? '') || fields.completedOn !== (job.completion?.completedOn ?? ''))
      ? { completionNote: fields.completionNote, completedOn: fields.completedOn } : null;
    save.mutate({
      version: job.version, reason, job: jobFields,
      lineAmendments: Object.entries(serials).filter(([id]) => !voids.includes(id)).map(([lineId, serialNumber]) => ({ lineId, lineVersion: job.lines.find((l) => l.id === lineId)!.version, serialNumber })),
      voidLines: voids.map((lineId) => ({ lineId, lineVersion: job.lines.find((l) => l.id === lineId)!.version })),
    });
  };
  return (
    <form className="admin-card" aria-label="Admin correction" onSubmit={submit}>
      <h2>Admin correction</h2>
      <p className="muted small">Prior values are kept in the correction record and audit. A line can be voided only while its installation is the latest at the position; a later replacement is never erased or overwritten.</p>
      {completed ? (
        <div className="admin-grid">
          <Field label="Completion date"><input type="date" value={fields.completedOn} onChange={(e) => setFields({ ...fields, completedOn: e.target.value })} /></Field>
          <Field label="Completion note"><input value={fields.completionNote} maxLength={4000} onChange={(e) => setFields({ ...fields, completionNote: e.target.value })} /></Field>
        </div>
      ) : null}
      {job.lines.filter((l) => l.state === 'committed').map((l) => (
        <div key={l.id} className="admin-inline-form">
          <span>{l.position.displayName}</span>
          <Field label={`Serial for ${l.position.displayName}`}><input value={serials[l.id] ?? l.serialNumber ?? ''} maxLength={100} onChange={(e) => setSerials({ ...serials, [l.id]: e.target.value })} /></Field>
          <label className="admin-check"><input type="checkbox" checked={voids.includes(l.id)} onChange={(e) => setVoids(e.target.checked ? [...voids, l.id] : voids.filter((v) => v !== l.id))} /> Void this line</label>
        </div>
      ))}
      <Field label="Reason (required)"><input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
      <ProblemText error={save.error} />
      <div className="admin-actions"><button type="submit" className="btn btn-primary" disabled={save.isPending || !reason.trim()}>Save correction</button><button type="button" className="btn" onClick={onClose}>Close</button></div>
    </form>
  );
}
