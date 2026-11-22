import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, LoadingState } from '../app/states';
import { apiUrl } from '../app/paths';
import { Field, Pill, ProblemText } from '../admin/common';
import { KIND_LABEL, WORK_KEY, WorkUnavailable, query, useEquipmentList, useWork, useWorkCommand, useWorkRights } from './common';
import { historyLink } from './HistoryPart';
import type { JobDetail, JobSummary, Selectable, TargetLevel } from './types';

const COLUMNS = [['pending', 'Pending'], ['current', 'Current'], ['completed', 'Completed']] as const;

export function targetText(j: Pick<JobSummary, 'target' | 'equipment' | 'equipmentTypeCode'>): string {
  return j.target.breadcrumb.map((c) => (c.code && c.level !== 'equipment' ? `${c.code} ${c.name}` : c.name)).join(' > ');
}

/** EQ Jobs > Projects / Special: Pending, Current and Completed work with filters; cancelled jobs only with Include cancelled (JOB12). */
export function SpecialJobsPart() {
  const work = useWork();
  const rights = useWorkRights();
  const [params, setParams] = useSearchParams();
  const filter = { equipmentId: params.get('equipment') ?? '', type: params.get('type') ?? '', kind: params.get('kind') ?? '', q: params.get('q') ?? '', includeCancelled: params.get('cancelled') === '1' };
  const set = (patch: Partial<typeof filter>) => {
    const next = { ...filter, ...patch };
    const p = new URLSearchParams();
    if (next.equipmentId) p.set('equipment', next.equipmentId);
    if (next.type) p.set('type', next.type);
    if (next.kind) p.set('kind', next.kind);
    if (next.q) p.set('q', next.q);
    if (next.includeCancelled) p.set('cancelled', '1');
    setParams(p, { replace: true });
  };
  // P10: the crane view's Add special job opens this form with the selected target (main/sub stay groups; a part only when selected).
  const [prefill] = useState(() => params.get('new') === '1' ? { level: (['equipment', 'main', 'sub', 'part'].includes(params.get('level') ?? '') ? params.get('level') : 'equipment') as TargetLevel, main: params.get('main') ?? '', sub: params.get('sub') ?? '', part: params.get('part') ?? '' } : null);
  const [adding, setAdding] = useState(() => prefill !== null);
  const qs = query({ equipmentId: filter.equipmentId, type: filter.type, kind: filter.kind, q: filter.q, includeCancelled: filter.includeCancelled, limit: '200' });
  const countsQs = query({ equipmentId: filter.equipmentId, type: filter.type, kind: filter.kind, q: filter.q });
  const list = useQuery({ queryKey: [...WORK_KEY, 'jobs', qs], queryFn: ({ signal }) => work!.get<{ items: JobSummary[]; total: number }>(`/jobs${qs}`, signal), enabled: !!work });
  const counts = useQuery({ queryKey: [...WORK_KEY, 'board-counts', countsQs], queryFn: ({ signal }) => work!.get<Record<string, number>>(`/jobs/board-counts${countsQs}`, signal), enabled: !!work });
  const equipment = useEquipmentList(filter.type);

  return (
    <section className="page work-page" aria-labelledby="page-title">
      <h1 id="page-title">Projects / Special</h1>
      {!work ? <WorkUnavailable /> : (
        <>
          {counts.data ? (
            <div className="work-tiles" role="group" aria-label="Special job counts">
              {COLUMNS.map(([k, label]) => <div key={k} className="work-tile"><span className="work-tile-n">{counts.data[k] ?? 0}</span><span>{label}</span></div>)}
              <div className="work-tile muted"><span className="work-tile-n">{counts.data.cancelled ?? 0}</span><span>Cancelled (separate)</span></div>
            </div>
          ) : null}
          <div className="admin-toolbar" role="search">
            <Field label="Type"><select value={filter.type} onChange={(e) => set({ type: e.target.value, equipmentId: '' })}><option value="">All types</option><option value="QC">QC</option><option value="RTG">RTG</option><option value="ES">ES</option></select></Field>
            <Field label="Equipment"><select value={filter.equipmentId} onChange={(e) => set({ equipmentId: e.target.value })}><option value="">All equipment</option>{(equipment.data?.items ?? []).map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select></Field>
            <Field label="Kind"><select value={filter.kind} onChange={(e) => set({ kind: e.target.value })}><option value="">All kinds</option><option value="repair">Repair</option><option value="replacement">Replacement</option><option value="project">Project</option></select></Field>
            <Field label="Search number, title or equipment"><input value={filter.q} maxLength={100} onChange={(e) => set({ q: e.target.value })} /></Field>
            <label className="admin-check"><input type="checkbox" checked={filter.includeCancelled} onChange={(e) => set({ includeCancelled: e.target.checked })} /> Include cancelled</label>
            <Link className="btn" to={filter.equipmentId ? historyLink(filter.equipmentId) : '/eq/jobs/special/history'}>Scoped history</Link>
            {rights.export ? <a className="btn" href={apiUrl(`/exports/eq-special-jobs.xlsx${query(filter)}`)} download>Export to Excel</a> : null}
            {rights.write ? <button type="button" className="btn btn-primary" onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add special job'}</button> : <Pill tone="muted">Read-only</Pill>}
          </div>
          {adding && rights.write ? <CreateJob defaultEquipment={filter.equipmentId} initialTarget={prefill} onClose={() => setAdding(false)} /> : null}
          {list.isPending ? <LoadingState label="Loading special jobs" /> : list.isError ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : (
            <>
              <div className="work-board" data-testid="job-board">
                {COLUMNS.map(([k, label]) => {
                  const items = list.data.items.filter((j) => j.workStatus === k && !j.isCancelled);
                  return (
                    <section key={k} className="work-column" aria-label={`${label} jobs`}>
                      <h2>{label} <span className="muted">({items.length})</span></h2>
                      {items.length === 0 ? <p className="muted small">No {label.toLowerCase()} jobs in this view.</p> : items.map((j) => <JobCard key={j.id} job={j} />)}
                    </section>
                  );
                })}
              </div>
              {filter.includeCancelled ? (
                <section className="admin-card" aria-label="Cancelled jobs">
                  <h2>Cancelled</h2>
                  {list.data.items.filter((j) => j.isCancelled).length === 0 ? <p className="muted">No cancelled jobs in this view.</p> : list.data.items.filter((j) => j.isCancelled).map((j) => <JobCard key={j.id} job={j} />)}
                </section>
              ) : null}
            </>
          )}
        </>
      )}
    </section>
  );
}

function JobCard({ job }: { job: JobSummary }) {
  return (
    <article className={`work-card${job.isCancelled ? ' cancelled' : ''}`}>
      <div className="work-card-head"><Link to={`/eq/jobs/special/${job.id}`}>{job.number}</Link> <Pill>{KIND_LABEL[job.kind]}</Pill>{job.isCancelled ? <Pill tone="muted">Cancelled</Pill> : null}{job.reopenCount > 0 && job.workStatus !== 'completed' ? <Pill tone="warn">Reopened</Pill> : null}</div>
      <div className="work-card-title">{job.title}</div>
      <div className="muted small">{job.equipment ? job.equipment.code : `All ${job.equipmentTypeCode}`} · {targetText(job)}</div>
      <div className="small">
        {job.workStatus === 'completed' ? `Completed ${job.completedOn ?? ''}` : job.progressPercent !== null ? `${job.progressPercent}%${job.progressUpdatedOn ? ` on ${job.progressUpdatedOn}` : ''}` : 'Not updated'}
        {job.plannedOn ? ` · planned ${job.plannedOn}` : ''}{job.committedLineCount ? ` · ${job.committedLineCount} replacement line(s)` : ''}
      </div>
    </article>
  );
}

/** Target picker over the equipment's selectable hierarchy (active instances of active, non-reserved definitions). */
export function TargetPicker({ equipmentId, value, onChange }: { equipmentId: string; value: { level: TargetLevel; main: string; sub: string; part: string }; onChange: (v: { level: TargetLevel; main: string; sub: string; part: string }) => void }) {
  const work = useWork();
  const sel = useQuery({ queryKey: [...WORK_KEY, 'selectable', equipmentId], queryFn: ({ signal }) => work!.get<Selectable>(`/catalog/selectable?equipmentId=${equipmentId}`, signal), enabled: !!work && !!equipmentId });
  const main = sel.data?.mains.find((m) => m.instanceId === value.main);
  const sub = main?.subs.find((s) => s.instanceId === value.sub);
  return (
    <div className="admin-grid">
      <Field label="Target level">
        <select value={value.level} onChange={(e) => onChange({ level: e.target.value as TargetLevel, main: '', sub: '', part: '' })}>
          <option value="equipment">Whole equipment (general work)</option><option value="main">Main mechanism</option><option value="sub">Sub mechanism</option><option value="part">Main part</option>
        </select>
      </Field>
      {value.level !== 'equipment' ? <Field label="Main mechanism"><select value={value.main} onChange={(e) => onChange({ ...value, main: e.target.value, sub: '', part: '' })}><option value="">Choose</option>{(sel.data?.mains ?? []).map((m) => <option key={m.instanceId} value={m.instanceId}>{m.code} {m.name}</option>)}</select></Field> : null}
      {value.level === 'sub' || value.level === 'part' ? <Field label="Sub mechanism"><select value={value.sub} onChange={(e) => onChange({ ...value, sub: e.target.value, part: '' })}><option value="">Choose</option>{(main?.subs ?? []).map((s) => <option key={s.instanceId} value={s.instanceId}>{s.code} {s.name}</option>)}</select></Field> : null}
      {value.level === 'part' ? <Field label="Main part"><select value={value.part} onChange={(e) => onChange({ ...value, part: e.target.value })}><option value="">Choose</option>{(sub?.positions ?? []).map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}</select></Field> : null}
    </div>
  );
}

export function targetBody(t: { level: TargetLevel; main: string; sub: string; part: string }) {
  return { level: t.level, mainInstanceId: t.main || null, subInstanceId: t.sub || null, partPositionId: t.part || null };
}

function CreateJob({ defaultEquipment, initialTarget, onClose }: { defaultEquipment: string; initialTarget: { level: TargetLevel; main: string; sub: string; part: string } | null; onClose: () => void }) {
  const navigate = useNavigate();
  const equipment = useEquipmentList();
  const [scope, setScope] = useState<'equipment' | 'type'>('equipment');
  const [form, setForm] = useState({ equipmentId: defaultEquipment, typeCode: 'QC', kind: '' as '' | 'repair' | 'replacement' | 'project', title: '', description: '', priority: '', plannedOn: '', responsiblePerson: '', initialStatus: 'pending' });
  const [target, setTarget] = useState<{ level: TargetLevel; main: string; sub: string; part: string }>(initialTarget ?? { level: 'equipment', main: '', sub: '', part: '' });
  const create = useWorkCommand((w, body: object) => w.command<JobDetail>('POST', '/jobs', body), (job) => { onClose(); navigate(`/eq/jobs/special/${job.id}`); });
  const types = useMemo(() => [...new Set((equipment.data?.items ?? []).map((e) => e.type))], [equipment.data]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate({
      equipmentId: scope === 'equipment' ? form.equipmentId || null : null, equipmentTypeCode: scope === 'type' ? form.typeCode : null,
      target: scope === 'type' ? { level: 'equipment' } : targetBody(target), kind: form.kind || null, title: form.title, description: form.description || null,
      priority: form.priority || null, plannedOn: form.plannedOn || null, responsiblePerson: form.responsiblePerson || null, initialStatus: form.initialStatus,
    });
  };
  return (
    <form className="admin-card" onSubmit={submit} aria-labelledby="create-job-title">
      <h2 id="create-job-title">Add special job</h2>
      <fieldset className="admin-status-choice"><legend>Scope</legend>
        <label className="admin-check"><input type="radio" name="job-scope" checked={scope === 'equipment'} onChange={() => setScope('equipment')} /> One equipment item</label>
        <label className="admin-check"><input type="radio" name="job-scope" checked={scope === 'type'} onChange={() => setScope('type')} /> All active equipment of one type (shared record)</label>
      </fieldset>
      <div className="admin-grid">
        {scope === 'equipment'
          ? <Field label="Equipment"><select value={form.equipmentId} onChange={(e) => { setForm({ ...form, equipmentId: e.target.value }); setTarget({ level: 'equipment', main: '', sub: '', part: '' }); }}><option value="">Choose</option>{(equipment.data?.items ?? []).map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select></Field>
          : <Field label="Equipment type"><select value={form.typeCode} onChange={(e) => setForm({ ...form, typeCode: e.target.value })}>{types.map((t) => <option key={t} value={t}>{t}</option>)}</select></Field>}
        <Field label="Kind"><select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as typeof form.kind })}><option value="">Choose</option><option value="repair">Repair</option><option value="replacement">Replacement</option><option value="project">Project</option></select></Field>
        <Field label="Initial status"><select value={form.initialStatus} onChange={(e) => setForm({ ...form, initialStatus: e.target.value })}><option value="pending">Pending</option><option value="current">Current</option></select></Field>
      </div>
      {scope === 'equipment' && form.equipmentId ? <TargetPicker equipmentId={form.equipmentId} value={target} onChange={setTarget} /> : null}
      <div className="admin-grid">
        <Field label="Title"><input value={form.title} maxLength={200} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
        <Field label="Priority (optional)"><select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}><option value="">None</option><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select></Field>
        <Field label="Planned date (optional)"><input type="date" value={form.plannedOn} onChange={(e) => setForm({ ...form, plannedOn: e.target.value })} /></Field>
        <Field label="Responsible person (optional)"><input value={form.responsiblePerson} maxLength={200} onChange={(e) => setForm({ ...form, responsiblePerson: e.target.value })} /></Field>
      </div>
      <Field label="Description (optional)"><textarea value={form.description} maxLength={4000} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
      <p className="muted small">Creating or completing a job never changes the equipment's Ready for OPS / Isolated status; update it in EQ status.</p>
      <ProblemText error={create.error} />
      <div className="admin-actions">
        <button type="submit" className="btn btn-primary" disabled={create.isPending || !form.kind || !form.title.trim()}>Create job</button>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}
