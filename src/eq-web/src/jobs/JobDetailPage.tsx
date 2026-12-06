import { useState, type FormEvent } from 'react';
import { ApprovalBadge } from '../approvals/ApprovalsPage';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, LoadingState } from '../app/states';
import { Field, ProblemText } from '../admin/common';
import { Dialog, Icon, Notice, fmtDate, fmtInstant } from '../ui/u1';
import { JOB_EVENT_LABEL, KIND_LABEL, PRIORITY_LABEL, WORK_KEY, WORK_LABEL, codeWords, WorkUnavailable, useWork, useWorkCommand, useWorkRights } from './common';
import { EvidencePart } from './EvidencePart';
import { historyLink } from './HistoryPart';
import { JobFormDialog, ProgressDialog, ReasonDialog, targetText } from './JobDialogs';
import { ShowSwitch } from './SpecialJobsPart';
import type { JobDetail } from './types';

type Panel = 'none' | 'return' | 'edit' | 'progress' | 'complete' | 'cancel' | 'reopen' | 'correct';

/** One special job in the U1-approved record layout: summary header with actions, progress, details, timeline, lines and evidence (S08, S09, S13). */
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
  if (job.isError) return <ErrorState error={job.error} onRetry={() => void job.refetch()} back={<Link className="btn" to="/eq/jobs/special">Back to Jobs</Link>} />;
  const j = job.data;
  const open = !j.isCancelled && j.workStatus !== 'completed';
  const retiredPart = j.target.partState === 'deactivated';
  const canCancel = open && (rights.admin || (j.createdBy.profileId === rights.profileId && j.reopenCount === 0));
  const close = () => setPanel('none');
  const known = j.progressPercent !== null || j.workStatus === 'completed';
  const pct = j.workStatus === 'completed' ? 100 : j.progressPercent ?? 0;
  const statusTag = j.isCancelled ? <span className="tag red">Cancelled</span> : <span className={`tag ${j.workStatus === 'completed' ? 'green' : j.workStatus === 'current' ? 'gold' : ''}`}>{WORK_LABEL[j.workStatus]}{j.reopenCount ? ` (reopened ${j.reopenCount}x)` : ''}</span>;
  const kv = (rows: Array<[string, React.ReactNode] | null | false>) => <dl className="kv">{rows.filter(Boolean).map((r) => { const [k, v] = r as [string, React.ReactNode]; return <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>; })}</dl>;

  return (
    <section className="page eqjobs-page pa work-page job-record" aria-labelledby="page-title">
      <nav aria-label="Breadcrumb"><ol className="breadcrumb" style={{ marginBottom: '.6rem' }}><li><Link to="/eq/jobs/special">Jobs</Link></li><li><span aria-current="page">{j.number}</span></li></ol></nav>
      <header className="panel eq-head">
        <div><p className="eyebrow">{KIND_LABEL[j.kind]} job</p><h1 id="page-title">{j.number} {statusTag}{!j.showOnDashboard ? <span className="tag dashed" title="Hidden from the crane view (flat and 3D) and the fleet cards; it stays in Jobs, history and exports">Hidden</span> : null}</h1></div>
        <div className="facts"><strong>{j.title}</strong> <ApprovalBadge target={`job:${j.id}`} link /></div>
        <div className="actions" role="group" aria-label="Job actions">
          <ShowSwitch id={`vis-${j.id}`} shown={j.showOnDashboard} canSet={rights.write && !j.isCancelled} busy={display.isPending} name={j.number} label="Show on crane view" where="the crane view (flat and 3D), its labels and the fleet cards" hiddenNote="it stays in Jobs, history and exports" onChange={(show) => display.mutate({ version: j.version, show })} />
          {rights.write && open ? <>
            <button type="button" className="btn-sm" onClick={() => setPanel('edit')}><Icon name="edit" />Edit</button>
            <button type="button" className="btn-sm primary" onClick={() => setPanel('progress')}><Icon name="plus" />Update progress</button>
            {j.workStatus === 'pending' ? <button type="button" className="btn-sm" disabled={move.isPending} onClick={() => move.mutate({ to: 'start', version: j.version })}>Start</button>
              : <button type="button" className="btn-sm" disabled={move.isPending} onClick={() => setPanel('return')}>Return to Pending...</button>}
            <button type="button" className="btn-sm" disabled={retiredPart && j.kind === 'replacement'} onClick={() => setPanel('complete')}><Icon name="check-circle" />Complete...</button>
            <button type="button" className="btn-sm danger-btn" aria-disabled={canCancel ? undefined : true} title={canCancel ? 'Cancel job' : 'Cancel unavailable: EQ Team can cancel only jobs they created, and never a reopened (previously completed) job.'} onClick={() => { if (canCancel) setPanel('cancel'); }}><Icon name="cancel" />Cancel...</button>
          </> : null}
          {rights.admin && !j.isCancelled && j.workStatus === 'completed' ? <button type="button" className="btn-sm" onClick={() => setPanel('reopen')}>Reopen (Admin)...</button> : null}
          {rights.admin && !j.isCancelled && (j.workStatus === 'completed' || j.reopenCount > 0) ? <button type="button" className="btn-sm" onClick={() => setPanel('correct')}>Correct (Admin)...</button> : null}
          {!rights.write ? <span className="tag gold">Read-only</span> : null}
        </div>
      </header>
      {rights.write && open && !canCancel ? <p className="small muted">Cancel unavailable: EQ Team can cancel only jobs they created, and never a reopened (previously completed) job.</p> : null}
      <ProblemText error={move.error ?? display.error} />
      {move.isSuccess && !move.error ? <p className="small" role="status" data-testid="job-moved">{j.workStatus === 'pending' ? 'Returned to Pending.' : 'Started: the job is now Current.'} The change is in the history below.</p> : null}
      <section className="panel panel-pad" aria-label="Job progress" style={{ marginTop: '.7rem' }}>
        <div className={`eq-job-progress${pct === 100 ? ' is-complete' : ''}`} data-progress={known ? pct : 'unknown'}>
          <div className="prog"><span className="bar" role="progressbar" aria-label={`${j.title} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={known ? pct : undefined} aria-valuetext={known ? `${pct} percent` : 'Not recorded'}><i style={{ width: `${known ? pct : 0}%` }} /></span><span className="qty">{known ? `${pct} %` : '—'}</span></div>
          {j.progressUpdatedOn ? <span className="small muted">Updated {fmtDate(j.progressUpdatedOn)}</span> : null}
          {j.progressNote ? <p className="eq-progress-note small" title={j.progressNote}>{j.progressNote}</p> : null}
        </div>
      </section>
      <div className="grid-2" style={{ alignItems: 'start', marginTop: '.7rem' }}>
        <section className="panel panel-pad stack">
          <h2>Details</h2>
          {kv([
            ['Equipment', j.equipment ? <Link to={`/eq/equipment/${j.equipment.id}`}>{j.equipment.code}</Link> : <div className="stack"><strong>All {j.equipmentTypeCode} equipment</strong><span className="small muted">Includes equipment added later. One shared progress and completion.</span>{(j.members ?? []).map((m) => <Link key={m.id} to={`/eq/equipment/${m.id}`}>{m.code}</Link>)}</div>],
            ['Target', <>{targetText(j)}{retiredPart ? <> <span className="tag dashed">Retired part · Read-only</span></> : null}{j.equipment ? <> · <Link to={historyLink(j.equipment.id, j.target.level, j.target.partPositionId ?? j.target.subInstanceId ?? j.target.mainInstanceId)}>Work history of this target</Link></> : null}</>],
            ['Kind', KIND_LABEL[j.kind]], ['Priority', j.priority ? PRIORITY_LABEL[j.priority] ?? codeWords(j.priority) : 'Not set'], ['Planned', j.plannedOn ? fmtDate(j.plannedOn) : 'Not set'], ['Responsible', j.responsiblePerson ?? 'Not set'],
            ['Created', `${fmtInstant(j.createdUtc)} by ${j.createdBy.displayName}`],
            j.completion ? [j.completion.previouslyCompleted ? 'Previously completed' : 'Completed on', `${fmtDate(j.completion.completedOn)} (business date) · recorded ${fmtInstant(j.completion.completedUtc)} by ${j.completion.completedBy?.displayName ?? '—'}`] : null,
            j.completion?.completionNote ? ['Completion note', j.completion.completionNote] : null,
            j.description ? ['Description', j.description] : null,
            j.cancellation ? ['Cancelled', `${fmtInstant(j.cancellation.utc)} by ${j.cancellation.by.displayName}: ${j.cancellation.reason}`] : null,
          ])}
          <Notice tone="info"><p>{j.equipment ? `${j.equipment.code} operational status is independent of this job; it changes only with Update status on the equipment page or in EQ Jobs › EQ status.` : 'Equipment statuses are independent of this shared job.'}</p></Notice>
        </section>
        <section className="panel panel-pad stack">
          <h2>Progress and corrections</h2>
          <ul className="tl work-timeline">{[...j.progress].reverse().map((e) => (
            <li key={e.id} className="status">
              <strong>{e.kind === 'progressUpdated' ? `Progress updated · ${e.percent} %` : JOB_EVENT_LABEL[e.kind] ?? codeWords(e.kind)}{e.fromStatus && e.toStatus && e.fromStatus !== e.toStatus ? ` · ${WORK_LABEL[e.fromStatus] ?? codeWords(e.fromStatus)} → ${WORK_LABEL[e.toStatus] ?? codeWords(e.toStatus)}` : ''}</strong>
              <span className="when">{fmtInstant(e.occurredUtc)} by {e.actor.displayName}{e.businessDate ? ` · Work date ${fmtDate(e.businessDate)}` : ''}</span>
              {e.reason ? <span>{e.reason}</span> : null}
            </li>
          ))}</ul>
          {j.corrections.length > 0 ? (
            <div className="stack"><h3>Admin corrections (prior values retained)</h3>
              {j.corrections.map((c) => <div key={c.id} className="nonwork"><strong>Correction {c.number}: {c.reason}</strong><code className="small mono-wrap">{JSON.stringify(c.items)}</code><span className="small muted">{c.actor.displayName}, {fmtInstant(c.occurredUtc)}</span></div>)}
            </div>
          ) : null}
        </section>
      </div>
      <section className="panel panel-pad stack" style={{ marginTop: '.7rem' }}>
        <h2>Replacement lines</h2>
        {j.lines.length === 0 ? <p className="muted small" style={{ margin: 0 }}>{j.kind === 'repair' ? 'Repair jobs take no replacement lines.' : j.kind === 'project' ? 'No replacement lines recorded. They are optional for projects.' : 'No replacement lines yet. Lines are entered when the job is completed.'}</p> : (
          <div className="table-wrap">
            <table data-testid="job-lines">
              <thead><tr>{['Position', 'Installed', 'Serial', 'Quantity', 'Replaced on', 'Removed', 'State', 'Register'].map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
              <tbody>{j.lines.map((l) => (
                <tr key={l.id} className={l.state === 'voided' ? 'inactive' : ''}>
                  <th scope="row">{j.equipment ? '' : `${l.position.equipment.code} · `}{l.position.displayName}<div className="muted small">{l.position.mainCode} / {l.position.subCode}</div></th>
                  <td>{l.itemDescription}{l.manufacturer ? ` · ${l.manufacturer}` : ''}</td><td>{l.serialNumber ?? 'Unknown'}</td>
                  <td>{l.quantity} {l.uom}{l.mode === 'partial' ? ' (partial)' : ''}</td><td>{fmtDate(l.replacedOn)}</td>
                  <td className="small">{l.removed.installation ? `${l.removed.installation.itemDescription}${l.removed.installation.serialNumber ? ` (serial ${l.removed.installation.serialNumber})` : ''}` : l.removed.itemKnown ? `${l.removed.description ?? ''} ${l.removed.serial ?? ''}`.trim() : 'Unknown'}</td>
                  <td>{l.state === 'voided' ? <span className="tag dashed">Voided</span> : 'Committed'}</td>
                  <td className="small">{l.sparePart ? `${l.sparePart.condition ?? 'not recorded'}${l.sparePart.nextPredictedReplacement ? `, next ${fmtDate(l.sparePart.nextPredictedReplacement)}` : ''}` : '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
      <section className="panel panel-pad stack" style={{ marginTop: '.7rem' }}>
        <EvidencePart job={j} />
      </section>
      {panel === 'edit' ? <JobFormDialog job={j} onClose={close} /> : null}
      {panel === 'progress' || panel === 'complete' ? <ProgressDialog jobId={j.id} complete={panel === 'complete'} onClose={close} /> : null}
      {panel === 'cancel' || panel === 'reopen' ? <ReasonDialog job={j} path={panel} onClose={close} /> : null}
      {panel === 'return' ? <Dialog title={`Return ${j.number} to Pending?`} onClose={close}
        foot={<><button type="button" onClick={close}>Keep as Current</button><button type="button" className="primary" disabled={move.isPending} onClick={() => { move.mutate({ to: 'return-to-pending', version: j.version }); close(); }}>Return to Pending</button></>}>
        <p>The job moves from Current back to Pending for everyone. Its progress ({known ? `${pct} %` : 'not recorded'}) and notes stay, and the change is added to the job history.</p>
      </Dialog> : null}
      {panel === 'correct' ? <CorrectDialog job={j} onClose={close} /> : null}
    </section>
  );
}

function CorrectDialog({ job, onClose }: { job: JobDetail; onClose: () => void }) {
  const completed = job.workStatus === 'completed';
  const [reason, setReason] = useState('');
  const [fields, setFields] = useState({ completionNote: job.completion?.completionNote ?? '', completedOn: job.completion?.completedOn ?? '' });
  const [voids, setVoids] = useState<string[]>([]);
  const [serials, setSerials] = useState<Record<string, string>>({});
  const save = useWorkCommand((w, body: object) => w.command('POST', `/jobs/${job.id}/corrections`, body), onClose);
  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    const jobFields = completed && (fields.completionNote !== (job.completion?.completionNote ?? '') || fields.completedOn !== (job.completion?.completedOn ?? ''))
      ? { completionNote: fields.completionNote, completedOn: fields.completedOn } : null;
    save.mutate({
      version: job.version, reason, job: jobFields,
      lineAmendments: Object.entries(serials).filter(([id]) => !voids.includes(id)).map(([lineId, serialNumber]) => ({ lineId, lineVersion: job.lines.find((l) => l.id === lineId)!.version, serialNumber })),
      voidLines: voids.map((lineId) => ({ lineId, lineVersion: job.lines.find((l) => l.id === lineId)!.version })),
    });
  };
  return (
    <Dialog title={`Admin correction - ${job.number}`} onClose={onClose} labelledBy="correct-title"
      foot={<><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary" disabled={save.isPending || !reason.trim()} onClick={() => submit()}>{save.isPending ? 'Working...' : 'Save correction'}</button></>}>
      <Notice tone="info"><p>Prior values are kept in the correction record and audit. A line can be voided only while its installation is the latest at the position; a later replacement is never erased or overwritten.</p></Notice>
      {completed ? (
        <div className="grid-2">
          <Field label="Completion date"><input type="date" value={fields.completedOn} onChange={(e) => setFields({ ...fields, completedOn: e.target.value })} /></Field>
          <Field label="Completion note"><input value={fields.completionNote} maxLength={4000} onChange={(e) => setFields({ ...fields, completionNote: e.target.value })} /></Field>
        </div>
      ) : null}
      {job.lines.filter((l) => l.state === 'committed').map((l) => (
        <div key={l.id} className="line-card">
          <strong>{l.position.displayName}</strong>
          <Field label={`Serial for ${l.position.displayName}`}><input value={serials[l.id] ?? l.serialNumber ?? ''} maxLength={100} onChange={(e) => setSerials({ ...serials, [l.id]: e.target.value })} /></Field>
          <label className="check"><input type="checkbox" checked={voids.includes(l.id)} onChange={(e) => setVoids(e.target.checked ? [...voids, l.id] : voids.filter((v) => v !== l.id))} />Void this line</label>
        </div>
      ))}
      <Field label="Reason (required)"><input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
      <ProblemText error={save.error} />
    </Dialog>
  );
}
