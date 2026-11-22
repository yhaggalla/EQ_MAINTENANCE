import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Field, Pill, STATUS_LABEL, colombo } from '../admin/common';
import { ErrorState, LoadingState } from '../app/states';
import { WORK_KEY, WorkUnavailable, duration, useWork, useWorkSession } from '../jobs/common';
import { Freshness, TypeThumbnail, useReducedMotion } from './common';
import type { FleetData, FleetItem } from './types';

/** TV page rotation when the fleet does not fit one screen (accepted prototype U1-C28). */
export const TV_PAGE_SECONDS = 10;

export function FleetPage() {
  const work = useWork(); const session = useWorkSession(); const [params, setParams] = useSearchParams(); const [paused, setPaused] = useState(false); const reduced = useReducedMotion();
  const tv = params.get('tv') === '1';
  // TV mode is a read-only wall display of the type/status/search population; the overdue drill-down and retired lookup stay on the normal page.
  const type = params.get('type') ?? '', status = params.get('status') ?? '', lifecycle = tv ? 'active' : params.get('lifecycle') ?? 'active', q = params.get('q') ?? '', flag = tv ? '' : params.get('flag') ?? '';
  const filters = new URLSearchParams(); for (const [k, v] of Object.entries({ type, status, lifecycle, q, flag })) if (v) filters.set(k, v);
  const data = useQuery({ queryKey: [...WORK_KEY, 'fleet', filters.toString()], queryFn: ({ signal }) => work!.get<FleetData>(`/fleet?${filters}`, signal), enabled: !!work, retry: false, placeholderData: keepPreviousData, refetchInterval: (query) => (query.state.data?.refreshSeconds ?? session.settings.fleetRefreshSeconds ?? 60) * 1000 });
  const motionOff = reduced || params.get('motion') === 'off';
  const stopped = paused || motionOff;
  useEffect(() => { if (!tv) return; document.body.classList.add('dashboard-tv'); return () => document.body.classList.remove('dashboard-tv'); }, [tv]);
  function change(key: string, value: string) { const next = new URLSearchParams(params); if (value) next.set(key, value); else next.delete(key); setParams(next); }
  function enterTv() { change('tv', '1'); try { if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => undefined); } catch { /* fullscreen is optional; the signed-in TV layout still applies */ } }
  function exitTv() { try { if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined); } catch { /* ignore */ } change('tv', ''); }
  useEffect(() => {
    if (!tv) return;
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && !document.querySelector('dialog[open]')) exitTv(); };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  });
  if (!work) return <section className="page"><h1>EQ Fleet</h1><WorkUnavailable /></section>;
  if (!data.data) return data.isError ? <ErrorState error={data.error} onRetry={() => void data.refetch()} /> : <LoadingState label="Loading fleet" />;
  const d = data.data; const rows = !tv && params.get('display') === 'rows';
  const kpis = [['Active equipment', d.totals.all, ''], ['Ready for OPS', d.totals.readyPercent === null ? '—' : `${d.totals.readyPercent}%`, 'readyForOps'], ['Ready for OPS count', d.totals.readyForOps, 'readyForOps'], ['Long term isolated EQ', d.totals.isolated, 'isolated'], ['Spare parts overdue', d.totals.sparePartsOverdue, 'overdue']] as const;
  const pauseButton = <button className="btn" aria-pressed={stopped} disabled={motionOff} title={motionOff ? 'Motion is off' : 'Pause or resume Isolated card pulses and TV page rotation'} onClick={() => setPaused(!paused)}>{motionOff ? 'Motion off' : paused ? 'Resume' : 'Pause'}</button>;
  const breakdown = <small>{d.groups.map(g => `${g.type.code} ${g.counts.sparePartsOverdue}`).join(' · ')}</small>;
  const groups = d.groups.every(g => !g.items.length) ? <p className="placeholder">No equipment matches these filters.</p> : d.groups.map(g => <section className="fleet-group" key={g.type.code}><h2>{g.type.code} <span className="small muted">{g.counts.all} active · {g.counts.readyForOps} ready · {g.counts.isolated} isolated</span></h2><div className={rows ? 'fleet-rows' : 'fleet-grid'}>{g.items.map(e => <EquipmentCard key={e.id} item={e} type={g.type.code} rows={rows} tv={tv} canWrite={session.access.features.includes('eq.work')} />)}</div></section>);

  if (tv) {
    const refresh = d.refreshSeconds ?? session.settings.fleetRefreshSeconds ?? 60;
    return <section className={`page fleet-page tv-fleet ${stopped ? 'motion-paused' : ''}`} aria-labelledby="page-title">
      <header className="tv-fleet-head"><h1 id="page-title">EQ Fleet</h1><span className={`tv-fleet-updated ${data.isError ? 'is-stale' : ''}`} role="status">Updated {data.dataUpdatedAt ? colombo(new Date(data.dataUpdatedAt).toISOString()).slice(11, 16) : '—'} Asia/Colombo · refreshes every {refresh} s{data.isError ? ' · STALE — refresh failed, last good values shown' : ''}</span><span className="tv-fleet-tools">{pauseButton}<button className="btn btn-primary" onClick={exitTv}>Exit TV mode</button></span></header>
      <div className="kpi-strip fleet-kpis" role="group" aria-label="Status counts (active equipment)">{kpis.map(([label, value]) => <div key={label} className="kpi"><span>{label}</span><strong>{value}</strong>{label === 'Spare parts overdue' ? breakdown : null}</div>)}</div>
      <TvPages stopped={stopped} version={data.dataUpdatedAt}>{groups}</TvPages>
      <footer className="tv-fleet-foot small">Equipment status is updated manually. Long term isolated EQ counts equipment marked Isolated. Retired equipment is excluded.</footer>
    </section>;
  }

  return <section className={`page fleet-page ${stopped ? 'motion-paused' : ''}`} aria-labelledby="page-title">
    <div className="view-heading"><div><h1 id="page-title">EQ Fleet</h1><p className="muted small">Manual operational status · current equipment register</p></div><div className="admin-actions">{pauseButton}<button className="btn" title="Full-screen, read-only wall display of this fleet view" onClick={enterTv}>TV mode</button></div></div>
    <div className="kpi-strip fleet-kpis">{kpis.map(([label, value, focus]) => <button key={label} className={`kpi ${focus && (status === focus || flag === focus) ? 'selected' : ''}`} onClick={() => { const next = new URLSearchParams(params); next.delete('status'); next.delete('flag'); if (focus) next.set(focus === 'overdue' ? 'flag' : 'status', focus); setParams(next); }}><span>{label}</span><strong>{value}</strong>{label === 'Spare parts overdue' ? breakdown : null}</button>)}</div>
    <div className="admin-toolbar fleet-filters"><Field label="Equipment type"><select value={type} onChange={e => change('type', e.target.value)}><option value="">All types</option>{d.groups.map(g => <option key={g.type.code}>{g.type.code}</option>)}{['QC', 'RTG', 'ES'].filter(t => !d.groups.some(g => g.type.code === t)).map(t => <option key={t}>{t}</option>)}</select></Field><Field label="Operational status"><select value={status} onChange={e => change('status', e.target.value)}><option value="">All statuses</option><option value="readyForOps">Ready for OPS</option><option value="isolated">Isolated</option></select></Field><Field label="Register"><select value={lifecycle} onChange={e => change('lifecycle', e.target.value)}><option value="active">Active</option><option value="retired">Retired history lookup</option><option value="all">Include retired</option></select></Field><Field label="Search equipment"><input value={q} onChange={e => change('q', e.target.value)} type="search" /></Field><button className="btn" onClick={() => change('display', rows ? '' : 'rows')}>{rows ? 'Cards' : 'Table'}</button>{flag ? <button className="btn" onClick={() => change('flag', '')}>Clear overdue filter</button> : null}</div>
    <Freshness updated={data.dataUpdatedAt} stale={data.isError} fetching={data.isFetching} refresh={() => void data.refetch()} />
    <p className="small muted" aria-label="Status legend">✓ Ready for OPS · ⏸ Isolated (Long term isolated EQ) · Retired equipment is excluded from KPIs. Duration starts at the recorded manual change.</p>
    {groups}
  </section>;
}

/**
 * Measured TV paging: rows that do not fit one screen are split into pages that rotate every TV_PAGE_SECONDS unless paused or motion is off.
 * The body never page-scrolls; a page is clipped at its last whole row. A data refresh keeps the current page where it still exists.
 */
function TvPages({ stopped, version, children }: { stopped: boolean; version: number; children: ReactNode }) {
  const body = useRef<HTMLDivElement>(null); const [pages, setPages] = useState<Array<[number, number]>>([[0, 0]]); const [page, setPage] = useState(0); const [elapsed, setElapsed] = useState(0); const clock = useRef(0);
  useLayoutEffect(() => {
    function measure() {
      const el = body.current; if (!el) return;
      const base = el.getBoundingClientRect().top - el.scrollTop; const avail = el.clientHeight; const bands: Array<[number, number]> = [];
      for (const group of el.querySelectorAll<HTMLElement>('.fleet-group')) {
        // One band per visual card row; the first row of a type group starts at the group heading so a page never loses its heading.
        const groupTop = group.getBoundingClientRect().top - base; let rowTop: number | null = null; let band: [number, number] | null = null;
        for (const card of group.querySelectorAll<HTMLElement>('.equipment-card')) {
          const r = card.getBoundingClientRect(); const top = r.top - base, bottom = r.bottom - base;
          if (band && rowTop !== null && Math.abs(top - rowTop) < 2) { band[1] = Math.max(band[1], bottom); continue; }
          band = [band ? top : groupTop, bottom]; rowTop = top; bands.push(band);
        }
      }
      const result: Array<[number, number]> = []; let start = bands[0]?.[0] ?? 0, end = start;
      for (const [top, bottom] of bands) { if (bottom - start > avail && end > start) { result.push([start, end]); start = top; end = bottom; } else end = Math.max(end, bottom); }
      result.push([start, Math.max(end, start)]);
      setPages(prev => JSON.stringify(prev) === JSON.stringify(result) ? prev : result);
    }
    measure(); window.addEventListener('resize', measure); return () => window.removeEventListener('resize', measure);
  }, [version]);
  const current = Math.min(page, pages.length - 1);
  useLayoutEffect(() => {
    const el = body.current; if (!el) return; const [start, end] = pages[current]!;
    el.scrollTop = start; el.style.clipPath = pages.length > 1 ? `inset(0 0 ${Math.max(0, el.clientHeight - (end - start))}px 0)` : '';
  }, [pages, current]);
  // One-second clock: paused or single-page boards hold at zero, so Resume always waits a full interval before the next page.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (pages.length < 2 || stopped) { clock.current = 0; setElapsed(0); return; }
      clock.current += 1;
      if (clock.current >= TV_PAGE_SECONDS) { clock.current = 0; setPage(p => (Math.min(p, pages.length - 1) + 1) % pages.length); }
      setElapsed(clock.current);
    }, 1000);
    return () => clearInterval(timer);
  }, [pages.length, stopped]);
  const left = TV_PAGE_SECONDS - elapsed;
  return <><div ref={body} className="tv-fleet-body" role="region" aria-label="Fleet equipment">{children}</div>{pages.length > 1 ? <p className="tv-fleet-pager small" aria-live="off" data-page={current + 1} data-pages={pages.length}>Page {current + 1} of {pages.length}{stopped ? ' · paused' : ` · next page in ${left} s`}</p> : null}</>;
}

function EquipmentCard({ item: e, type, rows, tv, canWrite }: { item: FleetItem; type: string; rows: boolean; tv: boolean; canWrite: boolean }) {
  return <article className={`equipment-card ${e.lifecycle === 'active' && e.status.current === 'isolated' ? 'active-isolated' : ''} ${rows ? 'equipment-row' : ''}`}><TypeThumbnail type={type} /><div className="equipment-card-main"><h3>{tv ? e.code : <Link to={`/eq/equipment/${e.id}`}>{e.code}</Link>}{e.lifecycle === 'retired' ? <Pill tone="muted">Retired</Pill> : null}</h3><span className={`badge badge-${e.status.current}`}>{e.status.current === 'isolated' ? '⏸' : '✓'} {STATUS_LABEL[e.status.current]}</span><p className="small">{duration(e.status.durationSeconds)} · since {colombo(e.status.sinceUtc)}</p>{e.status.reason && !tv ? <p className="small equipment-reason">{e.status.reason}</p> : null}{e.lifecycle === 'active' && e.overdueParts > 0 ? <Pill tone="danger">Overdue {e.overdueParts}</Pill> : null}<p className="small muted">{e.openJobs.pending + e.openJobs.current} open special jobs{tv ? '' : ` · ${e.has3dView ? 'Verified QC model binding' : 'Record view'}`}</p>{tv ? null : <p className="small muted">Record updated {colombo(e.lastActivityUtc)}</p>}{e.dataOrigin === 'developmentFixture' ? <Pill tone="warn">Synthetic development fixture</Pill> : null}{canWrite && !tv && e.lifecycle === 'active' ? <Link className="small" to={`/eq/jobs/status?equipment=${e.id}`}>Update status</Link> : null}</div></article>;
}
