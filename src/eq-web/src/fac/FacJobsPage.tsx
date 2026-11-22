import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useInfiniteQuery } from '@tanstack/react-query';
import { ErrorState, LoadingState } from '../app/states';
import { apiUrl } from '../app/paths';
import { Field, Pill, ProblemText, ReasonAction } from '../admin/common';
import { query, useWork } from '../jobs/common';
import { FAC_KEY, FacUnavailable, KIND_LABEL, MODE_LABEL, Progress, STATUS_LABEL, StatusTag, dueText, useFacCommand, useFacLists, useFacRights } from './common';
import { PhotoPicker, Thumb, UpdateForm } from './UpdateForm';
import type { FacJob, FacList, FacStatus } from './types';

const COLUMNS: FacStatus[] = ['pending', 'inProgress', 'onHold', 'completed'];
const FILTER_KEYS = ['view', 'layout', 'status', 'discipline', 'type', 'mode', 'pic', 'frequency', 'kind', 'state', 'q', 'flag', 'display', 'sort'] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

/** Query values used in links contain only [A-Za-z0-9_-] (D-20); free text is limited to the search box. */
function clean(key: FilterKey, value: string | null): string {
  if (!value) return '';
  if (key === 'q') return value.slice(0, 200);
  return /^[A-Za-z0-9_,-]{1,64}$/.test(value) ? value : '';
}

/** FAC Jobs tab (S28; SOW V2 5.6): My work first, board or list by status, filters and search kept in the URL. */
export function FacJobsPage() {
  const work = useWork();
  const rights = useFacRights();
  const lists = useFacLists();
  const [params, setParams] = useSearchParams();
  const f = Object.fromEntries(FILTER_KEYS.map((k) => [k, clean(k, params.get(k))])) as Record<FilterKey, string>;
  const view = f.view === 'all' ? 'all' : 'mywork';
  const layout = f.layout === 'list' ? 'list' : 'board';
  const set = (patch: Partial<Record<FilterKey, string>>) => {
    const next = { ...f, ...patch };
    const p = new URLSearchParams();
    for (const k of FILTER_KEYS) if (next[k]) p.set(k, next[k]);
    setParams(p, { replace: true });
  };
  const [adding, setAdding] = useState(false);
  const apiFilters = { view, status: layout === 'list' ? f.status : '', discipline: f.discipline, type: f.type, mode: f.mode, pic: f.pic, frequency: f.frequency, kind: f.kind, flag: f.flag, display: f.display, sort: f.sort, state: view === 'mywork' ? '' : f.state, q: f.q };
  const qs = query({ ...apiFilters, limit: '200' });
  const list = useInfiniteQuery({ queryKey: [...FAC_KEY, 'jobs', qs], initialPageParam: null as string | null, queryFn: ({ signal, pageParam }) => work!.get<FacList>(`/fac/jobs${query({ ...apiFilters, limit: '200', cursor: pageParam })}`, signal), getNextPageParam: (page) => page.nextCursor ?? undefined, enabled: !!work });
  const data = list.data ? { ...list.data.pages[0]!, items: list.data.pages.flatMap((p) => p.items) } : undefined;
  const exportHref = apiUrl(`/exports/fac-jobs.xlsx${query({ ...apiFilters, view: view === 'mywork' ? 'mywork' : '' })}`);

  return (
    <section className="page work-page fac-page" aria-labelledby="page-title">
      <h1 id="page-title">FAC Jobs</h1>
      {!work ? <FacUnavailable /> : (
        <>
          <div className="fac-viewbar" role="group" aria-label="View">
            <button type="button" className={`btn${view === 'mywork' ? ' btn-primary' : ''}`} aria-pressed={view === 'mywork'} onClick={() => set({ view: '' })}>My work</button>
            <button type="button" className={`btn${view === 'all' ? ' btn-primary' : ''}`} aria-pressed={view === 'all'} onClick={() => set({ view: 'all' })}>All jobs</button>
            <span className="fac-spacer" />
            <button type="button" className={`btn btn-small${layout === 'board' ? ' btn-primary' : ''}`} aria-pressed={layout === 'board'} onClick={() => set({ layout: '' })}>Board</button>
            <button type="button" className={`btn btn-small${layout === 'list' ? ' btn-primary' : ''}`} aria-pressed={layout === 'list'} onClick={() => set({ layout: 'list' })}>List</button>
          </div>
          {data ? (
            <div className="work-tiles" role="group" aria-label="FAC job counts">
              {COLUMNS.map((s) => (
                <button key={s} type="button" className={`work-tile${f.status === s ? ' active' : ''}`} aria-pressed={f.status === s} onClick={() => set({ status: f.status === s ? '' : s, layout: 'list' })}>
                  <span className="work-tile-n">{data.totals[s] ?? 0}</span><span>{STATUS_LABEL[s]}</span>
                </button>
              ))}
              <button type="button" className="work-tile" onClick={() => set({ flag: f.flag === 'overdue' ? '' : 'overdue', layout: 'list' })}><span className="work-tile-n fac-overdue-n">{data.totals.overdue ?? 0}</span><span>Overdue</span></button>
              <button type="button" className="work-tile" onClick={() => set({ flag: f.flag === 'dueSoon' ? '' : 'dueSoon', layout: 'list' })}><span className="work-tile-n">{data.totals.dueSoon ?? 0}</span><span>Due in {data.dueSoonDays} d</span></button>
            </div>
          ) : null}
          <details className="fac-filters" open={Boolean(f.discipline || f.type || f.mode || f.pic || f.frequency || f.kind || f.state || f.q)}>
            <summary>Filters and search</summary>
            <div className="admin-toolbar" role="search">
              <Field label="Search"><input value={f.q} maxLength={200} onChange={(e) => set({ q: e.target.value })} placeholder="Job, number, PIC" /></Field>
              <Field label="Discipline"><select value={f.discipline} onChange={(e) => set({ discipline: e.target.value })}><option value="">All</option>{(lists.data?.disciplines ?? []).map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}</select></Field>
              <Field label="Type"><select value={f.type} onChange={(e) => set({ type: e.target.value })}><option value="">All</option>{(lists.data?.types ?? []).map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}</select></Field>
              <Field label="In-house / Outsource"><select value={f.mode} onChange={(e) => set({ mode: e.target.value })}><option value="">All</option><option value="inHouse">In-house</option><option value="outsource">Outsource</option><option value="none">Not set</option></select></Field>
              <Field label="PIC">
                <select value={f.pic} onChange={(e) => set({ pic: e.target.value })}>
                  <option value="">All</option><option value="none">Unassigned</option>
                  {(lists.data?.picUsers ?? []).map((u) => <option key={u.profileId} value={u.profileId}>{u.displayName}</option>)}
                  {(lists.data?.picNames ?? []).map((n) => <option key={n.token} value={n.token}>{n.name}</option>)}
                </select>
              </Field>
              <Field label="Frequency"><select value={f.frequency} onChange={(e) => set({ frequency: e.target.value })}><option value="">All</option><option value="none">Not set</option>{(lists.data?.frequencies ?? []).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select></Field>
              <Field label="Kind"><select value={f.kind} onChange={(e) => set({ kind: e.target.value })}><option value="">All</option><option value="recurring">Recurring</option><option value="oneTime">One time</option><option value="continuous">Continuous</option></select></Field>
              {view === 'all' ? <Field label="State"><select value={f.state} onChange={(e) => set({ state: e.target.value })}><option value="">Active</option><option value="closed">Closed</option><option value="deactivated">Deactivated</option><option value="all">All</option></select></Field> : null}
              <button type="button" className="btn btn-small" onClick={() => setParams(new URLSearchParams({ ...(view === 'all' ? { view: 'all' } : {}) }), { replace: true })}>Clear filters</button>
            </div>
          </details>
          <div className="admin-actions">
            {rights.oneTime ? <button type="button" className="btn btn-primary" onClick={() => setAdding(!adding)}>{adding ? 'Close' : rights.master ? 'Add job' : 'Add one-time job'}</button> : null}
            {rights.export ? <a className="btn" href={exportHref} download>Export to Excel</a> : null}
            {!rights.work ? <Pill tone="muted">Read-only</Pill> : null}
          </div>
          {adding ? <AddFacJob onClose={() => setAdding(false)} /> : null}
          {list.isPending ? <LoadingState label="Loading FAC jobs" /> : list.isError ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : (
            !data || data.items.length === 0 ? (
              <p className="placeholder">{view === 'mywork' ? 'Nothing overdue, due soon or in progress for these filters.' : 'No FAC jobs match these filters.'}</p>
            ) : layout === 'board' ? (
              <div className="work-board fac-board" data-testid="fac-board">
                {COLUMNS.map((s) => {
                  const items = data.items.filter((j) => j.status === s);
                  return (
                    <section key={s} className="work-column" aria-label={`${STATUS_LABEL[s]} jobs`}>
                      <h2>{STATUS_LABEL[s]}{s === 'completed' ? ' (this cycle)' : ''} <span className="muted">({items.length})</span></h2>
                      {items.length === 0 ? <p className="muted small">None in this view.</p> : items.map((j) => <FacCard key={j.id} job={j} />)}
                    </section>
                  );
                })}
              </div>
            ) : (
              <div className="fac-list" data-testid="fac-list">{data.items.map((j) => <FacCard key={j.id} job={j} />)}</div>
            )
          )}
          {list.hasNextPage ? <button type="button" className="btn" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>{list.isFetchingNextPage ? 'Loading…' : 'Load more jobs'}</button> : null}
        </>
      )}
    </section>
  );
}

/** One job card with the one-tap actions (Update progress, Done today / this week, Hold / Release). */
export function FacCard({ job }: { job: FacJob }) {
  const rights = useFacRights();
  const [updating, setUpdating] = useState(false);
  const c = job.currentCycle;
  const done = useFacCommand<void>((w) => w.command('POST', `/fac/jobs/${job.id}/${job.doneAction === 'doneToday' ? 'done-today' : 'done-this-week'}`, { periodStart: c.periodStart, cycleVersion: c.version, note: null, photoUploadIds: [] }));
  const hold = useFacCommand((w, reason: string) => w.command('POST', `/fac/jobs/${job.id}/hold`, { version: job.version, reason }));
  const release = useFacCommand<void>((w) => w.command('POST', `/fac/jobs/${job.id}/release`, { version: job.version }));
  const active = job.state === 'active';
  return (
    <article className={`work-card fac-card fac-${job.status}`} data-testid="fac-card">
      <div className="fac-card-main">
        <Thumb url={job.jobPicture?.thumbUrl} alt={`Job picture of ${job.name}`} />
        <div>
          <div className="work-card-head">
            <span aria-hidden="true">{job.type.icon === 'inspection' ? '🔍' : job.type.icon === 'service' ? '🔧' : '•'}</span>
            <Link to={`/fac/jobs/${job.id}`}>{job.name}</Link>
          </div>
          <div className="muted small">{job.number} · {job.discipline.name} · {job.type.name} · {job.frequency?.label ?? 'Frequency not set'}{job.kind !== 'recurring' ? ` · ${KIND_LABEL[job.kind]}` : ''}</div>
          <div className="small">{job.pic ? `PIC ${job.pic.name}` : 'No PIC'}{job.mode ? ` · ${MODE_LABEL[job.mode]}` : ''} · {active ? dueText(job) : ''}{c.dueOn && !job.flags.includes('overdue') ? ` (${c.dueOn})` : ''}</div>
        </div>
      </div>
      <StatusTag job={job} />
      {job.holdReason ? <div className="small fac-hold">On hold: {job.holdReason}</div> : null}
      <Progress job={job} />
      {rights.work && active ? (
        <div className="fac-actions">
          {!job.holdReason ? <button type="button" className="btn btn-small btn-primary" onClick={() => setUpdating(!updating)} aria-expanded={updating}>Update progress</button> : null}
          {job.doneAction && job.status !== 'completed' && !job.holdReason ? (
            <button type="button" className="btn btn-small" disabled={done.isPending} onClick={() => done.mutate()}>{job.doneAction === 'doneToday' ? 'Done today' : 'Done this week'}</button>
          ) : null}
          {job.holdReason ? <button type="button" className="btn btn-small" onClick={() => release.mutate()}>Release hold</button> : <ReasonAction label="Hold" confirmLabel="Put on hold" onSubmit={(r) => hold.mutate(r)} busy={hold.isPending} />}
        </div>
      ) : null}
      <ProblemText error={done.error ?? hold.error ?? release.error} />
      {updating ? <UpdateForm job={job} onDone={() => setUpdating(false)} onCancel={() => setUpdating(false)} /> : null}
    </article>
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
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate({
      disciplineCode: form.disciplineCode, typeCode: form.typeCode, name: form.name, frequencyCode: form.frequencyCode, quantity: Number(form.quantity) || 1, kind: form.kind,
      picProfileId: form.pic && form.pic !== 'typed' ? form.pic : null, picName: form.pic === 'typed' ? form.picName || null : null, mode: form.mode || null,
      lastDoneOn: form.lastDoneOn || null, remarks: form.remarks || null, jobPictureUploadId: picture[0]?.uploadId ?? null,
    });
  };
  const s = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  return (
    <form className="admin-card" onSubmit={submit} aria-label="Add FAC job">
      <h2>{rights.master ? 'Add FAC job' : 'Add one-time job'}</h2>
      <div className="admin-grid">
        <Field label="Discipline"><select value={form.disciplineCode} onChange={s('disciplineCode')} required><option value="">Choose</option>{(lists.data?.disciplines ?? []).map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}</select></Field>
        <Field label="Type"><select value={form.typeCode} onChange={s('typeCode')} required><option value="">Choose</option>{(lists.data?.types ?? []).map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}</select></Field>
        <Field label="Job name"><input value={form.name} maxLength={200} onChange={s('name')} required /></Field>
        <Field label="Frequency"><select value={form.frequencyCode} onChange={s('frequencyCode')} required><option value="">Choose</option>{(lists.data?.frequencies ?? []).map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}</select></Field>
        <Field label="Quantity" hint="Units covered in one cycle"><input type="number" inputMode="numeric" min={1} value={form.quantity} onChange={s('quantity')} required /></Field>
        <Field label="Job kind">
          <select value={form.kind} onChange={s('kind')} disabled={!rights.master}>
            {rights.master ? <option value="recurring">Recurring</option> : null}<option value="oneTime">One time</option>{rights.master ? <option value="continuous">Continuous</option> : null}
          </select>
        </Field>
        <Field label="PIC (optional)">
          <select value={form.pic} onChange={s('pic')}><option value="">None</option>{(lists.data?.picUsers ?? []).map((u) => <option key={u.profileId} value={u.profileId}>{u.displayName}</option>)}<option value="typed">Type a name…</option></select>
        </Field>
        {form.pic === 'typed' ? <Field label="PIC name"><input value={form.picName} maxLength={200} onChange={s('picName')} /></Field> : null}
        <Field label="In-house / Outsource (optional)"><select value={form.mode} onChange={s('mode')}><option value="">Not set</option><option value="inHouse">In-house</option><option value="outsource">Outsource</option></select></Field>
        <Field label="Last done date (optional)" hint="Starting point for the next due date"><input type="date" value={form.lastDoneOn} max={rights.today} onChange={s('lastDoneOn')} /></Field>
        <Field label="Remarks (optional)"><textarea value={form.remarks} maxLength={4000} rows={2} onChange={s('remarks')} /></Field>
      </div>
      <PhotoPicker photos={picture} onChange={setPicture} max={1} label="Job picture (optional)" onBusyChange={setUploading} />
      <div className="admin-actions">
        <button type="submit" className="btn btn-primary" disabled={create.isPending || uploading}>Save job</button>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
      </div>
      <ProblemText error={create.error} />
    </form>
  );
}
