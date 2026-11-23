import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, LoadingState } from '../app/states';
import { Field, Pill, ProblemText, ReasonAction, colombo } from '../admin/common';
import { useWork } from '../jobs/common';
import { FAC_KEY, FacUnavailable, KIND_LABEL, MODE_LABEL, photoSrc, useFacCommand, useFacLists, useFacRights } from './common';
import { FacCard } from './FacJobsPage';
import { PhotoPicker } from './UpdateForm';
import type { FacCycleView, FacDetail, FacJob, FacPhotoView, FacTimelineEntry } from './types';

const ON_TIME: Record<string, string> = { onTime: 'On time', late: 'Late', missed: 'Missed', noDueDate: 'No due date' };

/** FAC job detail (S28; SOW V2 5.6): fields, picture, current cycle, timeline with photos, previous cycles; read-only without fac.work. */
export function FacJobDetailPage({ dashboard = false }: { dashboard?: boolean }) {
  const { jobId = '' } = useParams();
  const work = useWork();
  const rights = useFacRights();
  const detail = useQuery({ queryKey: [...FAC_KEY, 'job', jobId], queryFn: ({ signal }) => work!.get<FacDetail>(`/fac/jobs/${jobId}`, signal), enabled: !!work && /^[0-9a-f-]{36}$/i.test(jobId) });
  if (!work) return <FacUnavailable />;
  if (detail.isPending) return <LoadingState label="Loading FAC job" />;
  if (detail.isError) return <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />;
  const { job, timeline, previousCycles, moreCycles } = detail.data;
  const canEdit = rights.master || (rights.oneTime && job.kind === 'oneTime' && job.createdByProfileId === rights.profileId && !job.hasProgress);
  return (
    <section className="page work-page fac-page" aria-labelledby="page-title">
      <p className="small"><Link to={dashboard ? '/fac/dashboard' : '/fac/jobs'}>{dashboard ? 'FAC Dashboard' : 'FAC Jobs'}</Link> › {job.number}</p>
      <h1 id="page-title">{job.name}</h1>
      {detail.data.readOnly ? <p><Pill tone="muted">Read-only</Pill></p> : null}
      <div className="fac-detail-grid">
        <div>
          <FacCard job={job} />
          <dl className="work-facts">
            <dt>Number</dt><dd>{job.number}{job.sourceRow ? ` (sheet row ${job.sourceRow}${job.sourceSplitIndex !== null ? `, part ${job.sourceSplitIndex + 1}` : ''})` : ''}</dd>
            <dt>Discipline / type</dt><dd>{job.discipline.name} · {job.type.name}</dd>
            <dt>Frequency</dt><dd>{job.frequency?.label ?? 'Not set'} · {KIND_LABEL[job.kind]}</dd>
            <dt>Quantity</dt><dd>{job.quantity}</dd>
            <dt>PIC</dt><dd>{job.pic?.name ?? 'Unassigned'}</dd>
            <dt>In-house / Outsource</dt><dd>{job.mode ? MODE_LABEL[job.mode] : 'Not set'}</dd>
            <dt>Last done</dt><dd>{job.lastDoneOn ?? 'Not recorded'}</dd>
            <dt>Next due</dt><dd>{job.currentCycle.dueOn ?? job.currentCycle.noDueReason ?? '-'}</dd>
            <dt>Remarks</dt><dd>{job.remarks ?? '-'}</dd>
            <dt>Shown on dashboard</dt><dd>{job.showOnDashboard ? 'Yes' : 'No'}</dd>
          </dl>
        </div>
        <JobPicture job={job} pictures={detail.data.jobPictures} />
      </div>
      {rights.work ? <DisplaySwitch job={job} /> : null}
      {canEdit ? <EditFacJob key={`edit-${job.version}`} job={job} /> : null}
      {rights.master ? <ActiveSwitch job={job} /> : null}
      {rights.admin && job.state === 'active' && job.currentCycle.basis === 'rolling' ? <AdminDueDate key={`due-${job.version}`} job={job} /> : null}
      <section className="admin-card" aria-labelledby="timeline-title">
        <h2 id="timeline-title">Timeline</h2>
        {timeline.length === 0 ? <p className="muted">No updates yet.</p> : <ol className="fac-timeline">{timeline.map((t) => <TimelineItem key={`${t.entry}-${t.id}`} t={t} />)}</ol>}
      </section>
      <section className="admin-card" aria-labelledby="cycles-title">
        <h2 id="cycles-title">Previous cycles</h2>
        {previousCycles.length === 0 ? <p className="muted">No previous cycles.</p> : (
          <table className="admin-table compact">
            <thead><tr><th>#</th><th>Period / due</th><th>Completed</th><th>Quantity</th><th>Result</th>{rights.admin ? <th>Admin</th> : null}</tr></thead>
            <tbody>{previousCycles.map((c) => (
              <tr key={c.id}>
                <td>{c.sequence}</td>
                <td>{c.basis === 'period' ? `${c.periodStart}${c.periodEnd !== c.periodStart ? ` to ${c.periodEnd}` : ''}` : c.dueOn ?? 'No due date'}</td>
                <td>{c.completedOn ?? '-'}</td>
                <td>{c.completedQuantity}/{c.targetQuantity}</td>
                <td>{ON_TIME[c.onTime]}{c.lateDays ? ` by ${c.lateDays} d` : ''}</td>
                {rights.admin ? <td><CorrectCycle cycle={c} timeline={timeline} nextDueRequired={job.nextDueRequired} /></td> : null}
              </tr>
            ))}</tbody>
          </table>
        )}
        {moreCycles ? <p className="muted small">Older cycles are kept; the 14 most recent are shown.</p> : null}
        {rights.admin && job.currentCycle.id && job.currentCycle.version ? (
          <details className="admin-subcard"><summary>Correct the current cycle</summary>
            <CorrectCycle cycle={{
              id: job.currentCycle.id, version: job.currentCycle.version, basis: job.currentCycle.basis,
              periodStart: job.currentCycle.periodStart, periodEnd: job.currentCycle.periodEnd,
              workState: job.currentCycle.basis === 'period' && job.status === 'completed' ? 'completed' : 'open',
              sequence: job.currentCycle.sequence ?? 0,
            }} timeline={timeline} nextDueRequired={job.nextDueRequired} open />
          </details>
        ) : null}
      </section>
    </section>
  );
}

function TimelineItem({ t }: { t: FacTimelineEntry }) {
  const undo = useFacCommand<void>((w) => w.command('POST', `/fac/progress-updates/${t.id}/undo`, { reason: null }));
  const who = t.who?.displayName ?? 'Facility sheet import';
  if (t.entry === 'update') {
    return (
      <li className={t.state !== 'active' ? 'fac-undone' : ''}>
        <strong>{colombo(t.utc)}</strong> · {who} · {t.kind === 'importOpening' ? 'Opening progress' : t.kind === 'doneToday' ? 'Done today' : t.kind === 'doneThisWeek' ? 'Done this week' : 'Progress'}{' '}
        <strong>+{t.quantity}</strong> on {t.workDate} (cycle {t.cycleSequence}){t.completesCycle ? <> · <Pill tone="ok">completed the cycle</Pill></> : null}
        {t.state === 'undone' ? <> · <Pill tone="muted">Undone {colombo(t.undoneUtc)}</Pill></> : t.state !== 'active' ? <> · <Pill tone="muted">{t.state}</Pill></> : null}
        {t.note ? <div className="small">{t.note}</div> : null}
        {t.photos.length > 0 ? <div className="fac-photo-row">{t.photos.map((p) => <PhotoItem key={p.photoId} p={p} />)}</div> : null}
        {t.canUndo ? <button type="button" className="btn btn-small" disabled={undo.isPending} onClick={() => undo.mutate()}>Undo my update</button> : null}
        <ProblemText error={undo.error} />
      </li>
    );
  }
  if (t.entry === 'hold' || t.entry === 'release') {
    return <li><strong>{colombo(t.utc)}</strong> · {who} · {t.entry === 'hold' ? <>Put on hold: {t.reason}</> : 'Hold released'}{t.imported ? ' (imported)' : ''}</li>;
  }
  if (t.entry === 'correction') {
    return (
      <li><strong>{colombo(t.utc)}</strong> · {who} · Admin correction of cycle {t.cycleSequence}: {t.reason}
        <ul className="small">{t.items.map((i, n) => <li key={n}>{i.entity} {i.field}: {String(i.before ?? '-')} → {String(i.after ?? '-')}</li>)}</ul>
      </li>
    );
  }
  if (t.entry === 'master') return <li><strong>{colombo(t.utc)}</strong> · {who} · {MASTER_LABEL[t.action] ?? t.action}{t.reason ? `: ${t.reason}` : ''}</li>;
  return null;
}

const MASTER_LABEL: Record<string, string> = {
  'fac.job.create': 'Job created', 'fac.job.edit': 'Job details edited', 'fac.job.deactivate': 'Job deactivated', 'fac.job.reactivate': 'Job reactivated',
  'fac.job.display': 'Show on dashboard changed', 'fac.job.picture': 'Job picture changed', 'fac.job.dueDate': 'Admin due date set', 'fac.photo.remove': 'Photo removed',
  'fac.import.create': 'Imported from the facility sheet', 'fac.import.rerun': 'Import re-run',
};

function PhotoItem({ p }: { p: FacPhotoView }) {
  const rights = useFacRights();
  const remove = useFacCommand((w, reason: string | null) => w.command('POST', `/fac/photos/${p.photoId}/remove`, { reason }));
  const thumb = photoSrc(p.thumbUrl);
  const full = photoSrc(p.fullUrl);
  return (
    <figure className="fac-photo">
      {thumb ? <a href={full} target="_blank" rel="noreferrer"><img src={thumb} alt={`Photo by ${p.uploadedBy.displayName}`} loading="lazy" width={120} height={90} /></a> : <span className="fac-thumb fac-thumb-empty" aria-hidden="true" />}
      <figcaption className="small">
        {p.state === 'removed' ? <>Removed{p.removal ? `: ${p.removal.reason}` : ''}</> : p.state === 'replaced' ? 'Replaced' : p.uploadedBy.displayName}
        {p.canRemove ? (rights.admin
          ? <ReasonAction label="Remove" confirmLabel="Remove photo" onSubmit={(r) => remove.mutate(r)} danger />
          : <button type="button" className="btn btn-small btn-danger" onClick={() => remove.mutate(null)}>Remove</button>) : null}
        <ProblemText error={remove.error} />
      </figcaption>
    </figure>
  );
}

function JobPicture({ job, pictures }: { job: FacJob; pictures: FacPhotoView[] }) {
  const rights = useFacRights();
  const [staged, setStaged] = useState<Array<{ uploadId: string; name: string; width: number; height: number }>>([]);
  const save = useFacCommand((w, uploadId: string) => w.command('POST', `/fac/jobs/${job.id}/job-picture`, { version: job.version, photoUploadId: uploadId }), () => setStaged([]));
  const full = photoSrc(job.jobPicture?.fullUrl);
  return (
    <aside className="admin-card fac-picture" aria-label="Job picture">
      <h2>Job picture</h2>
      {full ? <a href={full} target="_blank" rel="noreferrer"><img className="fac-picture-img" src={photoSrc(job.jobPicture?.thumbUrl)} alt={`Job picture of ${job.name}`} /></a> : <p className="muted">No job picture.</p>}
      {(rights.work || rights.master) && job.state !== 'deactivated' ? (
        <>
          <PhotoPicker photos={staged} onChange={setStaged} max={1} label={job.jobPicture ? 'Replace picture' : 'Add picture'} />
          {staged[0] ? <button type="button" className="btn btn-primary btn-small" onClick={() => save.mutate(staged[0]!.uploadId)}>Save picture</button> : null}
          <ProblemText error={save.error} />
        </>
      ) : null}
      {pictures.length > 0 ? <details><summary>Picture history and removal</summary><div className="fac-photo-row">{pictures.map((p) => <PhotoItem key={p.photoId} p={p} />)}</div></details> : null}
    </aside>
  );
}

function DisplaySwitch({ job }: { job: FacJob }) {
  const save = useFacCommand((w, show: boolean) => w.command('PUT', `/fac/jobs/${job.id}/display`, { version: job.version, showOnDashboard: show, reason: null }));
  return (
    <div className="admin-actions">
      <label className="admin-check"><input type="checkbox" checked={job.showOnDashboard} disabled={save.isPending} onChange={(e) => save.mutate(e.target.checked)} /> Show on dashboard</label>
      <ProblemText error={save.error} />
    </div>
  );
}

function ActiveSwitch({ job }: { job: FacJob }) {
  const toggle = useFacCommand((w, reason: string) => w.command('POST', `/fac/jobs/${job.id}/${job.state === 'deactivated' ? 'reactivate' : 'deactivate'}`, { version: job.version, reason }));
  return (
    <div className="admin-actions">
      <ReasonAction label={job.state === 'deactivated' ? 'Reactivate job' : 'Deactivate job'} onSubmit={(r) => toggle.mutate(r)} danger={job.state !== 'deactivated'} />
      <span className="muted small">Jobs are never deleted; a deactivated job keeps its cycles, timeline and photos.</span>
      <ProblemText error={toggle.error} />
    </div>
  );
}

function EditFacJob({ job }: { job: FacJob }) {
  const rights = useFacRights();
  const lists = useFacLists();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    disciplineCode: job.discipline.code, typeCode: job.type.code, name: job.name, frequencyCode: job.frequency?.code ?? '', quantity: String(job.quantity), kind: job.kind,
    pic: job.pic?.profileId ?? (job.pic ? 'typed' : ''), picName: job.pic && !job.pic.profileId ? job.pic.name : '', mode: job.mode ?? '', lastDoneOn: job.openingLastDoneOn ?? '', remarks: job.remarks ?? '',
  });
  const save = useFacCommand((w, body: object) => w.command('PUT', `/fac/jobs/${job.id}`, body), () => setOpen(false));
  if (!open) return <div className="admin-actions"><button type="button" className="btn" onClick={() => setOpen(true)}>Edit job details</button></div>;
  const s = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({
      version: job.version, disciplineCode: form.disciplineCode, typeCode: form.typeCode, name: form.name, frequencyCode: form.frequencyCode || null, quantity: Number(form.quantity) || 1,
      kind: form.kind, picProfileId: form.pic && form.pic !== 'typed' ? form.pic : null, picName: form.pic === 'typed' ? form.picName || null : null, mode: form.mode || null,
      lastDoneOn: form.lastDoneOn || null, remarks: form.remarks || null,
    });
  };
  return (
    <form className="admin-card" onSubmit={submit} aria-label="Edit FAC job">
      <h2>Edit job details</h2>
      <div className="admin-grid">
        <Field label="Discipline"><select value={form.disciplineCode} onChange={s('disciplineCode')}>{(lists.data?.disciplines ?? []).map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}</select></Field>
        <Field label="Type"><select value={form.typeCode} onChange={s('typeCode')}>{(lists.data?.types ?? []).map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}</select></Field>
        <Field label="Job name"><input value={form.name} maxLength={200} onChange={s('name')} required /></Field>
        <Field label="Frequency" hint="Applies to cycles opened afterwards"><select value={form.frequencyCode} onChange={s('frequencyCode')}><option value="">Not set</option>{(lists.data?.frequencies ?? []).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select></Field>
        <Field label="Quantity"><input type="number" min={1} value={form.quantity} onChange={s('quantity')} /></Field>
        <Field label="Job kind" hint="Changes only before any progress"><select value={form.kind} onChange={s('kind')} disabled={!rights.master || job.hasProgress}><option value="recurring">Recurring</option><option value="oneTime">One time</option><option value="continuous">Continuous</option></select></Field>
        <Field label="PIC"><select value={form.pic} onChange={s('pic')}><option value="">None</option>{(lists.data?.picUsers ?? []).map((u) => <option key={u.profileId} value={u.profileId}>{u.displayName}</option>)}<option value="typed">Typed name…</option></select></Field>
        {form.pic === 'typed' ? <Field label="PIC name"><input value={form.picName} maxLength={200} onChange={s('picName')} /></Field> : null}
        <Field label="In-house / Outsource"><select value={form.mode} onChange={s('mode')}><option value="">Not set</option><option value="inHouse">In-house</option><option value="outsource">Outsource</option></select></Field>
        <Field label="Opening last done date" hint="Editable until the first completion in the app"><input type="date" value={form.lastDoneOn} max={rights.today} onChange={s('lastDoneOn')} disabled={!job.canEditLastDoneOn} /></Field>
        <Field label="Remarks"><textarea value={form.remarks} maxLength={4000} rows={2} onChange={s('remarks')} /></Field>
      </div>
      <div className="admin-actions"><button type="submit" className="btn btn-primary" disabled={save.isPending}>Save</button><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button></div>
      <ProblemText error={save.error} />
    </form>
  );
}

function AdminDueDate({ job }: { job: FacJob }) {
  const [dueOn, setDueOn] = useState(job.currentCycle.dueOn ?? '');
  const [reason, setReason] = useState('');
  const save = useFacCommand((w, body: object) => w.command('POST', `/admin/fac/jobs/${job.id}/due-date`, body), () => setReason(''));
  return (
    <details className="admin-subcard"><summary>Admin: set the due date of the current cycle</summary>
      <form className="admin-inline-form" onSubmit={(e) => { e.preventDefault(); save.mutate({ version: job.version, dueOn, reason }); }}>
        <Field label="Due date"><input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} required /></Field>
        <Field label="Reason"><input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} required /></Field>
        <button type="submit" className="btn btn-primary" disabled={save.isPending || !reason.trim()}>Set due date</button>
      </form>
      <ProblemText error={save.error} />
    </details>
  );
}

/** Admin correction of a cycle (s17.10): quantities, dates, reopen/complete, with a reason; the previous values are kept. */
type CorrectionCycle = Pick<FacCycleView, 'id' | 'version' | 'basis' | 'periodStart' | 'periodEnd' | 'workState' | 'sequence'>;

function CorrectCycle({ cycle, timeline, nextDueRequired, open = false }: {
  cycle: CorrectionCycle; timeline: FacTimelineEntry[]; nextDueRequired: boolean; open?: boolean;
}) {
  const [show, setShow] = useState(open);
  const updates = timeline.filter((t): t is Extract<FacTimelineEntry, { entry: 'update' }> =>
    t.entry === 'update' && t.state === 'active' && t.cycleSequence === cycle.sequence);
  const [form, setForm] = useState({
    updateId: '', quantity: '', workDate: '', voidUpdate: false, completedOn: '',
    targetQuantity: '', dueOn: '', nextDueOn: '', reopen: false, complete: false, reason: '',
  });
  const save = useFacCommand((w, body: object) => w.command('POST', `/admin/fac/cycles/${cycle.id}/corrections`, body), () => setShow(false));
  if (!show) return <button type="button" className="btn btn-small" onClick={() => setShow(true)}>Correct</button>;
  const s = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const takesNextDue = form.complete && nextDueRequired;
  const periodRange = { min: cycle.periodStart ?? undefined, max: cycle.periodEnd ?? undefined };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({
      version: cycle.version, reason: form.reason,
      cycle: {
        completedOn: !form.reopen && form.completedOn || null,
        targetQuantity: form.targetQuantity ? Number(form.targetQuantity) : null,
        dueOn: form.dueOn || null, reopen: form.reopen || null, complete: form.complete || null,
        nextDueOn: takesNextDue ? form.nextDueOn : null,
      },
      updates: form.updateId ? [{
        updateId: form.updateId, quantity: form.quantity ? Number(form.quantity) : null,
        workDate: form.workDate || null, void: form.voidUpdate || null,
      }] : [],
    });
  };
  return (
    <form className="admin-inline-form fac-correct" onSubmit={submit} aria-label="Correct cycle">
      <Field label="Update"><select value={form.updateId} onChange={s('updateId')}><option value="">No update change</option>{updates.map((u) => <option key={u.id} value={u.id}>+{u.quantity} on {u.workDate} ({u.who?.displayName ?? 'import'})</option>)}</select></Field>
      {form.updateId ? <>
        <Field label="New quantity"><input className="narrow" type="number" min={1} value={form.quantity} onChange={s('quantity')} /></Field>
        <Field label="New work date"><input type="date" value={form.workDate} onChange={s('workDate')} {...periodRange} disabled={form.voidUpdate} /></Field>
        <label className="admin-check"><input type="checkbox" checked={form.voidUpdate} onChange={(e) => setForm({ ...form, voidUpdate: e.target.checked })} /> Void update</label>
      </> : null}
      {cycle.workState === 'completed' ? (
        <Field label="Completed on"><input type="date" value={form.completedOn} onChange={s('completedOn')} {...periodRange} disabled={form.reopen} /></Field>
      ) : null}
      <Field label="Cycle quantity"><input className="narrow" type="number" min={1} value={form.targetQuantity} onChange={s('targetQuantity')} /></Field>
      {cycle.basis !== 'period' ? <Field label="Due date"><input type="date" value={form.dueOn} onChange={s('dueOn')} /></Field> : null}
      {cycle.workState === 'completed'
        ? <label className="admin-check"><input type="checkbox" checked={form.reopen} onChange={(e) => setForm({ ...form, reopen: e.target.checked })} /> Reopen</label>
        : <label className="admin-check"><input type="checkbox" checked={form.complete} onChange={(e) => setForm({ ...form, complete: e.target.checked })} /> Complete</label>}
      {takesNextDue ? (
        <Field label="Next due date" hint="Choose a date after the latest work date in this cycle.">
          <input type="date" value={form.nextDueOn} onChange={s('nextDueOn')} required />
        </Field>
      ) : null}
      <Field label="Reason (required)"><input value={form.reason} maxLength={500} onChange={s('reason')} required /></Field>
      <button type="submit" className="btn btn-primary btn-small" disabled={save.isPending || !form.reason.trim()}>Save correction</button>
      <button type="button" className="btn btn-small" onClick={() => setShow(false)}>Cancel</button>
      <ProblemText error={save.error} />
    </form>
  );
}
