import { SearchableSelect } from '../ui/SearchableSelect';
import { useState } from 'react';
import { ApprovalBadge } from '../approvals/ApprovalsPage';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ErrorState, LoadingState } from '../app/states';
import { apiUrl } from '../app/paths';
import { Field, ProblemText } from '../admin/common';
import { query, useWork } from '../jobs/common';
import { ShowSwitch } from '../jobs/SpecialJobsPart';
import { DUE_KEYS, DueFilter, dueFromParams, dueParams, dueProblem, type DueValue } from '../jobs/DueFilter';
import { Dialog, Icon } from '../ui/u1';
import { FAC_KEY, FacUnavailable, KIND_LABEL, MODE_LABEL, STATUS_LABEL, dueText, photoSrc, useFacCommand, useFacLists, useFacRights } from './common';
import { PhotoPicker, UpdateForm } from './UpdateForm';
import type { FacJob, FacList, FacStatus } from './types';

const COLUMNS: FacStatus[] = ['pending', 'inProgress', 'onHold', 'completed'];
const FILTER_KEYS = ['view', 'layout', 'status', 'discipline', 'type', 'mode', 'pic', 'frequency', 'kind', 'state', 'q', 'flag', 'display', 'sort', ...DUE_KEYS] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

/** Query values used in links contain only [A-Za-z0-9_-] (D-20); free text is limited to the search box. */
function clean(key: FilterKey, value: string | null): string {
  if (!value) return '';
  if (key === 'q') return value.slice(0, 200);
  if (key === 'dueOverdue') return value === '1' ? '1' : '';
  return /^[A-Za-z0-9_,-]{1,64}$/.test(value) ? value : '';
}

/** FAC Jobs tab (S28; SOW V2 5.6) in the U1-approved layout (U1-C41..C44; U2-C01): Filters fold, My work | Board | List with the job
 *  count and actions on one row, cards with Show, progress, status and one-row actions (Quick edit, Done today/this week, Update progress, Hold). */
export function FacJobsPage() {
  const work = useWork();
  const rights = useFacRights();
  const lists = useFacLists();
  const [params, setParams] = useSearchParams();
  const f = Object.fromEntries(FILTER_KEYS.map((k) => [k, clean(k, params.get(k))])) as Record<FilterKey, string>;
  // Repair-U2ag (D-572): Due period, optional From / To and Include overdue; only valid values count.
  const dueValue: DueValue = dueFromParams((k) => f[k as FilterKey] || null);
  const dueBad = dueProblem(dueValue);
  // Prototype views: My work, Board, List (view=board|list); older links use view=all&layout=board|list.
  const seg: 'mywork' | 'board' | 'list' = f.view === 'board' || f.view === 'list' ? f.view : f.view === 'all' ? (f.layout === 'list' ? 'list' : 'board') : 'mywork';
  const view = seg === 'mywork' ? 'mywork' : 'all';
  const set = (patch: Partial<Record<FilterKey, string>>) => {
    const next = { ...f, ...patch };
    const p = new URLSearchParams();
    for (const k of FILTER_KEYS) if (next[k]) p.set(k, next[k]);
    setParams(p, { replace: true });
  };
  const [adding, setAdding] = useState(false);
  const apiFilters = { ...dueParams(dueValue), view, status: seg === 'list' ? f.status : '', discipline: f.discipline, type: f.type, mode: f.mode, pic: f.pic, frequency: f.frequency, kind: f.kind, flag: f.flag, display: f.display, sort: f.sort, state: view === 'mywork' ? '' : f.state, q: f.q };
  const qs = query({ ...apiFilters, limit: '200' });
  const list = useInfiniteQuery({ queryKey: [...FAC_KEY, 'jobs', qs], initialPageParam: null as string | null, queryFn: ({ signal, pageParam }) => work!.get<FacList>(`/fac/jobs${query({ ...apiFilters, limit: '200', cursor: pageParam })}`, signal), getNextPageParam: (page) => page.nextCursor ?? undefined, enabled: !!work && !dueBad });
  const data = list.data ? { ...list.data.pages[0]!, items: list.data.pages.flatMap((p) => p.items) } : undefined;
  const exportHref = apiUrl(`/exports/fac-jobs.xlsx${query({ ...apiFilters, view: view === 'mywork' ? 'mywork' : '' })}`);
  const activeFilters = (['status', 'discipline', 'type', 'mode', 'pic', 'frequency', 'kind', 'state', 'q', 'flag', 'due'] as const).filter((k) => f[k]).length;
  const wide = typeof window !== 'undefined' && (window.matchMedia?.('(min-width: 768px)').matches ?? true);
  const sel = (id: string, label: string, key: FilterKey, options: Array<[string, string]>, any: string) => (
    <div className="field"><label htmlFor={id}>{label}</label><SearchableSelect id={id} value={f[key]} onChange={(e) => set({ [key]: e.target.value })}><option value="">{any}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</SearchableSelect></div>
  );

  return (
    <section className="page facjobs-page work-page fac-page" aria-labelledby="page-title">
      <h1 id="page-title" className="sr-only">FAC Jobs</h1>
      {!work ? <FacUnavailable /> : (
        <>
          <details className="filter-fold fac-filters" open={wide || activeFilters > 0}>
            <summary>Filters{activeFilters ? ` (${activeFilters} on)` : ''}</summary>
            <form className="panel filters facfilters" role="search" aria-label="FAC job filters" onSubmit={(e) => e.preventDefault()}>
              {sel('ff-d', 'Discipline', 'discipline', (lists.data?.disciplines ?? []).map((d) => [d.code, d.name]), 'All')}
              {sel('ff-t', 'Type', 'type', (lists.data?.types ?? []).map((t) => [t.code, t.name]), 'All')}
              {sel('ff-m', 'In-house / Outsource', 'mode', [['inHouse', 'In-house'], ['outsource', 'Outsource'], ['none', 'Not set']], 'All')}
              {sel('ff-p', 'PIC', 'pic', [['none', 'Unassigned'], ...(lists.data?.picUsers ?? []).map((u) => [u.profileId, u.displayName] as [string, string]), ...(lists.data?.picNames ?? []).map((n) => [n.token, n.name] as [string, string])], 'Everyone')}
              {sel('ff-f', 'Frequency', 'frequency', [['none', 'Not set'], ...(lists.data?.frequencies ?? []).map((x) => [x.code, x.label] as [string, string])], 'Any')}
              {sel('ff-k', 'Kind', 'kind', [['recurring', 'Recurring'], ['oneTime', 'One-time'], ['continuous', 'Continuous']], 'Any')}
              {seg === 'list' ? sel('ff-s', 'Status', 'status', COLUMNS.map((s) => [s, STATUS_LABEL[s]] as [string, string]), 'Any') : null}
              <DueFilter id="ff" value={dueValue} onChange={(patch) => set(patch)} />
              {sel('ff-g', 'Flag', 'flag', [['overdue', 'Overdue'], ['dueSoon', 'Due soon']], 'Any')}
              {view === 'all' ? sel('ff-st', 'State', 'state', [['closed', 'Closed'], ['deactivated', 'Deactivated'], ['all', 'All']], 'Active') : null}
              <div className="field grow"><label htmlFor="fq">Search</label><input id="fq" type="search" value={f.q} maxLength={200} placeholder="Job, number or PIC" autoComplete="off" onChange={(e) => set({ q: e.target.value })} /></div>
              <button type="button" className="btn-sm" onClick={() => setParams(new URLSearchParams(seg === 'mywork' ? {} : { view: seg }), { replace: true })}>Clear filters</button>
            </form>
          </details>
          <div className="jobs-view-toolbar fac-viewbar">
            <div className="seg view-seg" role="group" aria-label="View">
              {([['mywork', 'Needs attention'], ['board', 'Board'], ['list', 'List']] as const).map(([v, l]) => (
                <button key={v} type="button" aria-pressed={seg === v} title={v === 'mywork' ? 'Overdue, due soon and in-progress jobs; your jobs come first. Jobs on hold are on the board.' : undefined}
                  onClick={() => set({ view: v === 'mywork' ? '' : v, layout: '', status: v === 'list' ? f.status : '' })}>{l}</button>
              ))}
            </div>
            {data ? <p className="small muted" style={{ margin: 0 }} aria-live="polite" title="Export uses the same filters.">{data.total ?? data.items.length} job(s) match.</p> : null}
            <div className="jobs-toolbar-actions">
              {rights.export ? (dueBad ? <button type="button" className="btn btn-sm" disabled title={dueBad}><Icon name="download" />Export to Excel</button> : <a className="btn btn-sm" href={exportHref} download><Icon name="download" />Export to Excel</a>) : null}
              {rights.oneTime ? <button type="button" className="btn-sm" onClick={() => setAdding(true)}><Icon name="plus" />{rights.master ? 'Add job' : 'Add one-time job'}</button> : null}
              {!rights.work ? <span className="tag gold">Read-only</span> : null}
            </div>
          </div>
          {adding ? <AddFacJob onClose={() => setAdding(false)} /> : null}
          {dueBad ? <div className="panel empty"><p>{dueBad} Change the Due dates to list jobs.</p></div> : list.isPending ? <LoadingState label="Loading FAC jobs" /> : list.isError ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : (
            !data || data.items.length === 0 ? (
              seg === 'mywork' ? <div className="nonwork"><strong>Nothing needs attention</strong>No overdue, due-soon or in-progress job matches these filters.</div> : <div className="panel empty"><p>No FAC jobs match these filters.</p></div>
            ) : seg === 'mywork' ? (
              <section aria-labelledby="mw-h"><h2 id="mw-h" className="sr-only">Needs attention: {data.items.length}</h2><div className="fcards" data-testid="fac-mywork">{data.items.map((j) => <FacCard key={j.id} job={j} />)}</div></section>
            ) : seg === 'board' ? (
              <div className="fboard fac-board" data-testid="fac-board">
                {COLUMNS.map((s) => {
                  const items = data.items.filter((j) => j.status === s);
                  return (
                    <section key={s} className="panel col fcol work-column" aria-labelledby={`fc-${s}`} aria-label={`${STATUS_LABEL[s]} jobs`}>
                      <header><h2 id={`fc-${s}`}>{STATUS_LABEL[s]}{s === 'completed' ? ' (this cycle)' : ''}</h2><span className="tag">{items.length}</span></header>
                      <div className="col-body">{items.length === 0 ? <p className="muted small" style={{ margin: 0 }}>No {STATUS_LABEL[s].toLowerCase()} jobs match.</p> : items.map((j) => <FacCard key={j.id} job={j} />)}</div>
                    </section>
                  );
                })}
              </div>
            ) : (
              <div className="panel table-wrap" data-testid="fac-list">
                <table className="fac-list">
                  <caption className="sr-only">FAC jobs</caption>
                  <thead><tr>{['Job', 'Discipline', 'Type', 'Frequency', 'Progress', 'Due', 'Status', 'PIC', 'Show', 'Actions'].map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
                  <tbody>{data.items.map((j) => <FacRow key={j.id} job={j} />)}</tbody>
                </table>
              </div>
            )
          )}
          {list.hasNextPage ? <button type="button" className="btn-sm" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>{list.isFetchingNextPage ? 'Loading…' : 'Load more jobs'}</button> : null}
        </>
      )}
    </section>
  );
}

const G_CLASS = (job: FacJob) => (job.flags.includes('overdue') ? 'g-overdue' : job.status === 'onHold' ? 'g-hold' : job.status === 'inProgress' ? 'g-prog' : job.flags.includes('dueSoon') ? 'g-soon' : job.status === 'completed' ? 'g-done' : 'g-pend');
const FAC_STATUS_ICON: Record<string, string> = { overdue: 'octagon-x', completed: 'check-circle', inProgress: 'clock', onHold: 'hold', pending: 'dashed' }; // U1 prototype icons
export function FacPill({ job }: { job: Pick<FacJob, 'status' | 'flags'> }) {
  const overdue = job.flags.includes('overdue');
  const k = overdue ? 'overdue' : job.status;
  return <span className={`pill st-${k}`}><Icon name={FAC_STATUS_ICON[k] ?? 'dashed'} />{overdue ? 'Overdue' : STATUS_LABEL[job.status]}</span>;
}
export function FacBar({ job }: { job: Pick<FacJob, 'currentCycle'> }) {
  const c = job.currentCycle;
  return <span className={`prog${c.targetQuantity > 0 && c.completedQuantity >= c.targetQuantity ? ' is-complete' : ''}`} role="progressbar" aria-label="Cycle progress" aria-valuemin={0} aria-valuemax={c.targetQuantity} aria-valuenow={c.completedQuantity}><span className="bar" aria-hidden="true"><i style={{ width: `${Math.min(100, c.percent)}%` }} /></span><span className="qty">{c.completedQuantity}/{c.targetQuantity} · {c.percent} %</span></span>;
}
export const dueKind = (job: FacJob) => (job.flags.includes('overdue') ? 'overdue' : job.flags.includes('dueSoon') ? 'soon' : job.currentCycle.dueOn ? 'ok' : 'none');

/** Card / row actions (one row, U1-C43): Quick edit for editors; Done today / this week, Update progress and Hold (or Release) for FAC writers. */
export function useFacActions(job: FacJob) {
  const rights = useFacRights();
  const c = job.currentCycle;
  const [open, setOpen] = useState<'update' | 'hold' | 'edit' | null>(null);
  const done = useFacCommand<void>((w) => w.command('POST', `/fac/jobs/${job.id}/${job.doneAction === 'doneToday' ? 'done-today' : 'done-this-week'}`, { periodStart: c.periodStart, cycleVersion: c.version, note: null, photoUploadIds: [] }));
  const release = useFacCommand<void>((w) => w.command('POST', `/fac/jobs/${job.id}/release`, { version: job.version }));
  const active = job.state === 'active';
  const canEdit = active && (rights.master || (rights.oneTime && job.kind === 'oneTime' && job.createdByProfileId === rights.profileId && !job.hasProgress));
  const buttons = <>
    {canEdit ? <button type="button" className="btn-act" title="Edit job details without leaving this view" onClick={() => setOpen('edit')}><Icon name="edit" />Quick edit</button> : null}
    {rights.work && active ? (!job.holdReason ? <>
      {job.doneAction && job.status !== 'completed' ? <button type="button" className="btn-act primary" disabled={done.isPending} onClick={() => done.mutate()}><Icon name="check-circle" />{job.doneAction === 'doneToday' ? 'Done today' : 'Done this week'}</button> : null}
      {!(job.doneAction && job.status === 'completed') ? <button type="button" className={`btn-act${job.doneAction ? '' : ' primary'}`} title="Update progress, work date, notes and photos without leaving this view" onClick={() => setOpen('update')}><Icon name="plus" />Update progress</button> : null}
      <button type="button" className="btn-act" onClick={() => setOpen('hold')}><Icon name="hold" />Hold</button>
    </> : <button type="button" className="btn-act" disabled={release.isPending} onClick={() => release.mutate()}><Icon name="play" />Release hold</button>) : null}
  </>;
  const dialogs = <>
    {open === 'update' ? <Dialog title={`Update progress - ${job.name}`} onClose={() => setOpen(null)} labelledBy={`upd-${job.id}`}><UpdateForm job={job} onDone={() => setOpen(null)} onCancel={() => setOpen(null)} /></Dialog> : null}
    {open === 'hold' ? <HoldDialog job={job} onClose={() => setOpen(null)} /> : null}
    {open === 'edit' ? <EditFacJobDialog job={job} onClose={() => setOpen(null)} /> : null}
  </>;
  return { buttons, dialogs, error: done.error ?? release.error };
}

function HoldDialog({ job, onClose }: { job: FacJob; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const hold = useFacCommand((w, r: string) => w.command('POST', `/fac/jobs/${job.id}/hold`, { version: job.version, reason: r }), onClose);
  return (
    <Dialog title={`Put on hold - ${job.name}`} onClose={onClose} labelledBy={`hold-${job.id}`}
      foot={<><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary" disabled={hold.isPending || !reason.trim()} onClick={() => hold.mutate(reason.trim())}>{hold.isPending ? 'Working...' : 'Put on hold'}</button></>}>
      <p style={{ margin: 0 }}>The job stays on the board as On hold with this reason until it is released.</p>
      <Field label="Reason *"><textarea rows={2} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
      <ProblemText error={hold.error} />
    </Dialog>
  );
}

export function FacShow({ job }: { job: FacJob }) {
  const rights = useFacRights();
  const save = useFacCommand((w, show: boolean) => w.command('PUT', `/fac/jobs/${job.id}/display`, { version: job.version, showOnDashboard: show, reason: null }));
  return <ShowSwitch id={`vis-${job.id}`} shown={job.showOnDashboard} canSet={rights.work} busy={save.isPending} name={job.name} where="the FAC Dashboard (KPIs, lanes, ticker, photos, due load and TV mode)" hiddenNote="it stays in FAC Jobs, its timeline and the export" onChange={(show) => save.mutate(show)} />;
}

/** One job card (prototype .fcard). */
export function FacCard({ job }: { job: FacJob }) {
  const rights = useFacRights();
  const act = useFacActions(job);
  const own = !!job.pic?.profileId && job.pic.profileId === rights.profileId;
  return (
    <article className={`fcard fac-card ${G_CLASS(job)}`} aria-label={job.name} data-job={job.id} data-testid="fac-card">
      <div className="fc-top">
        <span className="thumb">{job.jobPicture ? <img src={photoSrc(job.jobPicture.thumbUrl)} alt="" loading="lazy" /> : <Icon name={job.type.code === 'inspection' ? 'inspect' : 'service'} />}</span>
        <div className="fc-main">
          <Link className="fc-name" to={`/fac/jobs/${job.id}`}>{job.name}</Link> <ApprovalBadge target={`fac-job:${job.id}`} />
          <div className="meta"><span className="mono">{job.number}</span> · <span className={`disc d-${job.discipline.code}`}>{job.discipline.name}</span> · {job.type.name} · {job.frequency?.label ?? 'Frequency not set'}{job.kind !== 'recurring' ? ` · ${KIND_LABEL[job.kind]}` : ''}</div>
          <div className="meta">PIC {job.pic?.name ?? 'Unassigned'}{job.mode ? ` · ${MODE_LABEL[job.mode]}` : ''}{own ? ' · ' : ''}{own ? <span className="tag gold">Yours</span> : null}{!job.showOnDashboard ? <span className="tag dashed" style={{ marginLeft: '.25rem' }} title="Not shown on the FAC Dashboard (U1-C26)">Hidden from dashboard</span> : null}</div>
        </div>
        <FacShow job={job} />
      </div>
      <div className="fc-prog"><FacBar job={job} /><div className="fc-flags"><FacPill job={job} />{job.flags.includes('dueSoon') && !job.flags.includes('overdue') ? <span className="pill st-dueSoon"><Icon name="flag" />Due soon</span> : null}{job.state === 'active' ? <span className={`due due-${dueKind(job)}`}>{dueText(job)}</span> : <span className="tag">{job.state === 'closed' ? 'Closed' : 'Deactivated'}</span>}</div></div>
      {job.holdReason ? <div className="hold-reason">On hold: {job.holdReason}</div> : null}
      <div className="fc-acts">{act.buttons}</div>
      <ProblemText error={act.error} />
      {act.dialogs}
    </article>
  );
}

function FacRow({ job }: { job: FacJob }) {
  const act = useFacActions(job);
  return (
    <tr className={job.state !== 'active' ? 'inactive' : ''}>
      <th scope="row"><Link to={`/fac/jobs/${job.id}`}>{job.name}</Link> <ApprovalBadge target={`fac-job:${job.id}`} /><div className="small muted mono">{job.number}{job.state !== 'active' ? ` · ${job.state}` : ''}</div></th>
      <td>{job.discipline.name}</td><td>{job.type.name}</td><td>{job.frequency?.label ?? 'Not set'}</td>
      <td><FacBar job={job} /></td><td><span className={`due due-${dueKind(job)}`}>{job.state === 'active' ? dueText(job) : '—'}</span></td><td><FacPill job={job} /></td>
      <td>{job.pic?.name ?? 'Unassigned'}</td><td><FacShow job={job} /></td>
      <td><div className="row">{act.buttons}</div><ProblemText error={act.error} />{act.dialogs}</td>
    </tr>
  );
}

/** Add a job with the short form (SOW V2 5.1). FAC Team adds one-time jobs; master-list managers add every kind (ACC04). */
export function AddFacJob({ onClose }: { onClose: () => void }) {
  const rights = useFacRights();
  const lists = useFacLists();
  const navigate = useNavigate();
  const [form, setForm] = useState({ disciplineCode: '', typeCode: '', name: '', frequencyCode: '', quantity: '1', kind: rights.master ? 'recurring' : 'oneTime', pic: '', picName: '', mode: '', lastDoneOn: '', remarks: '' });
  const [picture, setPicture] = useState<Array<{ uploadId: string; name: string; width: number; height: number }>>([]);
  const [uploading, setUploading] = useState(false);
  const create = useFacCommand((w, body: object) => w.command<FacJob>('POST', '/fac/jobs', body), (job) => { onClose(); navigate(`/fac/jobs/${job.id}`); });
  const submit = () => {
    create.mutate({
      disciplineCode: form.disciplineCode, typeCode: form.typeCode, name: form.name, frequencyCode: form.frequencyCode, quantity: Number(form.quantity) || 1, kind: form.kind,
      picProfileId: form.pic && form.pic !== 'typed' ? form.pic : null, picName: form.pic === 'typed' ? form.picName || null : null, mode: form.mode || null,
      lastDoneOn: form.lastDoneOn || null, remarks: form.remarks || null, jobPictureUploadId: picture[0]?.uploadId ?? null,
    });
  };
  const s = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  return (
    <Dialog title={rights.master ? 'Add FAC job' : 'Add one-time job'} onClose={onClose} labelledBy="add-fac-title"
      foot={<><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary" disabled={create.isPending || uploading || !form.disciplineCode || !form.typeCode || !form.name.trim() || !form.frequencyCode} onClick={submit}>{create.isPending ? 'Working...' : 'Save job'}</button></>}>
      <div className="grid-2">
        <Field label="Discipline *"><SearchableSelect value={form.disciplineCode} onChange={s('disciplineCode')} required><option value="">Choose</option>{(lists.data?.disciplines ?? []).map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}</SearchableSelect></Field>
        <Field label="Type *"><SearchableSelect value={form.typeCode} onChange={s('typeCode')} required><option value="">Choose</option>{(lists.data?.types ?? []).map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}</SearchableSelect></Field>
        <Field label="Job name *"><input value={form.name} maxLength={200} onChange={s('name')} required /></Field>
        <Field label="Frequency *"><SearchableSelect value={form.frequencyCode} onChange={s('frequencyCode')} required><option value="">Choose</option>{(lists.data?.frequencies ?? []).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</SearchableSelect></Field>
        <Field label="Quantity" hint="Units covered in one cycle"><input type="number" inputMode="numeric" min={1} value={form.quantity} onChange={s('quantity')} required /></Field>
        <Field label="Job kind">
          <select value={form.kind} onChange={s('kind')} disabled={!rights.master}>
            {rights.master ? <option value="recurring">Recurring</option> : null}<option value="oneTime">One time</option>{rights.master ? <option value="continuous">Continuous</option> : null}
          </select>
        </Field>
        <Field label="PIC (optional)">
          <SearchableSelect value={form.pic} onChange={s('pic')}><option value="">None</option>{(lists.data?.picUsers ?? []).map((u) => <option key={u.profileId} value={u.profileId}>{u.displayName}</option>)}<option value="typed">Type a name…</option></SearchableSelect>
        </Field>
        {form.pic === 'typed' ? <Field label="PIC name"><input value={form.picName} maxLength={200} onChange={s('picName')} /></Field> : null}
        <Field label="In-house / Outsource (optional)"><select value={form.mode} onChange={s('mode')}><option value="">Not set</option><option value="inHouse">In-house</option><option value="outsource">Outsource</option></select></Field>
        <Field label="Last done date (optional)" hint="Starting point for the next due date"><input type="date" value={form.lastDoneOn} max={rights.today} onChange={s('lastDoneOn')} /></Field>
      </div>
      <Field label="Remarks (optional)"><textarea value={form.remarks} maxLength={4000} rows={2} onChange={s('remarks')} /></Field>
      <PhotoPicker photos={picture} onChange={setPicture} max={1} label="Job picture (optional)" onBusyChange={setUploading} />
      <ProblemText error={create.error} />
    </Dialog>
  );
}

/** Edit job details in the approved dialog (Quick edit on cards, Edit job on the detail page). Same server rules as before. */
export function EditFacJobDialog({ job, onClose }: { job: FacJob; onClose: () => void }) {
  const rights = useFacRights();
  const lists = useFacLists();
  const [form, setForm] = useState({
    disciplineCode: job.discipline.code, typeCode: job.type.code, name: job.name, frequencyCode: job.frequency?.code ?? '', quantity: String(job.quantity), kind: job.kind,
    pic: job.pic?.profileId ?? (job.pic ? 'typed' : ''), picName: job.pic && !job.pic.profileId ? job.pic.name : '', mode: job.mode ?? '', lastDoneOn: job.openingLastDoneOn ?? '', remarks: job.remarks ?? '',
  });
  const save = useFacCommand((w, body: object) => w.command('PUT', `/fac/jobs/${job.id}`, body), onClose);
  const s = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const submit = () => save.mutate({
    version: job.version, disciplineCode: form.disciplineCode, typeCode: form.typeCode, name: form.name, frequencyCode: form.frequencyCode || null, quantity: Number(form.quantity) || 1,
    kind: form.kind, picProfileId: form.pic && form.pic !== 'typed' ? form.pic : null, picName: form.pic === 'typed' ? form.picName || null : null, mode: form.mode || null,
    lastDoneOn: form.lastDoneOn || null, remarks: form.remarks || null,
  });
  return (
    <Dialog title={`Edit job - ${job.name}`} onClose={onClose} labelledBy={`edit-fac-${job.id}`}
      foot={<><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary" disabled={save.isPending || !form.name.trim()} onClick={submit}>{save.isPending ? 'Working...' : 'Save changes'}</button></>}>
      <div className="grid-2">
        <Field label="Discipline"><SearchableSelect value={form.disciplineCode} onChange={s('disciplineCode')}>{(lists.data?.disciplines ?? []).map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}</SearchableSelect></Field>
        <Field label="Type"><SearchableSelect value={form.typeCode} onChange={s('typeCode')}>{(lists.data?.types ?? []).map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}</SearchableSelect></Field>
        <Field label="Job name"><input value={form.name} maxLength={200} onChange={s('name')} required /></Field>
        <Field label="Frequency" hint="Applies to cycles opened afterwards"><SearchableSelect value={form.frequencyCode} onChange={s('frequencyCode')}><option value="">Not set</option>{(lists.data?.frequencies ?? []).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</SearchableSelect></Field>
        <Field label="Quantity"><input type="number" min={1} value={form.quantity} onChange={s('quantity')} /></Field>
        <Field label="Job kind" hint={job.kind === 'recurring' ? 'Changes only before any progress. Changing to one time requires approval.' : 'Changes only before any progress'}><select value={form.kind} onChange={s('kind')} disabled={!rights.master || job.hasProgress}><option value="recurring">Recurring</option><option value="oneTime">One time</option><option value="continuous">Continuous</option></select></Field>
        <Field label="PIC"><SearchableSelect value={form.pic} onChange={s('pic')}><option value="">None</option>{(lists.data?.picUsers ?? []).map((u) => <option key={u.profileId} value={u.profileId}>{u.displayName}</option>)}<option value="typed">Typed name…</option></SearchableSelect></Field>
        {form.pic === 'typed' ? <Field label="PIC name"><input value={form.picName} maxLength={200} onChange={s('picName')} /></Field> : null}
        <Field label="In-house / Outsource"><select value={form.mode} onChange={s('mode')}><option value="">Not set</option><option value="inHouse">In-house</option><option value="outsource">Outsource</option></select></Field>
        <Field label="Opening last done date" hint="Editable until the first completion in the app. Moving the due date later requires approval."><input type="date" value={form.lastDoneOn} max={rights.today} onChange={s('lastDoneOn')} disabled={!job.canEditLastDoneOn} /></Field>
      </div>
      <Field label="Remarks"><textarea value={form.remarks} maxLength={4000} rows={2} onChange={s('remarks')} /></Field>
      <ProblemText error={save.error} />
    </Dialog>
  );
}
