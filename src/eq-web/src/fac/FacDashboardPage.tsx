import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Field, Pill, colombo } from '../admin/common';
import { ErrorState, LoadingState } from '../app/states';
import { useWork, useWorkSession } from '../jobs/common';
import { Freshness, useReducedMotion } from '../fleet/common';
import { FAC_KEY, MODE_LABEL, Progress, StatusTag, photoSrc, useFacLists } from './common';
import type { DashboardData, DashboardRow } from './dashboardTypes';

const GROUPS: Record<string, string> = { overdue: 'Overdue', onHold: 'On hold', inProgress: 'In progress', dueSoon: 'Due soon', pending: 'Pending', completedRecently: 'Completed recently', upToDate: 'Done, up to date' };
const GROUP_ORDER = Object.keys(GROUPS);
function usePhone() { const [phone, setPhone] = useState(() => window.matchMedia?.('(max-width: 680px)').matches ?? false); useEffect(() => { const mq = window.matchMedia?.('(max-width: 680px)'); if (!mq) return; const change = () => setPhone(mq.matches); mq.addEventListener('change', change); return () => mq.removeEventListener('change', change); }, []); return phone; }

export function FacDashboardPage() {
  const work = useWork(); const session = useWorkSession(); const lists = useFacLists(); const [params, setParams] = useSearchParams(); const reduced = useReducedMotion(); const phone = usePhone();
  const [paused, setPaused] = useState(false); const [interacting, setInteracting] = useState(false);
  const tv = params.get('tv') === '1', staticView = params.get('display') === 'static', off = params.get('motion') === 'off';
  const filters = new URLSearchParams(); for (const k of ['discipline', 'type', 'mode', 'pic', 'focus', 'q']) if (params.get(k)) filters.set(k, params.get(k)!);
  const data = useQuery({ queryKey: [...FAC_KEY, 'dashboard', filters.toString()], queryFn: ({ signal }) => work!.get<DashboardData>(`/fac/dashboard${filters.size ? `?${filters}` : ''}`, signal), enabled: !!work, retry: false, placeholderData: keepPreviousData, refetchInterval: (query) => (query.state.data?.settings.refreshSeconds ?? session.settings.facDashboardRefreshSeconds ?? 60) * 1000 });
  useEffect(() => { if (tv) document.body.classList.add('dashboard-tv'); return () => document.body.classList.remove('dashboard-tv'); }, [tv]);
  useEffect(() => { if (!tv) return; const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && !document.querySelector('dialog[open]')) void toggleTv(); }; window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key); });
  function change(key: string, value: string) { const next = new URLSearchParams(params); if (value) next.set(key, value); else next.delete(key); setParams(next); }
  async function toggleTv() { change('tv', tv ? '' : '1'); try { if (!tv && !document.fullscreenElement) await document.documentElement.requestFullscreen?.(); else if (tv && document.fullscreenElement) await document.exitFullscreen?.(); } catch { /* The signed-in expanded layout remains available when fullscreen is unavailable. */ } }
  const stopped = paused || interacting || off || staticView || phone;
  if (!work) return <section className="page"><h1>FAC Dashboard</h1><p className="placeholder">FAC Dashboard needs the EQ host and its database.</p></section>;
  if (!data.data) return data.isError ? <ErrorState error={data.error} onRetry={() => void data.refetch()} /> : <LoadingState label="Loading FAC Dashboard" />;
  const d = data.data;
  const cards = [['Active jobs', d.kpis.totalActive, ''], ['In progress', d.kpis.inProgress, 'inProgress'], ['On hold', d.kpis.onHold, 'onHold'], ['Overdue', d.kpis.overdue, 'overdue'], [`Due in ${d.settings.dueSoonDays} days`, d.kpis.dueSoon, 'dueSoon'], ['On time · 30 days', d.kpis.onTimePercent30d === null ? '—' : `${d.kpis.onTimePercent30d}%`, 'ratio'], ["Today's checks", `${d.kpis.todaysChecks.done}/${d.kpis.todaysChecks.total}`, 'checks']] as const;
  const combined = d.lanes.flatMap(l => l.rows).sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group) || (b.job.currentCycle.daysOverdue ?? 0) - (a.job.currentCycle.daysOverdue ?? 0) || (a.due.dueOn ?? '9999').localeCompare(b.due.dueOn ?? '9999') || a.job.name.localeCompare(b.job.name));
  return <section className={`page fac-dashboard ${stopped ? 'motion-paused' : ''} ${staticView ? 'dashboard-static' : ''}`} aria-labelledby="page-title">
    <div className="view-heading"><div><h1 id="page-title">FAC Dashboard</h1><p className="muted small">Facility maintenance · {d.businessDate} · {session.roles.includes('eq-maintenance:management') ? 'Management · read-only' : 'Current facility work'}</p></div><div className="admin-actions"><button className="btn" aria-pressed={paused} onClick={() => setPaused(!paused)}>{paused ? 'Resume' : 'Pause'}</button><button className="btn" aria-pressed={staticView} onClick={() => change('display', staticView ? '' : 'static')}>{staticView ? 'Moving board' : 'Static accessible list'}</button><button className="btn" aria-pressed={tv} onClick={() => void toggleTv()}>{tv ? 'Exit TV mode' : 'TV mode'}</button></div></div>
    <div className="kpi-strip fac-kpis">{cards.map(([label, value, focus]) => <button key={label} className={`kpi ${params.get('focus') === focus ? 'selected' : ''}`} disabled={focus === 'ratio' || focus === 'checks'} onClick={() => change('focus', focus)}><span>{label}</span><strong>{value}</strong>{focus === 'ratio' ? <small>{d.kpis.onTimeBasis.onTime}/{d.kpis.onTimeBasis.total} eligible rolling cycles</small> : null}</button>)}</div>
    <div className="admin-toolbar dashboard-filters"><Field label="Discipline"><select value={params.get('discipline') ?? ''} onChange={e => change('discipline', e.target.value)}><option value="">All disciplines</option>{lists.data?.disciplines.map(v => <option key={v.code} value={v.code}>{v.name}</option>)}</select></Field><Field label="Inspection / Service"><select value={params.get('type') ?? ''} onChange={e => change('type', e.target.value)}><option value="">All types</option>{lists.data?.types.map(v => <option key={v.code} value={v.code}>{v.name}</option>)}</select></Field><Field label="In-house / Outsource"><select value={params.get('mode') ?? ''} onChange={e => change('mode', e.target.value)}><option value="">All modes</option><option value="inHouse">In-house</option><option value="outsource">Outsource</option><option value="none">Not set</option></select></Field><Field label="PIC"><select value={params.get('pic') ?? ''} onChange={e => change('pic', e.target.value)}><option value="">All PICs</option><option value="none">Unassigned</option>{lists.data?.picUsers.map(p => <option key={p.profileId} value={p.profileId}>{p.displayName}</option>)}{lists.data?.picNames.map(p => <option key={p.token} value={p.token}>{p.name}</option>)}</select></Field><Field label="Search jobs"><input type="search" value={params.get('q') ?? ''} onChange={e => change('q', e.target.value)} /></Field>{params.get('focus') ? <button className="btn" onClick={() => change('focus', '')}>Clear {GROUPS[params.get('focus')!] ?? params.get('focus')} filter</button> : null}</div>
    <Freshness updated={data.dataUpdatedAt} stale={data.isError} fetching={data.isFetching} refresh={() => void data.refetch()} />
    {reduced && !staticView && !phone && !off ? <p className="small muted">Reduced motion: pages change every 8 seconds. Pause stops page changes.</p> : null}
    <div className="dashboard-motion" onMouseEnter={() => setInteracting(true)} onMouseLeave={() => setInteracting(false)} onFocusCapture={() => setInteracting(true)} onBlurCapture={e => { if (!e.currentTarget.contains(e.relatedTarget)) setInteracting(false); }}>
      {phone ? <section aria-label="All facility jobs" className="dashboard-combined">{combined.length ? combined.map(r => <DashboardJob key={r.job.id} row={r} changed={false} />) : <p className="placeholder">No shown jobs match these filters.</p>}</section> : <div className="discipline-lanes">{d.lanes.map(l => <section key={l.discipline.code} className={`discipline-lane lane-${l.discipline.code}`} aria-label={`${l.discipline.name} maintenance`}><header><h2>{l.discipline.name}</h2><span className="completion-ring" role="img" aria-label={`${l.counts.completed} of ${l.counts.active} completed, ${l.completionPercent ?? 'no'} percent`} style={{ background: `conic-gradient(var(--lane-color) ${(l.completionPercent ?? 0) * 3.6}deg, #e4ebf0 0)` }}><span>{l.completionPercent === null ? '—' : `${l.completionPercent}%`}</span></span><small>{l.counts.active} active</small></header><MovingLane rows={l.rows} paused={stopped} reduced={reduced} staticView={staticView} speed={d.settings.scrollPixelsPerSecond} /></section>)}</div>}
      <Ticker items={d.ticker} stopped={stopped || reduced} />
      <div className="dashboard-bottom"><ProofCarousel proof={d.latestProof} paused={stopped || reduced} /><LoadChart title="Due load · next 8 weeks" weeks={d.dueLoad.weeks} /><LoadChart title="Completion trend · 4 weeks" weeks={d.completionTrend.weeks} /></div>
    </div>
    <p className="small muted">Due load excludes Daily / Weekly checks and overdue work. Completion trend counts scheduled cycles once; the current week is through today. Shown jobs and population filters apply throughout.</p>
  </section>;
}

function MovingLane({ rows, paused, reduced, staticView, speed }: { rows: DashboardRow[]; paused: boolean; reduced: boolean; staticView: boolean; speed: number }) {
  const ref = useRef<HTMLDivElement>(null); const state = useRef({ paused, reduced, staticView, speed }); const anchor = useRef<{ id: string; offset: number } | null>(null);
  useLayoutEffect(() => { state.current = { paused, reduced, staticView, speed }; });
  useLayoutEffect(() => {
    const element = ref.current;
    if (element && anchor.current && !staticView) { const node = [...element.querySelectorAll<HTMLElement>('[data-job]')].find(n => n.dataset.job === anchor.current!.id); if (node) element.scrollTop = node.offsetTop - element.offsetTop + anchor.current.offset; }
  }, [rows, staticView]);
  useEffect(() => {
    let frame = 0, before = 0, pageElapsed = 0, position = 0, lastApplied = -1;
    function tick(now: number) {
      const el = ref.current; const delta = before ? Math.min(now - before, 100) : 0; before = now;
      if (el && !state.current.paused && !state.current.staticView && !document.hidden) {
        if (Math.abs(el.scrollTop - lastApplied) > 1) position = el.scrollTop;
        const half = el.firstElementChild?.getBoundingClientRect().height ?? 0;
        if (state.current.reduced) { pageElapsed += delta; if (pageElapsed >= 8000) { el.scrollTop = el.scrollTop + el.clientHeight >= half ? 0 : el.scrollTop + el.clientHeight; pageElapsed = 0; } }
        else if (half > el.clientHeight) { position += state.current.speed * delta / 1000; if (position >= half) position -= half; el.scrollTop = position; }
        lastApplied = el.scrollTop;
      }
      if (el) { const node = [...el.querySelectorAll<HTMLElement>('[data-job]')].find(n => n.offsetTop - el.offsetTop + n.offsetHeight > el.scrollTop); if (node) anchor.current = { id: node.dataset.job!, offset: el.scrollTop - (node.offsetTop - el.offsetTop) }; }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick); return () => cancelAnimationFrame(frame);
  }, []);
  return <div ref={ref} className={`lane-viewport ${staticView ? 'lane-static' : ''}`} tabIndex={0} aria-label="Scrollable job list"><div className="lane-copy">{rows.length ? rows.map(r => <DashboardJob key={r.job.id} row={r} changed={false} />) : <p className="lane-empty">No shown jobs match these filters.</p>}</div>{!staticView ? <div className="lane-copy lane-duplicate" aria-hidden="true" inert>{rows.map(r => <DashboardJob key={r.job.id} row={r} changed={false} />)}</div> : null}</div>;
}
function DashboardJob({ row: r, changed }: { row: DashboardRow; changed: boolean }) {
  const element = useRef<HTMLElement>(null); const previous = useRef(r.job.status);
  useEffect(() => { if (previous.current !== r.job.status && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) element.current?.animate?.([{ background: '#fff0bc' }, { background: '#fff' }], { duration: 2000 }); previous.current = r.job.status; }, [r.job.status]);
  return <article ref={element} className={`dashboard-job ${changed ? 'status-changed' : ''}`} data-job={r.job.id} data-group={r.group}><div className="dashboard-job-top"><Link to={`/fac/dashboard/jobs/${r.job.id}`}>{r.job.name}</Link>{r.job.jobPicture ? <img src={photoSrc(r.job.jobPicture.thumbUrl)} alt="" loading="lazy" width="44" height="44" /> : null}</div><div className="small muted">{r.job.type.name} · {r.job.frequency?.label ?? 'Frequency not set'}</div><StatusTag job={r.job} />{r.group === 'upToDate' ? <Pill tone="ok">Done, up to date</Pill> : null}<Progress job={r.job} /><div className="small">{r.due.dueOn ? `Next due ${r.due.dueOn}${r.due.label === 'dueInDays' && r.due.days !== null ? ` · Due in ${r.due.days} d` : ''}` : 'No due date'} · {r.job.pic?.name ?? 'PIC unassigned'} · {r.job.mode ? MODE_LABEL[r.job.mode] : 'Mode not set'}</div></article>;
}
const TICKER_KIND: Record<string, string> = { completed: 'completed', progress: '', hold: 'put on hold', release: 'released from hold' };
/** Live ticker (SOW V2 5.5 item 3): time, who, +quantity, job and completion; entries new since the previous refresh are highlighted briefly. */
function Ticker({ items, stopped }: { items: DashboardData['ticker']; stopped: boolean }) {
  const seen = useRef<Set<string> | null>(null); const key = (t: DashboardData['ticker'][number]) => `${t.utc}|${t.job.id}|${t.kind}`;
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    const keys = new Set(items.map(key)); const previous = seen.current; seen.current = keys;
    if (!previous) return; const added = new Set([...keys].filter(k => !previous.has(k))); if (!added.size) return;
    const show = window.setTimeout(() => setFresh(added), 0); const clear = window.setTimeout(() => setFresh(new Set()), 4000);
    return () => { clearTimeout(show); clearTimeout(clear); };
  }, [items]);
  return <section className="dashboard-ticker" aria-label="Latest facility updates"><h2>Latest updates</h2>{!items.length ? <p className="small muted">No updates in the last 7 days.</p> : <div className="ticker-window"><div className="ticker-track" style={{ animation: stopped ? 'none' : undefined }}>{[0, 1].map(copy => <div key={copy} className="ticker-copy" aria-hidden={copy === 1} inert={copy === 1}>{items.map((t, i) => <Link key={`${t.utc}:${i}`} to={`/fac/dashboard/jobs/${t.job.id}`} className={`ticker-item ${fresh.has(key(t)) ? 'ticker-new' : ''}`}>{colombo(t.utc).slice(11, 16)} · {t.who}{t.quantity !== null ? ` +${t.quantity}` : ''} · {t.job.name}{TICKER_KIND[t.kind] ? ` · ${TICKER_KIND[t.kind]}` : TICKER_KIND[t.kind] === undefined ? ` · ${t.kind}` : ''}</Link>)}</div>)}</div></div>}</section>;
}
function ProofCarousel({ proof, paused }: { proof: DashboardData['latestProof']; paused: boolean }) {
  const [index, setIndex] = useState(0);
  useEffect(() => { if (paused || proof.length < 2) return; const timer = window.setInterval(() => setIndex(i => (i + 1) % proof.length), 8000); return () => clearInterval(timer); }, [paused, proof.length]);
  const p = proof.length ? proof[index % proof.length] : null;
  return <section className="proof-carousel"><h2>Latest proof</h2>{p ? <><Link to={`/fac/dashboard/jobs/${p.job.id}`}><img src={photoSrc(p.thumbUrl)} alt={`Completion proof for ${p.job.name}`} width="320" height="160" /></Link><p className="small"><strong>{p.job.name}</strong><br />{p.workDate} · {p.who}</p><div className="admin-actions"><button className="btn btn-small" onClick={() => setIndex(i => (i + proof.length - 1) % proof.length)}>Previous proof</button><span className="small">{index % proof.length + 1}/{proof.length}</span><button className="btn btn-small" onClick={() => setIndex(i => (i + 1) % proof.length)}>Next proof</button></div></> : <p className="muted small">No permitted completion photos yet.</p>}</section>;
}
function LoadChart({ title, weeks }: { title: string; weeks: DashboardData['dueLoad']['weeks'] }) {
  const max = Math.max(1, ...weeks.map(w => Object.values(w.byDiscipline).reduce((a, b) => a + b, 0)));
  return <section className="load-chart"><h2>{title}</h2><div className="week-bars" role="img" aria-label={`${title}: ${weeks.map(w => `${w.weekStart}: ${Object.entries(w.byDiscipline).map(([c, n]) => `${c} ${n}`).join(', ')}`).join('; ')}`}>{weeks.map(w => <div className="week-bar" key={w.weekStart}><span className="small">{Object.values(w.byDiscipline).reduce((a, b) => a + b, 0)}</span><div className="week-stack">{Object.entries(w.byDiscipline).map(([c, n]) => <span key={c} className={`load-${c}`} style={{ height: `${n / max * 100}%` }} title={`${c}: ${n}`} />)}</div><small>{w.weekStart.slice(5)}</small></div>)}</div><p className="chart-legend small"><span className="load-electrical">Electrical</span> <span className="load-mechanical">Mechanical</span> <span className="load-civil">Civil</span></p><details><summary className="small">Data table</summary><table className="admin-table compact"><thead><tr><th>Week</th>{Object.keys(weeks[0]?.byDiscipline ?? {}).map(c => <th key={c}>{c}</th>)}</tr></thead><tbody>{weeks.map(w => <tr key={w.weekStart}><th>{w.weekStart}</th>{Object.entries(w.byDiscipline).map(([c, n]) => <td key={c}>{n}</td>)}</tr>)}</tbody></table></details></section>;
}
