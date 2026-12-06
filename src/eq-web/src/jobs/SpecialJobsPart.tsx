import { SearchableSelect } from '../ui/SearchableSelect';
import { useEffect, useState } from 'react';
import { ApprovalBadge } from '../approvals/ApprovalsPage';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ErrorState, LoadingState } from '../app/states';
import { apiUrl } from '../app/paths';
import { Icon, KpiTiles, fmtDate, plural } from '../ui/u1';
import { KIND_LABEL, WORK_KEY, WorkUnavailable, query, useWork, useWorkCommand, useWorkRights } from './common';
import { HistoryPart } from './HistoryPart';
import { Dialog } from '../ui/u1';
import { JobFormDialog, ProgressDialog, ReasonDialog, targetBody, targetText, type Target } from './JobDialogs';
import { JobsFrame, JobsFilterBar } from './JobsFrame';
import type { JobSummary, TargetLevel } from './types';

export { targetBody, targetText };

const STAT = { pending: 'Pending', current: 'Current', completed: 'Completed' } as const;
const COLS = ['pending', 'current', 'completed'] as const;
const MARK = { pending: 'clock', current: 'wrench', completed: 'check-circle' } as const;

type Open = { kind: 'add'; prefill: Target | null } | { kind: 'edit'; job: JobSummary } | { kind: 'progress' | 'complete'; job: JobSummary } | { kind: 'cancel' | 'reopen'; job: JobSummary } | null;

/**
 * EQ Jobs > Special/Projects in the U1-approved layout (U1-C41..C51, C79; U2-C01/C03): Pending / Current / Completed / High priority /
 * Cancelled tiles that filter, the shared filter bar with Kind, Mechanism and one date range, and the three-column board of compact
 * cards (title first, kind and marks, Show switch, target, date, progress, Update progress and a More menu). The add form is the
 * U1-C51 dialog: EQ type, then Equipment or "All <type> equipment", Kind Repair / Replacement / Project.
 */
export function SpecialJobsPart() {
  const work = useWork();
  const rights = useWorkRights();
  const [params, setParams] = useSearchParams();
  const showHistory = params.has('scope') || params.has('target');
  const historyParams = new URLSearchParams(params);
  if (!showHistory) historyParams.set('scope', 'equipment');
  const filter = {
    equipmentId: params.get('equipment') ?? '', type: params.get('type') ?? '', kind: params.get('kind') ?? '', main: params.get('new') === '1' ? '' : params.get('main') ?? '', q: params.get('q') ?? '',
    from: params.get('from') ?? '', to: params.get('to') ?? '', ws: params.get('ws') ?? '', prio: params.get('prio') ?? '', includeCancelled: params.get('cancelled') === '1',
  };
  const set = (patch: Partial<Record<keyof typeof filter, string | boolean>>) => {
    const next = new URLSearchParams(params);
    if (patch.equipmentId !== undefined && patch.equipmentId !== filter.equipmentId && showHistory) { next.set('scope', 'equipment'); next.delete('target'); }
    for (const [k, v] of Object.entries(patch)) { const name = k === 'equipmentId' ? 'equipment' : k === 'includeCancelled' ? 'cancelled' : k; if (v === true) next.set(name, '1'); else if (v) next.set(name, String(v)); else next.delete(name); }
    next.delete('new');
    setParams(next, { replace: true });
  };
  // The crane view's Add special job opens this dialog with the selected target (?new=1&equipment=..&level=..&main=..&sub=..&part=..).
  const [open, setOpen] = useState<Open>(() => params.get('new') === '1' ? { kind: 'add', prefill: { level: (['equipment', 'main', 'sub', 'part'].includes(params.get('level') ?? '') ? params.get('level') : 'equipment') as TargetLevel, main: params.get('mainId') ?? params.get('main') ?? '', sub: params.get('sub') ?? '', part: params.get('part') ?? '' } } : null);
  // The prefill parameters are consumed once, so a later Mechanism filter (main = code) never reads an instance id.
  useEffect(() => {
    if (params.get('new') !== '1') return;
    const next = new URLSearchParams(params);
    for (const k of ['new', 'level', 'main', 'mainId', 'sub', 'part']) next.delete(k);
    setParams(next, { replace: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const qs = query({ equipmentId: filter.equipmentId, type: filter.type, kind: filter.kind, mainCode: filter.main, q: filter.q, includeCancelled: true, limit: '200' });
  const list = useQuery({ queryKey: [...WORK_KEY, 'jobs', qs], queryFn: ({ signal }) => work!.get<{ items: JobSummary[]; total: number }>(`/jobs${qs}`, signal), enabled: !!work, placeholderData: keepPreviousData });
  const exportQs = query({ equipmentId: filter.equipmentId, type: filter.type, kind: filter.kind, q: filter.q, includeCancelled: filter.includeCancelled });

  // One date range (U1-C79): planned date for Pending/Current (and cancelled) jobs, completion date for Completed jobs.
  const inRange = (j: JobSummary) => {
    if (!filter.from && !filter.to) return true;
    const d = j.workStatus === 'completed' && !j.isCancelled ? j.completedOn : j.plannedOn;
    return !!d && (!filter.from || d >= filter.from) && (!filter.to || d <= filter.to);
  };
  const all = (list.data?.items ?? []).filter(inRange);
  const live = all.filter((j) => !j.isCancelled);
  const by = (s: (typeof COLS)[number]) => live.filter((j) => j.workStatus === s && (!filter.prio || j.priority === 'high'))
    .sort((a, b) => (s === 'completed' ? (b.completedOn ?? '').localeCompare(a.completedOn ?? '') : (a.plannedOn ?? '9999').localeCompare(b.plannedOn ?? '9999')));
  const high = live.filter((j) => j.workStatus !== 'completed' && j.priority === 'high').length;
  const cancelled = all.filter((j) => j.isCancelled);
  const mains = [...new Map((list.data?.items ?? []).flatMap((j) => j.target.breadcrumb.filter((c) => c.level === 'main' && c.code).map((c) => [c.code!, `${c.code} ${c.name}`] as const))).entries()].sort();
  const cols = COLS.filter((s) => !filter.ws || filter.ws === s);
  const close = () => setOpen(null);

  return (
    <JobsFrame part="special">
      {!work ? <WorkUnavailable /> : (
        <>
          {list.data ? (
            <KpiTiles label="Special job counts (select to filter)" defs={[
              ...COLS.map((s) => ({ k: s, n: by(s).length, text: STAT[s], icon: MARK[s], pressed: filter.ws === s, title: `Show only ${STAT[s]} jobs`, onClick: () => set({ ws: filter.ws === s ? '' : s }) })),
              { k: 'high', n: high, text: 'High priority (open)', icon: 'alert', pressed: filter.prio === 'high', title: 'Show only high-priority jobs', onClick: () => set({ prio: filter.prio === 'high' ? '' : 'high' }) },
              { k: 'cancelled', n: cancelled.length, text: 'Cancelled', icon: 'cancel', pressed: filter.includeCancelled, title: 'Cancelled jobs are hidden; select to list them below the board', onClick: () => set({ includeCancelled: !filter.includeCancelled }) },
            ]} />
          ) : null}
          <div className="special-board stack">
            <JobsFilterBar type={filter.type} equipmentId={filter.equipmentId} q={filter.q} placeholder="Number, title, equipment or part"
              active={Object.entries(filter).some(([, v]) => !!v)} onClear={() => setParams(new URLSearchParams())} onChange={(patch) => set(patch)}
              fields={<>
                <div className="field"><label htmlFor="flt-kind">Kind</label><SearchableSelect id="flt-kind" value={filter.kind} onChange={(e) => set({ kind: e.target.value })}><option value="">All kinds</option>{Object.entries(KIND_LABEL).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</SearchableSelect></div>
                <div className="field"><label htmlFor="flt-main">Mechanism</label><SearchableSelect id="flt-main" value={filter.main} onChange={(e) => set({ main: e.target.value })}><option value="">All mechanisms</option>{mains.map(([c, l]) => <option key={c} value={c}>{l}</option>)}</SearchableSelect></div>
                <div className="field" title="Pending and Current jobs: planned date. Completed jobs: completion date."><label htmlFor="flt-from">From</label><input id="flt-from" type="date" value={filter.from} onChange={(e) => set({ from: e.target.value })} /></div>
                <div className="field" title="Pending and Current jobs: planned date. Completed jobs: completion date."><label htmlFor="flt-to">To</label><input id="flt-to" type="date" value={filter.to} onChange={(e) => set({ to: e.target.value })} /></div>
              </>}
              actions={<>
                <Link className="btn btn-sm" to={{ search: historyParams.toString() }} title="Work history of one equipment, mechanism or part"><Icon name="history" />Work history</Link>
                {rights.export ? <a className="btn btn-sm" href={apiUrl(`/exports/eq-special-jobs.xlsx${exportQs}`)} download title="Download the rows shown as a spreadsheet"><Icon name="download" />Export</a> : null}
                {rights.write ? <button type="button" className="btn-sm primary" onClick={() => setOpen({ kind: 'add', prefill: null })}><Icon name="plus" />Add special job</button> : <span className="tag gold" title="Your role can view jobs but not change them">Read-only</span>}
              </>} />
            {showHistory ? <HistoryPart key={`${filter.equipmentId}:${params.get('scope')}:${params.get('target')}`} onAdd={rights.write ? prefill => setOpen({ kind: 'add', prefill }) : null} /> : null}
            {list.isPending ? <LoadingState label="Loading special jobs" /> : list.isError ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : (
              <>
                <div className={`board${filter.ws ? ' one' : ''}`} data-testid="job-board">
                  {cols.map((s) => (
                    <section key={s} className="panel col work-column" id={`col-${s}`} aria-labelledby={`colh-${s}`} aria-label={`${STAT[s]} jobs`}>
                      <header><h2 id={`colh-${s}`}>{STAT[s]}</h2><span className="g-n">{by(s).length}</span></header>
                      <div className="col-body">{by(s).length ? by(s).map((j) => <JobCard key={j.id} job={j} onOpen={setOpen} />) : <p className="muted small" style={{ margin: 0 }}>No {STAT[s].toLowerCase()} jobs match these filters.</p>}</div>
                    </section>
                  ))}
                </div>
                {filter.includeCancelled ? (
                  <section className="panel col" aria-labelledby="colh-c">
                    <header><h2 id="colh-c">Cancelled</h2><span className="g-n">{cancelled.length}</span></header>
                    <div className="col-body">{cancelled.length ? cancelled.map((j) => <JobCard key={j.id} job={j} onOpen={setOpen} />) : <p className="muted small" style={{ margin: 0 }}>No cancelled jobs match.</p>}</div>
                  </section>
                ) : null}
                {list.data.total > list.data.items.length ? <p className="muted small">Showing the first {list.data.items.length} of {list.data.total} jobs; narrow the filters to see the rest.</p> : null}
              </>
            )}
          </div>
          {open?.kind === 'add' && rights.write ? <JobFormDialog equipmentId={filter.equipmentId || params.get('equipment') || ''} typeCode={filter.type} prefill={open.prefill} onClose={close} /> : null}
          {open?.kind === 'edit' ? <JobFormDialog job={open.job} onClose={close} /> : null}
          {open?.kind === 'progress' || open?.kind === 'complete' ? <ProgressDialog jobId={open.job.id} complete={open.kind === 'complete'} onClose={close} /> : null}
          {open?.kind === 'cancel' || open?.kind === 'reopen' ? <ReasonDialog job={open.job} path={open.kind} onClose={close} /> : null}
        </>
      )}
    </JobsFrame>
  );
}

/** Shared visibility switch (U1-C26/C41/C42/C79): an eye icon on EQ cards; read-only roles see the state as text. */
export function ShowSwitch({ shown, canSet, name, where, hiddenNote, onChange, busy, eye, id, label = 'Show' }: { shown: boolean; canSet: boolean; name: string; where: string; hiddenNote: string; onChange: (show: boolean) => void; busy?: boolean; eye?: boolean; id: string; label?: string }) {
  const note = `Show ${name} on ${where} for everyone. Turn off to hide it; ${hiddenNote}. Shared setting; changes are audited.${canSet ? '' : ' Read-only for your role.'}`;
  const word = eye ? <Icon name="eye" /> : <span>{label}</span>;
  if (!canSet) return <span className={`vis-switch vis-state${eye ? ' vis-eye' : ''}`} tabIndex={0} aria-describedby={`${id}-note`}>{eye ? word : `${label}: `}<strong>{shown ? 'On' : 'Off'}</strong><span className="vis-help" role="tooltip" id={`${id}-note`}>{note}</span></span>;
  return (
    <label className={`check vis-switch${eye ? ' vis-eye' : ''}`} htmlFor={id}>
      <input type="checkbox" role="switch" id={id} checked={shown} disabled={busy} aria-label={`Show ${name}`} aria-describedby={`${id}-note`} onChange={(e) => onChange(e.target.checked)} />
      {word}<span className="vis-help" role="tooltip" id={`${id}-note`}>{note}</span>
    </label>
  );
}

function JobCard({ job: j, onOpen }: { job: JobSummary; onOpen: (o: Open) => void }) {
  const rights = useWorkRights();
  const display = useWorkCommand((w, show: boolean) => w.command('PUT', `/jobs/${j.id}/display`, { version: j.version, showOnDashboard: show, reason: null }));
  const move = useWorkCommand((w, to: 'start' | 'return-to-pending') => w.command('POST', `/jobs/${j.id}/${to}`, { version: j.version }));
  const [confirmReturn, setConfirmReturn] = useState(false);
  const done = j.workStatus === 'completed';
  const live = !j.isCancelled && !done;
  const canCancel = live && (rights.admin || (j.createdBy.profileId === rights.profileId && j.reopenCount === 0));
  const info = [j.number, `${KIND_LABEL[j.kind]} job`, `Created by ${j.createdBy.profileId === rights.profileId ? 'you' : j.createdBy.displayName}`, j.responsiblePerson ? `Responsible: ${j.responsiblePerson}` : null, j.committedLineCount ? plural(j.committedLineCount, 'replacement line') : null].filter(Boolean).join(' · ');
  const known = j.progressPercent !== null || done;
  const pct = done ? 100 : j.progressPercent ?? 0;
  const items: Array<[string, string, () => void, boolean?]> = [];
  if (live && rights.write) {
    items.push(['edit', 'Edit details', () => onOpen({ kind: 'edit', job: j })]);
    if (j.workStatus === 'pending') items.push(['play', 'Start', () => move.mutate('start')]);
    else items.push(['history', 'Return to Pending...', () => setConfirmReturn(true)]);
    items.push(['check-circle', 'Complete...', () => onOpen({ kind: 'complete', job: j })]);
    items.push(['cancel', 'Cancel...', () => { if (canCancel) onOpen({ kind: 'cancel', job: j }); }, !canCancel]);
  }
  if (done && !j.isCancelled && rights.admin) items.push(['refresh', 'Reopen (Admin)...', () => onOpen({ kind: 'reopen', job: j })]);
  const menu = items.length ? <MoreMenu label={`More actions for ${j.number}`} items={items} /> : null;
  const primary = live && rights.write ? <button type="button" className="btn-sm primary" onClick={() => onOpen({ kind: 'progress', job: j })}><Icon name="plus" />Update progress</button> : null;
  const cancelWhy = live && rights.write && !canCancel ? 'Cancel unavailable: EQ Team can cancel only jobs they created, and never a reopened (previously completed) job.' : null;
  return (
    <article className={`job compact work-card${j.isCancelled ? ' cancelled' : ''}`} aria-label={`${j.number} ${j.title}`} data-job={j.id}>
      <div className="job-top">
        <h3><Link className="job-name" to={`/eq/jobs/special/${j.id}`} title={info}>{j.title}</Link> <ApprovalBadge target={`job:${j.id}`} /></h3>
        <div className="job-marks">
          <span className="tag" title={`${KIND_LABEL[j.kind]} job`}>{KIND_LABEL[j.kind]}</span>
          {j.isCancelled ? <span className="tag red">Cancelled</span> : j.reopenCount ? <span className="tag gold">{STAT[j.workStatus]} (reopened)</span> : null}
          {j.priority === 'high' ? <span className="tag gold" title="High priority">High</span> : null}
          {!j.showOnDashboard ? <span className="tag dashed" title="Hidden from the crane view (flat and 3D) and the fleet cards; it stays in Jobs, history and exports (U1-C26)">Hidden</span> : null}
          <ShowSwitch id={`vis-${j.id}`} eye shown={j.showOnDashboard} canSet={rights.write && !j.isCancelled} busy={display.isPending} name={j.number} where="the crane view (flat and 3D), its labels and the fleet cards" hiddenNote="it stays in Jobs, history and exports" onChange={(show) => display.mutate(show)} />
          {primary ? null : menu}
        </div>
      </div>
      <div className="meta">
        <span>{j.equipment ? <Link to={`/eq/equipment/${j.equipment.id}`}>{j.equipment.code}</Link> : `All ${j.equipmentTypeCode} equipment`}</span>
        <span className="target">{targetText(j)}</span>
        <span className="when">{done ? `Done ${fmtDate(j.completedOn)}` : j.plannedOn ? `Planned ${fmtDate(j.plannedOn)}` : 'No planned date'}</span>
      </div>
      {cancelWhy ? <span className="sr-only">{cancelWhy}</span> : null}
      <div className={`eq-job-progress compact${pct === 100 ? ' is-complete' : ''}`} data-progress={known ? pct : 'unknown'} title={[j.progressUpdatedOn ? `Updated ${fmtDate(j.progressUpdatedOn)}` : 'Progress not updated yet', j.progressNote].filter(Boolean).join(' · ')}>
        <div className="prog"><span className="bar" role="progressbar" aria-label={`${j.title} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={known ? pct : undefined} aria-valuetext={known ? `${pct} percent` : 'Not recorded'}><i style={{ width: `${known ? pct : 0}%` }} /></span><span className="qty">{known ? `${pct} %` : '—'}</span></div>
      </div>
      {primary ? <div className="acts">{primary}{menu}</div> : null}
      {confirmReturn ? <Dialog title={`Return ${j.number} to Pending?`} onClose={() => setConfirmReturn(false)}
        foot={<><button type="button" onClick={() => setConfirmReturn(false)}>Keep as Current</button><button type="button" className="primary" onClick={() => { move.mutate('return-to-pending'); setConfirmReturn(false); }}>Return to Pending</button></>}>
        <p>The job moves from Current back to Pending for everyone. Its progress and notes stay, and the change is added to the job history.</p>
      </Dialog> : null}
      {display.error || move.error ? <span className="small" role="alert" style={{ color: 'var(--danger)' }}>{(display.error ?? move.error) instanceof Error ? (display.error ?? move.error)!.message : 'The change was refused.'}</span> : null}
    </article>
  );
}

/** "More" actions menu (U1-C79): one open menu at a time; Escape or a click elsewhere closes it. */
export function MoreMenu({ label, items }: { label: string; items: Array<[string, string, () => void, boolean?]> }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !(e.target as Element).closest?.('.more-menu[open]')) setOpen(false); };
    document.addEventListener('click', close); document.addEventListener('keydown', close);
    return () => { document.removeEventListener('click', close); document.removeEventListener('keydown', close); };
  }, [open]);
  return (
    <details className="more-menu" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="btn btn-sm" title="More actions" aria-label={label}><Icon name="more" /></summary>
      <div className="menu" role="menu" aria-label={label}>
        {items.map(([icon, text, run, disabled]) => (
          <button key={text} type="button" role="menuitem" className={text.startsWith('Cancel') ? 'danger' : undefined} aria-disabled={disabled ? true : undefined} title={disabled ? 'Cancel unavailable: EQ Team can cancel only jobs they created, and never a reopened job.' : undefined}
            onClick={() => { setOpen(false); if (!disabled) run(); }}><Icon name={icon} />{text}</button>
        ))}
      </div>
    </details>
  );
}
