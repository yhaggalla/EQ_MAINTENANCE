import { SearchableSelect } from '../ui/SearchableSelect';
import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent as ReactFocusEvent, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { ApprovalBadge } from '../approvals/ApprovalsPage';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiUrl } from '../app/paths';
import { ErrorState, LoadingState } from '../app/states';
import { useWork, useWorkSession } from '../jobs/common';
import { useReducedMotion } from '../fleet/common';
import { Icon, fmtDate, fmtTime } from '../ui/u1';
import { FAC_KEY, MODE_LABEL, photoSrc, useFacLists, useFacRights } from './common';
import type { DashboardData, DashboardRow } from './dashboardTypes';

const GROUPS: Record<string, string> = { overdue: 'Overdue', onHold: 'On hold', inProgress: 'In progress', dueSoon: 'Due soon', pending: 'Pending', completedRecently: 'Completed recently', upToDate: 'Done, up to date' };
const GROUP_ORDER = Object.keys(GROUPS);
const GROUP_CLASS: Record<string, string> = { overdue: 'g-overdue', onHold: 'g-hold', inProgress: 'g-prog', dueSoon: 'g-soon', pending: 'g-pend', completedRecently: 'g-done', upToDate: 'g-done' };
const STATUS_NAME: Record<string, string> = { pending: 'Pending', inProgress: 'In progress', onHold: 'On hold', completed: 'Completed' };
// U1 prototype views-fac.js status icons
const STATUS_ICON: Record<string, string> = { overdue: 'octagon-x', completed: 'check-circle', inProgress: 'clock', onHold: 'hold', pending: 'dashed', dueSoon: 'flag', upToDate: 'check-circle' };
const LANES: Array<[string, string]> = [['electrical', 'Electrical'], ['mechanical', 'Mechanical'], ['civil', 'Civil']];
const FILTERS = ['discipline', 'type', 'mode', 'pic', 'focus', 'q'];
function usePhone() { const [phone, setPhone] = useState(() => window.matchMedia?.('(max-width: 680px)').matches ?? false); useEffect(() => { const mq = window.matchMedia?.('(max-width: 680px)'); if (!mq) return; const change = () => setPhone(mq.matches); mq.addEventListener('change', change); return () => mq.removeEventListener('change', change); }, []); return phone; }

/**
 * FAC Dashboard in the U1-approved layout (U1-C24/C38/C44/C45/C55..C58/C88; U2-C01): compact head with the refresh time and tools (filters
 * behind the filter icon, Export, Refresh, TV mode; Pause in TV mode), seven KPI cards without a Completed card, three discipline lanes
 * with completion rings and job lists, the live ticker, and Latest proof / Completion trend / Due in the next 8 weeks cards.
 * D-553 (U2-C68): the signed-in view is static by default (no Static view button) with compact job cards (no picture, the status flag on
 * the title line); TV mode keeps the moving board and the cards with pictures.
 */
export function FacDashboardPage() {
  const work = useWork(); const session = useWorkSession(); const lists = useFacLists(); const rights = useFacRights(); const [params, setParams] = useSearchParams(); const reduced = useReducedMotion(); const phone = usePhone();
  const [paused, setPaused] = useState(false); const [filtersOpen, setFiltersOpen] = useState(false);
  const filterToggle = useRef<HTMLButtonElement>(null);
  const tv = params.get('tv') === '1', staticView = !tv, off = params.get('motion') === 'off';
  const filters = new URLSearchParams(); for (const k of FILTERS) if (params.get(k)) filters.set(k, params.get(k)!);
  const data = useQuery({ queryKey: [...FAC_KEY, 'dashboard', filters.toString()], queryFn: ({ signal }) => work!.get<DashboardData>(`/fac/dashboard${filters.size ? `?${filters}` : ''}`, signal), enabled: !!work, retry: false, placeholderData: keepPreviousData, refetchInterval: (query) => (query.state.data?.settings.refreshSeconds ?? session.settings.facDashboardRefreshSeconds ?? 60) * 1000 });
  useEffect(() => { if (tv) document.body.classList.add('dashboard-tv'); return () => document.body.classList.remove('dashboard-tv'); }, [tv]);
  useEffect(() => { if (!tv) return; const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && !document.querySelector('dialog[open]')) void toggleTv(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); });
  function change(key: string, value: string) { const next = new URLSearchParams(params); if (value) next.set(key, value); else next.delete(key); setParams(next); }
  async function toggleTv() { change('tv', tv ? '' : '1'); try { if (!tv && !document.fullscreenElement) await document.documentElement.requestFullscreen?.(); else if (tv && document.fullscreenElement) await document.exitFullscreen?.(); } catch { /* The signed-in expanded layout remains available when fullscreen is unavailable. */ } }
  // Repair-U2c F2 (UX_SPEC s18, prototype views-fac.js frame()): Pause, motion=off, the static (non-TV) view and phones stop all motion; hover or
  // focus stops only the lane, the ticker or the carousel it is on (each component keeps its own hover/focus state).
  const stopped = paused || off || staticView || phone;
  if (!work) return <section className="page"><h1>FAC Dashboard</h1><p className="placeholder">FAC Dashboard needs the EQ host and its database.</p></section>;
  if (!data.data) return data.isError ? <ErrorState error={data.error} onRetry={() => void data.refetch()} /> : <LoadingState label="Loading FAC Dashboard" />;
  const d = data.data;
  const focus = params.get('focus') ?? '';
  const activeFilters = filters.size;
  const k = d.kpis;
  type Tile = { id: string; label: string; value: string | number; cap: string; focus?: string; cls?: string; mark: string };
  const tiles: Tile[] = [
    { id: 'active', label: 'Active jobs', value: k.totalActive, cap: 'Master list', mark: 'board' },
    { id: 'inProgress', label: 'In progress', value: k.inProgress, cap: 'Current cycle', focus: 'inProgress', mark: 'wrench' },
    { id: 'onHold', label: 'On hold', value: k.onHold, cap: 'Paused work', focus: 'onHold', cls: 'hold', mark: 'hold' },
    { id: 'overdue', label: 'Overdue', value: k.overdue, cap: 'Past due date', focus: 'overdue', cls: 'bad', mark: 'alert' },
    { id: 'dueSoon', label: `Due in ${d.settings.dueSoonDays} d`, value: k.dueSoon, cap: 'Excludes daily / weekly checks', focus: 'dueSoon', cls: 'soon', mark: 'clock' },
    { id: 'ontime', label: 'On time, 30 d', value: k.onTimePercent30d === null ? '—' : `${k.onTimePercent30d} %`, cap: k.onTimePercent30d === null ? 'No completed cycles' : `${k.onTimeBasis.onTime} of ${k.onTimeBasis.total} cycles`, mark: 'chart' },
    { id: 'checks', label: "Today's checks", value: `${k.todaysChecks.done} of ${k.todaysChecks.total}`, cap: 'Daily jobs completed', mark: 'inspect' },
  ];
  const combined = d.lanes.flatMap(l => l.rows).sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || (b.job.currentCycle.daysOverdue ?? 0) - (a.job.currentCycle.daysOverdue ?? 0) || (a.due.dueOn ?? '9999').localeCompare(b.due.dueOn ?? '9999') || a.job.name.localeCompare(b.job.name));
  const exportQs = new URLSearchParams(); for (const key of ['discipline', 'type', 'mode', 'pic', 'q']) if (params.get(key)) exportQs.set(key, params.get(key)!);

  return <section className={`fac-dash fac-restyled fac-dashboard${tv ? ' tv' : ''}${staticView ? ' static-mode dashboard-static' : ''}${stopped ? ' motion-paused' : ''}`} data-motion={reduced ? 'flip' : 'scroll'} aria-labelledby="page-title">
    {staticView ? null : <a className="skip-dash" href="#dash-static" onClick={(e) => { e.preventDefault(); const det = document.getElementById('dash-static') as HTMLDetailsElement | null; if (det) { det.open = true; det.querySelector('summary')?.focus(); } }}>Skip the moving lists to the static list</a>}
    <header className="dash-head">
      <div className="dash-title"><h1 id="page-title" className="sr-only">FAC Dashboard</h1>
        <p className={`updated${data.isError ? ' stale' : ''}`} role="status">Updated {data.dataUpdatedAt ? fmtTime(data.dataUpdatedAt).slice(0, 5) : '—'} Asia/Colombo · refreshes every {d.settings.refreshSeconds} s{data.isError ? ' · Stale — refresh failed. Last good values are shown.' : data.isFetching ? ' · Refreshing…' : ''}</p></div>
      <div className="dash-tools">
        {!tv ? <button ref={filterToggle} type="button" className="btn-sm dash-filter-toggle" aria-controls="fac-dash-filters" aria-expanded={filtersOpen} aria-label={`${filtersOpen ? 'Hide' : 'Show'} dashboard filters${activeFilters ? `, ${activeFilters} active` : ''}`} title={`${filtersOpen ? 'Hide' : 'Show'} filters`} onClick={() => setFiltersOpen(!filtersOpen)}><Icon name="filter" />{activeFilters ? <span className="dash-filter-count" aria-hidden="true">{activeFilters}</span> : null}</button> : null}
        {tv ? <button type="button" className="btn-sm" aria-pressed={paused} aria-label={paused ? 'Resume the moving lists' : 'Pause the moving lists'} onClick={() => setPaused(!paused)}><Icon name={paused ? 'play' : 'pause'} />{paused ? 'Resume' : 'Pause'}</button> : null}
        {rights.export && !tv ? <a className="btn btn-sm" href={apiUrl(`/exports/fac-jobs.xlsx${exportQs.size ? `?${exportQs}` : ''}`)} download title="Exports the FAC Jobs list with the dashboard filters"><Icon name="download" />Export</a> : null}
        <button type="button" className="btn-sm" onClick={() => void data.refetch()}><Icon name="refresh" />Refresh</button>
        <button type="button" data-fk="dash-tv" className={`btn-sm${tv ? ' primary' : ' tv-btn'}`} onClick={() => void toggleTv()}><Icon name={tv ? 'x' : 'tv'} />{tv ? 'Exit TV mode' : 'TV mode'}</button>
      </div>
    </header>
    <section className="kpis fac-kpis kpi-strip" aria-label="Key figures">
      {tiles.map((t) => {
        const inner = <><span className="k-l">{t.label}</span><span className="k-n">{t.value}</span><span className="k-c">{t.cap}</span><span className="k-mark" aria-hidden="true"><Icon name={t.mark} /></span></>;
        return t.focus
          ? <button key={t.id} type="button" className={`kpi k-${t.cls ?? ''}`} data-kpi={t.id} aria-pressed={focus === t.focus} aria-label={`${t.label}: ${t.value}${focus === t.focus ? ', filter on' : ', show only these in the lists'}`} onClick={() => change('focus', focus === t.focus ? '' : t.focus!)}>{inner}</button>
          : <div key={t.id} className={`kpi k-${t.cls ?? ''} static`} data-kpi={t.id} role="group" aria-label={`${t.label}: ${t.value}, ${t.cap}`}>{inner}</div>;
      })}
    </section>
    <form id="fac-dash-filters" hidden={!filtersOpen || tv} className="dash-filters dashboard-filters" role="search" aria-label="Dashboard filters" onSubmit={(e) => e.preventDefault()} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); setFiltersOpen(false); filterToggle.current?.focus(); } }}>
      <Sel id="df-d" label="Discipline" value={params.get('discipline') ?? ''} any="All disciplines" options={(lists.data?.disciplines ?? []).map((v) => [v.code, v.name])} onChange={(v) => change('discipline', v)} />
      <Sel id="df-t" label="Type" value={params.get('type') ?? ''} any="All types" options={(lists.data?.types ?? []).map((v) => [v.code, v.name])} onChange={(v) => change('type', v)} />
      <Sel id="df-m" label="In-house / Outsource" value={params.get('mode') ?? ''} any="All" options={[['inHouse', 'In-house'], ['outsource', 'Outsource']]} onChange={(v) => change('mode', v)} />
      <Sel id="df-p" label="PIC" value={params.get('pic') ?? ''} any="Everyone" options={[['me', `Me (${session.profile.displayName})`], ...(lists.data?.picUsers ?? []).map((u) => [u.profileId, u.displayName] as [string, string]), ...(lists.data?.picNames ?? []).map((n) => [n.token, n.name] as [string, string]), ['unassigned', 'Unassigned']]} onChange={(v) => change('pic', v)} />
      <div className="field dash-search"><label htmlFor="df-search">Search jobs</label><input id="df-search" type="search" value={params.get('q') ?? ''} placeholder="e.g. fire*pump" onChange={(e) => change('q', e.target.value)} /></div>
      {focus ? <span className="tag gold">Showing: {GROUPS[focus] ?? focus}</span> : null}
      <button type="button" className="btn-sm" onClick={() => { const next = new URLSearchParams(params); FILTERS.forEach(key => next.delete(key)); setParams(next); }}>Clear filters</button>
    </form>
    {reduced && !staticView && !phone && !off ? <p className="small muted" style={{ margin: 0 }}>Reduced motion: pages change every {d.settings.reducedMotionPageSeconds} seconds. Pause stops page changes.</p> : null}
    <div className="dashboard-motion" style={{ display: 'contents' }}>
      {phone ? (
        <section className="combined dashboard-combined" aria-label="All jobs in dashboard order" style={{ display: 'block' }}><h2>Jobs</h2>
          <ol className="combined-list" role="list">{combined.length ? combined.map((r) => <Row key={r.job.id} row={r} disc compact={!tv} />) : <li className="lane-empty">No shown jobs match these filters.</li>}</ol>
        </section>
      ) : (
        <section className="lanes discipline-lanes" aria-label="Job lanes by discipline">
          {d.lanes.map((l) => {
            const pct = l.completionPercent ?? 0;
            return (
              <section key={l.discipline.code} className={`lane d-${l.discipline.code} discipline-lane lane-${l.discipline.code}`} aria-labelledby={`lane-h-${l.discipline.code}`} data-lane={l.discipline.code}>
                <header><span className="ring-host"><Ring pct={pct} label={`${l.counts.completed} of ${l.counts.active} completed, ${pct} percent`} /></span><div className="lane-title"><h2 id={`lane-h-${l.discipline.code}`}>{l.discipline.name}</h2><span className="lane-count">{l.rows.length} shown · {l.counts.active} active jobs</span></div></header>
                <MovingLane rows={l.rows} paused={stopped} reduced={reduced} staticView={staticView} speed={d.settings.scrollPixelsPerSecond} name={l.discipline.name} pageSeconds={d.settings.reducedMotionPageSeconds} />
              </section>
            );
          })}
        </section>
      )}
      <Ticker items={d.ticker} paused={paused || off} still={staticView || phone || reduced} speed={d.settings.scrollPixelsPerSecond * TICKER_SPEED_FACTOR} />
      <div className="dash-bottom dashboard-bottom">
        <ProofCarousel proof={d.latestProof} paused={stopped || reduced} />
        <WeekChart kind="trend" title="Completion trend · 4 weeks" tip="Completed scheduled-job cycles across the last four calendar weeks, including this week to date. Daily and weekly checks are excluded." weeks={d.completionTrend.weeks} label="Completed scheduled-job cycles per week, last four weeks including this week to date" />
        <WeekChart kind="load" title="Due in the next 8 weeks" weeks={d.dueLoad.weeks} label="Jobs due per week for the next 8 weeks" />
      </div>
    </div>
    <details className="static-alt" id="dash-static">
      <summary>View all jobs as a table</summary>
      <div className="static-body"><div className="table-wrap"><table>
        <caption>All dashboard jobs, in dashboard order, by discipline</caption>
        <thead><tr>{['Discipline', 'Job', 'Frequency', 'PIC', 'Progress', 'Status', 'Due'].map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>{d.lanes.flatMap((l) => l.rows.map((r) => (
          <tr key={r.job.id}><td>{l.discipline.name}</td><th scope="row"><Link to={`/fac/dashboard/jobs/${r.job.id}`}>{r.job.name}</Link></th><td>{r.job.frequency?.label ?? 'Not set'}</td><td>{r.job.pic?.name ?? 'Unassigned'}</td>
            <td>{r.progress.completed}/{r.progress.target} ({r.progress.percent} %)</td><td>{r.job.flags.includes('overdue') ? 'Overdue' : r.group === 'upToDate' ? 'Done, up to date' : STATUS_NAME[r.job.status]}</td><td>{dueLabel(r)}</td></tr>
        )))}</tbody>
      </table></div></div>
    </details>
  </section>;
}

function Sel({ id, label, value, any, options, onChange }: { id: string; label: string; value: string; any: string; options: Array<[string, string]>; onChange: (v: string) => void }) {
  return <div className="field"><label htmlFor={id}>{label}</label><SearchableSelect id={id} value={value} onChange={(e) => onChange(e.target.value)}><option value="">{any}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</SearchableSelect></div>;
}

function Ring({ pct, label }: { pct: number; label: string }) {
  const r = 15.5, c = 2 * Math.PI * r;
  return <svg className="ring completion-ring" viewBox="0 0 40 40" role="img" aria-label={label}><circle cx="20" cy="20" r={r} fill="none" strokeWidth="5" className="ring-bg" /><circle cx="20" cy="20" r={r} fill="none" strokeWidth="5" className="ring-fg" strokeDasharray={`${(c * pct / 100).toFixed(1)} ${c.toFixed(1)}`} transform="rotate(-90 20 20)" /><text x="20" y="24" textAnchor="middle" className="ring-t">{pct}%</text></svg>;
}

/** The server sends a due code (overdueDays, dueToday, dueThisWeek, dueInDays, none) and the days; the text is presentation. */
function dueLabel(r: DashboardRow): string {
  if (r.job.flags.includes('overdue') || r.due.label === 'overdueDays') return `Overdue ${r.due.days ?? r.job.currentCycle.daysOverdue ?? 0} d`;
  if (r.group === 'upToDate' || r.group === 'completedRecently') return r.due.dueOn ? `Next due ${fmtDate(r.due.dueOn).replace(/ \d{4}$/, '')}` : 'Up to date';
  if (r.due.label === 'dueToday') return 'Due today';
  if (r.due.label === 'dueThisWeek') return 'Due this week';
  if (r.due.label === 'dueInDays') return r.due.days !== null && r.due.days <= 13 ? `Due in ${r.due.days} d` : r.due.dueOn ? `Due ${fmtDate(r.due.dueOn).replace(/ \d{4}$/, '')}` : 'Due';
  return 'No due date';
}
function dueKind(r: DashboardRow): string {
  if (r.job.flags.includes('overdue')) return 'overdue';
  if (r.job.flags.includes('dueSoon')) return 'soon';
  return r.due.dueOn ? 'ok' : 'none';
}

/**
 * One lane row (prototype .frow): thumbnail or type icon, name and meta, status pill and due, progress or hold reason. Compact (the
 * static signed-in view, D-553): no thumbnail; the status pill on the title line and the due text on the meta line, so the card is short.
 */
function Row({ row: r, disc, copy, compact, tabIndex = 0 }: { row: DashboardRow; disc?: boolean; copy?: boolean; compact?: boolean; tabIndex?: number }) {
  const element = useRef<HTMLLIElement>(null); const previous = useRef(r.job.status);
  useEffect(() => { if (previous.current !== r.job.status && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) element.current?.animate?.([{ background: '#fff0bc' }, { background: '#fff' }], { duration: 2000 }); previous.current = r.job.status; }, [r.job.status]);
  const overdue = r.job.flags.includes('overdue');
  const pillKey = overdue ? 'overdue' : r.job.status;
  const meta = [r.job.type.name, r.job.frequency?.label ?? 'Frequency not set', r.job.pic?.name ?? 'Unassigned', r.job.mode ? MODE_LABEL[r.job.mode] : null].filter(Boolean).join(' · ');
  const complete = r.progress.target > 0 && r.progress.completed >= r.progress.target;
  const name = <span className="name" title={r.job.name}>{r.job.name}</span>;
  const metaText = <span className="meta" title={meta}>{meta}{disc ? <span className={`disc d-${r.job.discipline.code}`}>{r.job.discipline.name}</span> : null}</span>;
  const pill = <span className={`pill st-${pillKey}`}><Icon name={STATUS_ICON[pillKey] ?? 'dashed'} />{overdue ? 'Overdue' : r.group === 'upToDate' ? 'Done · up to date' : STATUS_NAME[r.job.status]}</span>;
  const due = <span className={`due due-${dueKind(r)}`}>{dueLabel(r)}</span>;
  const label = `${r.job.name}. ${meta}. ${overdue ? 'Overdue' : r.group === 'upToDate' ? 'Done, up to date' : STATUS_NAME[r.job.status]}, ${r.progress.completed} of ${r.progress.target} done, ${r.progress.percent} percent. ${dueLabel(r)}${r.job.holdReason ? `. On hold: ${r.job.holdReason}` : ''}.`;
  return (
    <li ref={element} className={`frow dashboard-job ${GROUP_CLASS[r.group] ?? ''}${compact ? ' is-compact' : ''}`} data-job={r.job.id} data-group={r.group}>
      <Link className="row-link" to={`/fac/dashboard/jobs/${r.job.id}`} aria-label={label} tabIndex={copy ? -1 : tabIndex}>
        {compact ? <span className="main">
          <span className="row-top">{name}{pill}</span>
          <span className="row-sub">{metaText}{due}</span>
          <ApprovalBadge target={`fac-job:${r.job.id}`} />
        </span> : <>
          <span className="thumb">{r.job.jobPicture ? <img src={photoSrc(r.job.jobPicture.thumbUrl)} alt="" loading="lazy" /> : <Icon name={r.job.type.code === 'inspection' ? 'inspect' : 'service'} />}</span>
          <span className="main">{name}{metaText}<ApprovalBadge target={`fac-job:${r.job.id}`} /></span>
          <span className="side">{pill}{due}</span>
        </>}
        <span className="row-progress">{r.job.holdReason && r.job.status === 'onHold' ? <span className="hold-reason" title={r.job.holdReason}>On hold: {r.job.holdReason}</span>
          : <span className={`prog${complete ? ' is-complete' : ''}`}><span className="bar" aria-hidden="true"><i style={{ width: `${Math.min(100, r.progress.percent)}%` }} /></span><span className="qty">{r.progress.completed}/{r.progress.target} · {r.progress.percent} %</span></span>}</span>
      </Link>
    </li>
  );
}

/** Lane geometry measured after each commit and resize (never per frame): row ids and tops in the list, loop period, visible height. */
export type LaneGeometry = { ids: string[]; tops: number[]; period: number; view: number };
export type LaneMotion = LaneGeometry & { offset: number; pageElapsed: number };

export function measureLane(view: HTMLElement, list: HTMLElement | null, copy: HTMLElement | null): LaneGeometry {
  if (!list) return { ids: [], tops: [], period: 0, view: view.clientHeight };
  const top = list.getBoundingClientRect().top;
  const rows = [...list.children].filter((n): n is HTMLElement => n instanceof HTMLElement && !!n.dataset.job);
  const copyTop = copy && copy.offsetParent ? copy.getBoundingClientRect().top : null;
  return { ids: rows.map(n => n.dataset.job!), tops: rows.map(n => n.getBoundingClientRect().top - top), period: copyTop !== null && copyTop > top ? copyTop - top : list.getBoundingClientRect().height, view: view.clientHeight };
}

/** Row i's height including the spacing to the next row (the last row ends at the loop period). */
const rowSpan = (g: LaneGeometry, i: number) => (g.tops[i + 1] ?? g.period) - g.tops[i]!;

/**
 * The row at the top edge of the visible window and the fraction of it above the edge, so a refresh keeps the same row in place and a
 * TV switch (taller rows) keeps it proportionally.
 */
export function laneAnchor(g: LaneGeometry, offset: number): { id: string; fraction: number } | null {
  let i = -1; for (let k = 0; k < g.tops.length && g.tops[k]! <= offset; k++) i = k;
  if (i < 0) return null; const span = rowSpan(g, i);
  return { id: g.ids[i]!, fraction: span > 0 ? Math.min(1, (offset - g.tops[i]!) / span) : 0 };
}

/** The offset that puts the anchored row back at the top edge, or null when that row is no longer listed. */
export function anchoredOffset(g: LaneGeometry, anchor: { id: string; fraction: number }): number | null {
  const i = g.ids.indexOf(anchor.id); return i < 0 ? null : g.tops[i]! + anchor.fraction * rowSpan(g, i);
}

/** Keeps the offset inside one loop period (moving lanes) or at 0 when the lane fits its view. */
export function normaliseOffset(offset: number, g: LaneGeometry): number {
  if (!(g.period > g.view) || !Number.isFinite(offset)) return 0;
  const wrapped = offset % g.period; return wrapped < 0 ? wrapped + g.period : wrapped;
}

/**
 * D-188 manual wheel movement of one lane in its own coordinates. Returns the new offset, or null when the wheel is not for the lane
 * (Ctrl/Meta zoom, horizontal, Static view, nothing to scroll, or a lane boundary) so the page scrolls instead. Pixel/line/page units are
 * normalised; reduced motion steps whole pages; in the loop seam (end of the list followed by the start of its copy) the wheel continues
 * through the loop instead of jumping back.
 */
export function wheelOffset(m: LaneMotion, e: { deltaX: number; deltaY: number; deltaMode: number; ctrlKey: boolean; metaKey: boolean }, reduced: boolean): number | null {
  if (e.ctrlKey || e.metaKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !(m.period > m.view)) return null;
  const max = m.period - m.view; let next: number;
  if (reduced) {
    const page = Math.floor(m.offset / m.view + 1e-6);
    next = e.deltaY > 0 ? (page + 1) * m.view : Math.max(0, (Math.ceil(m.offset / m.view - 1e-6) - 1) * m.view);
    if (next >= m.period) return null;
  } else {
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? m.view : 1);
    if (m.offset > max) { next = m.offset + delta; if (next >= m.period) next -= m.period; if (next < 0) next = 0; }
    else next = Math.max(0, Math.min(max, m.offset + delta));
  }
  return Math.abs(next - m.offset) < 0.01 ? null : next;
}

/** The ticker moves at 2.5 times the lane speed (UX_SPEC s18; prototype views-fac.js `sp * 2.5`). */
export const TICKER_SPEED_FACTOR = 2.5;

/**
 * Roving tab stop (UX_SPEC s18, prototype views-fac.js laneKey/tickKey): the index the focus moves to for a navigation key, or null when
 * the key is not one of the list's keys. Lanes use Up/Down, the ticker Left/Right; Home/End go to the first/last item; the ends clamp.
 */
export function rovingIndex(key: string, index: number, length: number, axis: 'vertical' | 'horizontal'): number | null {
  if (length < 1 || index < 0) return null;
  const next = key === (axis === 'vertical' ? 'ArrowDown' : 'ArrowRight') ? index + 1 : key === (axis === 'vertical' ? 'ArrowUp' : 'ArrowLeft') ? index - 1
    : key === 'Home' ? 0 : key === 'End' ? length - 1 : null;
  return next === null ? null : Math.max(0, Math.min(length - 1, next));
}

/** The roving item: the remembered key while it is still listed (a refresh keeps it), otherwise the first item. */
export const rovingKey = (keys: string[], remembered: string | null): string | null => (remembered !== null && keys.includes(remembered) ? remembered : keys[0] ?? null);

/** Ticker geometry measured after each commit and resize (never per frame): item keys and left edges in the list, loop period, view width. */
export function measureTicker(view: HTMLElement, list: HTMLElement | null): LaneGeometry {
  if (!list) return { ids: [], tops: [], period: 0, view: view.clientWidth };
  const left = list.getBoundingClientRect().left;
  const items = [...list.children].filter((n): n is HTMLElement => n instanceof HTMLElement && !!n.dataset.key);
  return { ids: items.map(n => n.dataset.key!), tops: items.map(n => n.getBoundingClientRect().left - left), period: list.getBoundingClientRect().width, view: view.clientWidth };
}

/**
 * Moving lane list, ported from the U1 prototype's `.lane-track` (Repair-U2b, FDB05): the track (the list plus an inert copy for a
 * seamless loop) moves with a compositor-only `translateY` at the configured speed. The lane viewport itself does not scroll while the
 * board moves, so a frame repaints nothing and reads no layout (the earlier per-frame `scrollTop` repainted and re-layerized each lane).
 * Reduced motion turns it into page flips; the pointer over this lane or keyboard focus inside it stops this lane only; Pause, motion=off
 * and phones stop it; the mouse wheel moves the hovered lane (D-188, also while paused); keyboard focus brings the focused row into view.
 * Keyboard (Repair-U2c F1, UX_SPEC s18, prototype laneKey/setRoving): one Tab stop per lane (the roving row; the lane viewport is not a
 * stop), Up/Down/Home/End move between rows; the roving row survives a refresh. Static view keeps native scrolling (no copy, no
 * transform) and keeps every row tabbable. A refresh or resize keeps the row at the top edge in place.
 */
function MovingLane({ rows, paused, reduced, staticView, speed, name, pageSeconds }: { rows: DashboardRow[]; paused: boolean; reduced: boolean; staticView: boolean; speed: number; name: string; pageSeconds: number }) {
  const view = useRef<HTMLDivElement>(null); const track = useRef<HTMLDivElement>(null); const list = useRef<HTMLOListElement>(null); const copy = useRef<HTMLOListElement>(null);
  const [hover, setHover] = useState(false); const [focusIn, setFocusIn] = useState(false);
  const [remembered, setRemembered] = useState<string | null>(null);
  const roving = rovingKey(rows.map(r => r.job.id), remembered);
  const state = useRef({ paused, reduced, staticView, speed, pageSeconds });
  const motion = useRef<LaneMotion>({ ids: [], tops: [], period: 0, view: 0, offset: 0, pageElapsed: 0 });
  const wasStatic = useRef(staticView);
  useLayoutEffect(() => { state.current = { paused: paused || hover || focusIn, reduced, staticView, speed, pageSeconds }; });

  /** Writes the offset to the track (compositor only) and shows the loop copy only when the lane overflows its view. */
  const paint = useRef(() => {
    const el = view.current, tr = track.current, m = motion.current; if (!el || !tr) return;
    if (state.current.staticView) { tr.style.transform = ''; return; }
    tr.style.transform = m.offset ? `translateY(${(-m.offset).toFixed(2)}px)` : '';
    const fits = !(m.period > m.view); if ((el.dataset.fits === '1') !== fits) { if (fits) el.dataset.fits = '1'; else delete el.dataset.fits; }
  });
  /** Re-measures after a commit or resize and keeps the anchored row at the same place. */
  const remeasure = useRef(() => {
    const el = view.current; if (!el) return; const m = motion.current;
    const anchor = state.current.staticView ? null : laneAnchor(m, m.offset);
    Object.assign(m, measureLane(el, list.current, copy.current));
    const kept = anchor ? anchoredOffset(m, anchor) : null; if (kept !== null) m.offset = kept;
    m.offset = normaliseOffset(m.offset, m); paint.current();
  });

  useLayoutEffect(() => {
    const el = view.current; if (!el) return; const m = motion.current;
    if (staticView && !wasStatic.current) { el.scrollTop = m.offset; paint.current(); }
    else if (!staticView && wasStatic.current) { m.offset = el.scrollTop; el.scrollTop = 0; }
    wasStatic.current = staticView;
    if (!staticView) remeasure.current(); else Object.assign(m, measureLane(el, list.current, copy.current));
  }, [rows, staticView]);

  useEffect(() => {
    const el = view.current; if (!el) return;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => remeasure.current()) : null;
    ro?.observe(el); if (list.current) ro?.observe(list.current);
    // Native non-passive listener: a wheel the lane uses must not also scroll the page (D-188); at a boundary the page scrolls.
    const wheel = (e: WheelEvent) => { const s = state.current; if (s.staticView) return; const next = wheelOffset(motion.current, e, s.reduced); if (next === null) return; e.preventDefault(); motion.current.offset = next; motion.current.pageElapsed = 0; paint.current(); };
    // The browser may scroll the viewport itself (focus, find in page); fold that into the track offset so nothing jumps.
    const scroll = () => { const s = state.current; if (s.staticView || !el.scrollTop) return; const m = motion.current; m.offset = normaliseOffset(m.offset + el.scrollTop, m); el.scrollTop = 0; paint.current(); };
    el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('scroll', scroll);
    let frame = 0, before = 0;
    function tick(now: number) {
      frame = requestAnimationFrame(tick);
      const delta = before ? Math.min(now - before, 100) : 0; before = now;
      const s = state.current, m = motion.current;
      if (s.paused || s.staticView || document.hidden || !(m.period > m.view)) return;
      if (s.reduced) { m.pageElapsed += delta; if (m.pageElapsed >= s.pageSeconds * 1000) { m.pageElapsed = 0; m.offset = m.offset + m.view >= m.period ? 0 : m.offset + m.view; paint.current(); } }
      else { m.offset += s.speed * delta / 1000; if (m.offset >= m.period) m.offset -= m.period; paint.current(); }
    }
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); ro?.disconnect(); el.removeEventListener('wheel', wheel); el.removeEventListener('scroll', scroll); };
  }, []);

  /** Keyboard focus on a row brings it fully into the visible window (the transformed track cannot be scrolled to by the browser). */
  const focusRow = (target: EventTarget) => {
    const li = target instanceof Element ? target.closest<HTMLElement>('[data-job]') : null; if (!li || !list.current?.contains(li) || state.current.staticView) return;
    const m = motion.current; const i = m.ids.indexOf(li.dataset.job ?? ''); if (i < 0) return;
    const top = m.tops[i]!, bottom = top + rowSpan(m, i);
    if (top < m.offset) m.offset = top; else if (bottom > m.offset + m.view) m.offset = Math.max(0, Math.min(top, bottom - m.view));
    else return;
    paint.current();
  };
  /** Up/Down/Home/End move the focus between the lane's rows and make the focused row the lane's one Tab stop. */
  const onKey = (e: ReactKeyboardEvent<HTMLOListElement>) => {
    const links = [...(list.current?.querySelectorAll<HTMLAnchorElement>(':scope > li > .row-link') ?? [])];
    const to = rovingIndex(e.key, links.indexOf(document.activeElement as HTMLAnchorElement), links.length, 'vertical');
    if (to === null) return;
    e.preventDefault();
    const link = links[to]!; setRemembered(link.closest<HTMLElement>('[data-job]')?.dataset.job ?? null);
    // Moving lanes reveal the row through the track offset (focusRow); Static view lets the browser scroll the native viewport.
    link.focus(state.current.staticView ? undefined : { preventScroll: true });
  };
  const onFocus = (e: ReactFocusEvent<HTMLDivElement>) => {
    setFocusIn(true);
    const id = e.target instanceof Element && list.current?.contains(e.target) ? e.target.closest<HTMLElement>('[data-job]')?.dataset.job : undefined;
    if (id) setRemembered(id);
    focusRow(e.target);
  };
  return (
    <div ref={view} className={`lane-view lane-viewport${staticView ? ' lane-static' : ''}`} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onFocus={onFocus} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocusIn(false); }}>
      <div ref={track} className="lane-track">
        <ol ref={list} className="lane-list" aria-label={`${name} jobs in dashboard order`} onKeyDown={onKey}>{rows.length ? rows.map(r => <Row key={r.job.id} row={r} compact={staticView} tabIndex={staticView || r.job.id === roving ? 0 : -1} />) : <li className="lane-empty">No shown jobs match these filters.</li>}</ol>
        {!staticView && rows.length ? <ol ref={copy} className="lane-list dup lane-duplicate" aria-hidden="true" role="presentation" inert>{rows.map(r => <Row key={r.job.id} row={r} copy />)}</ol> : null}
      </div>
    </div>
  );
}

const TICKER_KIND: Record<string, string> = { completed: 'completed', progress: '', hold: 'put on hold', release: 'released from hold' };
type TickerItem = DashboardData['ticker'][number];
const tickerKey = (t: TickerItem) => `${t.utc}|${t.job.id}|${t.kind}`;
/** One accessible name per update (Repair-U2c F2; prototype patchTicker): "06:12 Who, Job, +3, completed". */
export function tickerLabel(t: TickerItem): string {
  const what = [t.quantity !== null ? `+${t.quantity}` : null, TICKER_KIND[t.kind] || null].filter(Boolean).join(', ');
  return `${fmtTime(t.utc).slice(0, 5)} ${t.who}, ${t.job.name}${what ? `, ${what}` : ''}`;
}

/**
 * Live ticker (SOW V2 5.5 item 3; UX_SPEC s18; prototype views-fac.js patchTicker/paintTicker/tickKey): time, who, job, +quantity and
 * completion. Repair-U2c F2: the track moves with a compositor-only translateX from the same kind of rAF clock as the lanes, at 2.5 times the
 * Admin lane speed; the pointer over the ticker or focus inside it stops only the ticker, Pause freezes it in place (no jump back) and
 * resume continues from there; the loop copy is shown only when the updates overflow the ticker, so a short list shows each update once;
 * each link has one accessible name. Keyboard: one Tab stop (the roving update), Left/Right/Home/End inside. Static view, reduced motion
 * and phones show the list without movement. New updates keep the item at the left edge in place and are highlighted briefly.
 */
function Ticker({ items, paused, still, speed }: { items: TickerItem[]; paused: boolean; still: boolean; speed: number }) {
  const view = useRef<HTMLDivElement>(null); const track = useRef<HTMLDivElement>(null); const list = useRef<HTMLOListElement>(null);
  const [hover, setHover] = useState(false); const [focusIn, setFocusIn] = useState(false);
  const [remembered, setRemembered] = useState<string | null>(null);
  const roving = rovingKey(items.map(tickerKey), remembered);
  const state = useRef({ stopped: paused, still, speed });
  const motion = useRef<LaneMotion>({ ids: [], tops: [], period: 0, view: 0, offset: 0, pageElapsed: 0 });
  useLayoutEffect(() => { state.current = { stopped: paused || hover || focusIn, still, speed }; });
  const seen = useRef<Set<string> | null>(null);
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    const keys = new Set(items.map(tickerKey)); const previous = seen.current; seen.current = keys;
    if (!previous) return; const added = new Set([...keys].filter(k => !previous.has(k))); if (!added.size) return;
    const show = window.setTimeout(() => setFresh(added), 0); const clear = window.setTimeout(() => setFresh(new Set()), 4000);
    return () => { clearTimeout(show); clearTimeout(clear); };
  }, [items]);

  /** Writes the offset (compositor only); the loop copy is shown only while the updates overflow the ticker. */
  const paint = useRef(() => {
    const el = view.current, tr = track.current, m = motion.current; if (!el || !tr) return;
    const moving = !state.current.still && m.period > m.view;
    tr.style.transform = moving && m.offset ? `translateX(${(-m.offset).toFixed(2)}px)` : '';
    if ((el.dataset.fits === '1') !== !moving) { if (moving) delete el.dataset.fits; else el.dataset.fits = '1'; }
  });
  const remeasure = useRef(() => {
    const el = view.current; if (!el) return; const m = motion.current;
    const anchor = laneAnchor(m, m.offset);
    Object.assign(m, measureTicker(el, list.current));
    const kept = anchor ? anchoredOffset(m, anchor) : null; if (kept !== null) m.offset = kept;
    m.offset = normaliseOffset(m.offset, m); paint.current();
  });
  useLayoutEffect(() => { remeasure.current(); }, [items, still]);
  const hasItems = items.length > 0; // the window (and its listeners) exists only while there are updates
  useEffect(() => {
    const el = view.current; if (!el) return;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => remeasure.current()) : null;
    ro?.observe(el); if (list.current) ro?.observe(list.current);
    // The browser may scroll the window itself (focus, find in page); fold that into the track offset so nothing jumps.
    const scroll = () => { if (state.current.still || !el.scrollLeft) return; const m = motion.current; m.offset = normaliseOffset(m.offset + el.scrollLeft, m); el.scrollLeft = 0; paint.current(); };
    el.addEventListener('scroll', scroll);
    let frame = 0, before = 0;
    function tick(now: number) {
      frame = requestAnimationFrame(tick);
      const delta = before ? Math.min(now - before, 100) : 0; before = now;
      const s = state.current, m = motion.current;
      if (s.stopped || s.still || document.hidden || !(m.period > m.view)) return;
      m.offset += s.speed * delta / 1000; if (m.offset >= m.period) m.offset -= m.period; paint.current();
    }
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); ro?.disconnect(); el.removeEventListener('scroll', scroll); };
  }, [hasItems]);

  /** Focus on an update brings it fully into the visible window (the transformed track cannot be scrolled to by the browser). */
  const reveal = (target: EventTarget) => {
    const li = target instanceof Element ? target.closest<HTMLElement>('[data-key]') : null; if (!li || !list.current?.contains(li) || state.current.still) return;
    const m = motion.current; const i = m.ids.indexOf(li.dataset.key ?? ''); if (i < 0 || !(m.period > m.view)) return;
    const left = m.tops[i]!, right = left + ((m.tops[i + 1] ?? m.period) - left);
    if (left < m.offset) m.offset = left; else if (right > m.offset + m.view) m.offset = Math.max(0, Math.min(left, right - m.view)); else return;
    paint.current();
  };
  const onKey = (e: ReactKeyboardEvent<HTMLOListElement>) => {
    const links = [...(list.current?.querySelectorAll<HTMLAnchorElement>(':scope > li > .tick-link') ?? [])];
    const to = rovingIndex(e.key, links.indexOf(document.activeElement as HTMLAnchorElement), links.length, 'horizontal');
    if (to === null) return;
    e.preventDefault();
    const link = links[to]!; setRemembered(link.closest<HTMLElement>('[data-key]')?.dataset.key ?? null);
    link.focus(state.current.still ? undefined : { preventScroll: true });
  };
  const item = (t: TickerItem, copy: boolean) => {
    const k = tickerKey(t), done = t.kind === 'completed';
    return (
      <li key={k} data-key={copy ? undefined : k} className={`tick${fresh.has(k) ? ' glow ticker-new' : ''}`}>
        <Link className={`tick-link ticker-item${done ? ' done' : ''}`} to={`/fac/dashboard/jobs/${t.job.id}`} aria-label={tickerLabel(t)} tabIndex={copy || k !== roving ? -1 : 0}>
          <span className="tk-t">{fmtTime(t.utc).slice(0, 5)}</span><span className="tk-w">{t.who}</span>
          <span className="tk-j" title={t.job.name}>{t.job.name}</span>
          <span className={`tk-q${done ? ' done' : ''}`}>{done ? <Icon name="check-circle" /> : null}{t.quantity !== null ? `+${t.quantity}` : ''}{TICKER_KIND[t.kind] ? `${t.quantity !== null ? ' · ' : ''}${TICKER_KIND[t.kind]}` : ''}</span>
        </Link>
      </li>
    );
  };
  return (
    <section className="ticker dashboard-ticker" aria-label="Live ticker: latest progress updates">
      <span className="live-badge"><Icon name="sync" />Latest updates</span>
      {!items.length ? <p className="small" style={{ margin: 0 }}>No updates in the last 7 days.</p> : (
        <div ref={view} className="tick-view ticker-window" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
          onFocus={(e) => { setFocusIn(true); const k = e.target instanceof Element && list.current?.contains(e.target) ? e.target.closest<HTMLElement>('[data-key]')?.dataset.key : undefined; if (k) setRemembered(k); reveal(e.target); }}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocusIn(false); }}>
          <div ref={track} className="tick-track ticker-track">
            <ol ref={list} className="tick-list ticker-copy" aria-label="Latest progress updates" onKeyDown={onKey}>{items.map(t => item(t, false))}</ol>
            <ol className="tick-list dup ticker-copy ticker-duplicate" aria-hidden="true" role="presentation" inert>{items.map(t => item(t, true))}</ol>
          </div>
        </div>
      )}
    </section>
  );
}

/** Latest proof carousel: rotates every 8 s; Pause (board or carousel), reduced motion, and the pointer or focus on the card stop it. */
function ProofCarousel({ proof, paused }: { proof: DashboardData['latestProof']; paused: boolean }) {
  const [index, setIndex] = useState(0); const [stop, setStop] = useState(false); const [hover, setHover] = useState(false); const [focusIn, setFocusIn] = useState(false);
  useEffect(() => { if (paused || stop || hover || focusIn || proof.length < 2) return; const timer = window.setInterval(() => setIndex(i => (i + 1) % proof.length), 8000); return () => clearInterval(timer); }, [paused, stop, hover, focusIn, proof.length]);
  const p = proof.length ? proof[index % proof.length] : null;
  return (
    <section className="proof proof-carousel" aria-roledescription="carousel" aria-label="Latest proof: newest completion photos" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onFocus={() => setFocusIn(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setFocusIn(false); }}>
      <h2>Latest proof</h2>
      <figure className="proof-fig">
        {p ? <img className="proof-img" src={photoSrc(p.thumbUrl)} alt={`Completion photo for ${p.job.name}`} /> : <div className="proof-img" />}
        <div className="proof-ctl">
          <button type="button" className="btn-sm" aria-label="Previous photo" disabled={proof.length < 2} onClick={() => setIndex(i => (i + proof.length - 1) % proof.length)}><Icon name="arrow-r" className="flip" /></button>
          <button type="button" className="btn-sm" aria-pressed={stop} aria-label={stop ? 'Resume the photo rotation' : 'Pause the photo rotation'} onClick={() => setStop(!stop)}><Icon name={stop ? 'play' : 'pause'} /></button>
          <button type="button" className="btn-sm" aria-label="Next photo" disabled={proof.length < 2} onClick={() => setIndex(i => (i + 1) % proof.length)}><Icon name="arrow-r" /></button>
          <span className="proof-n small muted" aria-live="off">{p ? `Photo ${index % proof.length + 1} of ${proof.length}` : ''}</span>
        </div>
        <figcaption className="proof-cap">{p ? <><Link to={`/fac/dashboard/jobs/${p.job.id}`}>{p.job.name}</Link> · {fmtDate(p.workDate)} · {p.who}</> : 'No completion photos yet.'}</figcaption>
      </figure>
    </section>
  );
}

/** Stacked weekly bar chart drawn in measured CSS pixels so it fills the card without stretching text (U1-C57). */
function WeekChart({ kind, title, tip, weeks, label }: { kind: 'load' | 'trend'; title: string; tip?: string; weeks: Array<{ weekStart: string; byDiscipline: Record<string, number> }>; label: string }) {
  const svg = useRef<SVGSVGElement>(null); const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = svg.current; if (!el) return;
    const measure = () => setSize((s) => (s.w === Math.floor(el.clientWidth) && s.h === Math.floor(el.clientHeight) ? s : { w: Math.floor(el.clientWidth), h: Math.floor(el.clientHeight) }));
    measure(); const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null; ro?.observe(el); return () => ro?.disconnect();
  }, []);
  const total = (w: { byDiscipline: Record<string, number> }) => LANES.reduce((a, [d]) => a + (w.byDiscipline[d] ?? 0), 0);
  const W = size.w, H = size.h; const bars: ReactNode[] = [];
  if (W > 0 && H > 0 && weeks.length) {
    const slot = W / weeks.length, bw = Math.min(72, slot * 0.65), base = H - 18, plotH = Math.max(1, H - 36);
    const max = Math.max(1, ...weeks.map(total));
    weeks.forEach((w, i) => {
      const cx = slot * (i + 0.5); let y = base;
      LANES.forEach(([d, name]) => {
        const n = w.byDiscipline[d] ?? 0; if (!n) return;
        const ht = n / max * plotH; y -= ht;
        bars.push(<rect key={`${i}-${d}`} x={cx - bw / 2} y={y} width={bw} height={ht} className={`lb d-${d} load-${d}`} data-d={d}><title>{fmtDate(w.weekStart)} · {name}: {n}</title></rect>);
        if (ht >= 14) bars.push(<text key={`${i}-${d}-t`} x={cx} y={y + ht / 2 + 3.5} textAnchor="middle" className="lb-t">{name[0]}{n}</text>);
      });
      bars.push(<text key={`${i}-tot`} x={cx} y={base - total(w) / max * plotH - 4} className="lb-total">{total(w)}</text>, <text key={`${i}-wk`} x={cx} y={H - 3} textAnchor="middle" className="lb-wk">{fmtDate(w.weekStart).replace(/ \d{4}$/, '')}</text>);
    });
  }
  return (
    <section className={`${kind} load-chart-card`} aria-labelledby={`${kind}-h`}>
      <h2 id={`${kind}-h`} title={tip}>{title}</h2>
      <div className={`${kind}-chart load-chart`}>
        <svg ref={svg} className={`${kind}-svg weekly-chart week-bars`} viewBox={`0 0 ${Math.max(1, W)} ${Math.max(1, H)}`} role="img" aria-label={`${label}, ${weeks.reduce((s, w) => s + total(w), 0)} in total, stacked by discipline`}>{bars}</svg>
        <div className="load-legend">{LANES.map(([c, name]) => <span key={c}><i className={`sw-d d-${c}`} />{name[0]} {name}</span>)}</div>
        <div className="sr-only"><table><caption>{label}</caption><thead><tr>{['Week starting', 'Electrical', 'Mechanical', 'Civil'].map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
          <tbody>{weeks.map((w) => <tr key={w.weekStart}><th scope="row">{w.weekStart}</th>{LANES.map(([d]) => <td key={d}>{w.byDiscipline[d] ?? 0}</td>)}</tr>)}</tbody></table></div>
      </div>
    </section>
  );
}
