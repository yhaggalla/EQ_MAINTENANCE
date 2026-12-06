import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ApprovalBadge } from '../approvals/ApprovalsPage';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ErrorState, LoadingState } from '../app/states';
import { WORK_KEY, WorkUnavailable, duration, useWork, useWorkSession } from '../jobs/common';
import { FleetArt, Icon, KpiTiles, Seg, StatusBadge, TYPE_LABEL, TypeCounts, fleetArtName, fmtInstant, fmtTime, statusLabel, type TileDef } from '../ui/u1';
import { Freshness, useReducedMotion } from './common';
import type { FleetData, FleetItem } from './types';

/** TV page rotation when the fleet does not fit one screen (accepted prototype U1-C28). */
export const TV_PAGE_SECONDS = 10;
const TYPES = ['QC', 'RTG', 'ES'] as const;
const partsTxt = (n: number) => `${n} spare part${n === 1 ? '' : 's'}`;

/**
 * EQ Fleet in the U1-approved layout (U1-C02, C28, C29, C31, C53, C59, C63, C64, C86, C87; U2-C01): freshness and tools bar, five
 * KPI tiles with type illustrations, one compact filter panel, type groups of compact status cards, and the read-only TV view.
 * URL state: type, status, lifecycle (all = Include retired), q, flag=overdue (also spare=overdue), layout=table (also display=rows), tv, motion.
 */
export function FleetPage() {
  const work = useWork(); const session = useWorkSession(); const [params, setParams] = useSearchParams(); const [paused, setPaused] = useState(false); const reduced = useReducedMotion();
  const tv = params.get('tv') === '1';
  // TV mode is a read-only wall display of the type/status/search population; the overdue drill-down and retired lookup stay on the normal page.
  const type = params.get('type') ?? '', status = params.get('status') ?? '', lifecycle = tv ? 'active' : params.get('lifecycle') ?? 'active', q = params.get('q') ?? '';
  const flag = tv ? '' : params.get('flag') ?? (params.get('spare') === 'overdue' ? 'overdue' : '');
  const filters = new URLSearchParams(); for (const [k, v] of Object.entries({ type, status, lifecycle, q, flag })) if (v) filters.set(k, v);
  const data = useQuery({ queryKey: [...WORK_KEY, 'fleet', filters.toString()], queryFn: ({ signal }) => work!.get<FleetData>(`/fleet?${filters}`, signal), enabled: !!work, retry: false, placeholderData: keepPreviousData, refetchInterval: (query) => (query.state.data?.refreshSeconds ?? session.settings.fleetRefreshSeconds ?? 60) * 1000 });
  const motionOff = reduced || params.get('motion') === 'off';
  const stopped = paused || motionOff;
  useEffect(() => { if (!tv) return; document.body.classList.add('dashboard-tv'); return () => document.body.classList.remove('dashboard-tv'); }, [tv]);
  function change(patch: Record<string, string>) { const next = new URLSearchParams(params); for (const [key, value] of Object.entries(patch)) { if (value) next.set(key, value); else next.delete(key); } setParams(next); }
  function enterTv() { change({ tv: '1' }); try { if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => undefined); } catch { /* fullscreen is optional; the signed-in TV layout still applies */ } }
  function exitTv() { try { if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined); } catch { /* ignore */ } change({ tv: '' }); }
  useEffect(() => {
    if (!tv) return;
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && !document.querySelector('dialog[open]')) exitTv(); };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  });
  if (!work) return <section className="page"><h1>EQ Fleet</h1><WorkUnavailable /></section>;
  if (!data.data) return data.isError ? <ErrorState error={data.error} onRetry={() => void data.refetch()} /> : <LoadingState label="Loading fleet" />;
  const d = data.data;
  const table = !tv && (params.get('layout') === 'table' || params.get('display') === 'rows');
  const refresh = d.refreshSeconds ?? session.settings.fleetRefreshSeconds ?? 60;
  const pauseLabel = motionOff ? 'Motion off' : paused ? 'Resume' : 'Pause';
  const pauseButton = <button type="button" className="btn-sm pa-btn" aria-pressed={stopped} disabled={motionOff} title={motionOff ? 'Motion is off' : 'Pause or resume Isolated card pulses and TV page rotation'} onClick={() => setPaused(!paused)}><Icon name={stopped && !motionOff ? 'play' : 'pause'} />{pauseLabel}</button>;

  // KPI tiles: the totals come from the active type/search-scoped population; the status tiles filter the cards (U1-C63).
  const present = d.groups.map((g) => g.type.code).filter((t) => TYPES.includes(t as (typeof TYPES)[number]));
  const perType = (pick: (c: FleetData['groups'][number]['counts']) => number) => d.groups.filter((g) => present.includes(g.type.code)).map((g) => [g.type.code, pick(g.counts)] as [string, number]);
  const pct = d.totals.readyPercent === null ? '—' : `${d.totals.readyPercent} %`;
  const statusTile = (k: 'readyForOps' | 'isolated', n: number, text: string, icon: string): TileDef => ({
    k, n, text, icon, extra: <TypeCounts counts={perType((c) => c[k])} />, pressed: status === k,
    title: `Show only ${statusLabel(k)} · ${perType((c) => c[k]).map(([t, c]) => `${t}: ${c}`).join(', ')}`,
    onClick: tv ? undefined : () => change({ status: status === k ? '' : k }),
  });
  const overdueByType = perType((c) => c.sparePartsOverdue);
  const tiles: TileDef[] = [
    { k: 'total', n: d.totals.all, text: 'Active equipment', icon: 'list', extra: <TypeCounts counts={perType((c) => c.all)} />, title: 'Active equipment; retired items are excluded' },
    // UI-10 (D-586): the share tile has its own name (two tiles read "Ready for OPS"); the five-tile row is kept.
    { k: 'share', n: pct, text: 'Share ready for OPS', icon: 'chart', title: `Ready for OPS: ${d.totals.readyForOps} of ${d.totals.all} active equipment` },
    statusTile('readyForOps', d.totals.readyForOps, 'Ready for OPS', 'check-circle'),
    statusTile('isolated', d.totals.isolated, 'Long term isolated EQ', 'octagon-x'),
    {
      k: 'spareOverdue', n: d.totals.sparePartsOverdue, text: 'Spare parts overdue', icon: 'alert', pressed: flag === 'overdue',
      extra: <TypeCounts counts={overdueByType} label="Overdue spare parts by equipment type" title={(t, c) => `${fleetArtName(t)}: ${partsTxt(c)} overdue`} />,
      title: `${partsTxt(d.totals.sparePartsOverdue)} overdue for replacement · ${overdueByType.map(([t, c]) => `${t}: ${c}`).join(', ')}`,
      onClick: tv ? undefined : () => change({ flag: flag === 'overdue' ? '' : 'overdue', spare: '' }),
    },
  ];
  const kpis = <div className="fleet-top"><KpiTiles className="fleet-kpis" label={tv ? 'Status counts (active equipment)' : 'Status counts (active equipment; select to filter)'} defs={tiles} /></div>;

  const groups = d.groups.filter((g) => g.items.length || !tv);
  const shown = d.groups.reduce((n, g) => n + g.items.length, 0);
  const groupEls = shown === 0
    ? <div className="panel empty"><Icon name="search" /><p>No equipment matches these filters.</p>{tv ? null : <button type="button" className="btn-sm" onClick={() => setParams(new URLSearchParams())}>Clear all filters</button>}</div>
    : groups.map((g) => (
      <section key={g.type.code} className={`fleet-group g-${g.type.code.toLowerCase()}`} aria-labelledby={`fg-${g.type.code}`}>
        <header>
          <span className="g-art" aria-hidden="true"><FleetArt type={g.type.code} /></span>
          <h2 id={`fg-${g.type.code}`}>{TYPE_LABEL[g.type.code] ?? g.type.name}</h2>
          <span className="g-n">{g.items.length}</span>
          <span className="mini-counts" aria-label={`Counts for ${g.type.code}`}>
            <span className="badge st-readyForOps" title={`Ready for OPS: ${g.counts.readyForOps}`} aria-label={`Ready for OPS: ${g.counts.readyForOps}`}><Icon name="check-circle" />{g.counts.readyForOps}</span>
            <span className="badge st-isolated" title={`Isolated: ${g.counts.isolated}`} aria-label={`Isolated: ${g.counts.isolated}`}><Icon name="octagon-x" />{g.counts.isolated}</span>
          </span>
          {g.type.code === 'ES' && !tv ? <span className="tag dashed">3D not available in stage 1</span> : null}
        </header>
        {g.items.length === 0 ? <div className="panel empty">{type || status || flag || q || lifecycle !== 'active' ? `No ${g.type.code} equipment matches these filters.` : `No ${g.type.code} equipment registered.`}</div>
          : table ? <FleetTable items={g.items} type={g.type.code} />
            : <div className="card-grid" role={tv ? 'list' : undefined}>{g.items.map((e) => <EquipmentCard key={e.id} item={e} type={g.type.code} tv={tv} />)}</div>}
      </section>
    ));

  if (tv) {
    return <section className={`page fleet-page pa tv-fleet ${stopped ? 'fleet-motion-paused motion-paused' : ''}`} aria-labelledby="page-title">
      <header className="tvf-head">
        <h1 id="page-title">EQ Fleet</h1>
        <span className={`tvf-updated ${data.isError ? 'stale is-stale' : ''}`} role="status"><Icon name="clock" />Updated {data.dataUpdatedAt ? fmtTime(data.dataUpdatedAt).slice(0, 5) : '—'} Asia/Colombo · refreshes every {refresh} s{data.isError ? ' · STALE — refresh failed, last good values shown' : ''}</span>
        <span className="tvf-tools">{pauseButton}<button type="button" className="btn-sm pa-btn primary" onClick={exitTv}><Icon name="x" />Exit TV mode</button></span>
      </header>
      {kpis}
      <TvPages stopped={stopped} version={data.dataUpdatedAt}>{groupEls}</TvPages>
    </section>;
  }

  return <section className={`page fleet-page pa ${stopped ? 'fleet-motion-paused motion-paused' : ''}`} aria-labelledby="page-title">
    <h1 id="page-title" className="sr-only">EQ Fleet</h1>
    <div className="fleet-bar">
      <Freshness updated={data.dataUpdatedAt} stale={data.isError} fetching={data.isFetching} every={refresh} />
      <span className="fb-tools">
        <button type="button" className="btn-sm pa-btn" onClick={() => void data.refetch()}><Icon name="refresh" />Refresh</button>
        {pauseButton}
        <button type="button" className="btn-sm pa-btn" title="Full-screen, read-only wall display of this fleet view" onClick={enterTv}><Icon name="tv" />TV mode</button>
      </span>
    </div>
    {kpis}
    <div className="panel filters" role="search" aria-label="Fleet filters">
      <Seg id="fleet-type-label" label="Equipment type" value={type} options={[['', 'All types'], ...TYPES.map((t) => [t, t] as [string, string])]} onChange={(v) => change({ type: v })} />
      <div className="field grow"><label htmlFor="fq">Search equipment</label><input id="fq" type="search" value={q} autoComplete="off" placeholder="Code, name or model" onChange={(e) => change({ q: e.target.value })} /></div>
      <label className="check" style={{ minHeight: '2.5rem' }}><input type="checkbox" checked={lifecycle !== 'active'} onChange={(e) => change({ lifecycle: e.target.checked ? 'all' : '' })} />Include retired</label>
      <Seg id="fleet-layout-label" label="Layout" value={table ? 'table' : 'cards'} options={[['cards', 'Cards'], ['table', 'Table']]} onChange={(v) => change({ layout: v === 'table' ? 'table' : '', display: '' })} />
      {status ? <button type="button" className="btn-sm" onClick={() => change({ status: '' })}><Icon name="x" />Clear status filter</button> : null}
      {flag ? <button type="button" className="btn-sm" onClick={() => change({ flag: '', spare: '' })}><Icon name="x" />Clear spare-part filter</button> : null}
      {session.access.admin ? <Link className="btn btn-sm" to="/admin/eq/equipment"><Icon name="plus" />Register equipment</Link> : null}
    </div>
    {groupEls}
  </section>;
}

function FleetTable({ items, type }: { items: FleetItem[]; type: string }) {
  return (
    <div className="panel table-wrap">
      <table>
        <caption className="sr-only">Equipment, manual status and recorded update</caption>
        <thead><tr>{['Equipment', 'Type', 'Status', 'Time in status', 'Open special jobs', 'Last updated', 'Model'].map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
        <tbody>
          {items.map((e) => (
            <tr key={e.id} className={e.lifecycle === 'retired' ? 'inactive' : ''}>
              <th scope="row"><Link to={`/eq/equipment/${e.id}`}>{e.code}</Link>{e.lifecycle === 'retired' ? ' (retired)' : ''}</th>
              <td>{type}</td><td><StatusBadge status={e.status.current} /> <ApprovalBadge target={`equipment:${e.id}`} /></td><td>{duration(e.status.durationSeconds)}</td>
              <td>{e.openJobs.pending + e.openJobs.current}</td><td>{fmtInstant(e.lastActivityUtc)}</td>
              <td>{e.has3dView ? 'Verified model binding' : type === 'QC' || type === 'RTG' ? 'No verified model binding' : 'No 3D in stage 1'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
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
        for (const card of group.querySelectorAll<HTMLElement>('.eq-card')) {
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
  return <>
    <div ref={body} className="tvf-body tv-fleet-body" role="region" aria-label="Fleet equipment">{children}</div>
    <footer className="tvf-foot"><span><Icon name="info" />Equipment status is updated manually. Long term isolated EQ counts equipment marked Isolated. Retired equipment is excluded.</span>
      {pages.length > 1 ? <span className="tvf-pager tv-fleet-pager" aria-live="off" data-page={current + 1} data-pages={pages.length}>Page {current + 1} of {pages.length}{stopped ? ' · paused' : ` · next page in ${left} s`}</span> : null}</footer>
  </>;
}

/** Compact status card (U1-C59/C64/C86): the whole card links to the equipment page; TV cards are read-only list items. */
function EquipmentCard({ item: e, type, tv }: { item: FleetItem; type: string; tv: boolean }) {
  const isolatedActive = e.lifecycle === 'active' && e.status.current === 'isolated';
  const open = e.openJobs.pending + e.openJobs.current;
  const over = e.lifecycle === 'active' ? e.overdueParts : 0;
  const durTxt = `${e.status.current === 'isolated' ? 'Isolated' : 'Ready'} for ${duration(e.status.durationSeconds)}`;
  const openTxt = `${open} open job${open === 1 ? '' : 's'}`;
  const label = `${e.code}, ${statusLabel(e.status.current)}${over ? `, ${partsTxt(over)} overdue` : ''}${e.lifecycle === 'retired' ? ', retired' : ''}`;
  const title = [e.name ?? e.code, `Since ${fmtInstant(e.status.sinceUtc)}`, e.status.reason && e.status.current === 'isolated' ? `Reason: ${e.status.reason}` : null, `Updated ${fmtInstant(e.lastActivityUtc)}`,
    e.has3dView ? 'Verified model binding' : type === 'QC' || type === 'RTG' ? 'No verified model binding' : 'No 3D in stage 1'].filter(Boolean).join(' · ');
  const cls = `eq-card equipment-card st-card-${e.status.current}${e.lifecycle === 'retired' ? ' retired' : ''}${isolatedActive ? ' active-isolated' : ''}`;
  const overTag = over ? <span className="tag red spare-over" data-spare-overdue={over} title={`${partsTxt(over)} overdue for replacement`}><Icon name="alert" /> {over} part{over === 1 ? '' : 's'} overdue</span> : null;
  const thumb = <span className="thumb" aria-hidden="true" title={`${fleetArtName(type)} (illustration, not a model)`}><FleetArt type={type} /></span>;
  if (tv) return (
    <div className={cls} role="listitem" aria-label={label} title={title} data-eq={e.id}>
      {thumb}<span className="code">{e.code}</span>
      <span className="st-line"><StatusBadge status={e.status.current} large /><span className="dur">{durTxt}</span></span>
      <ApprovalBadge target={`equipment:${e.id}`} />
      <span className="meta">{openTxt}</span>{overTag}
    </div>
  );
  return (
    <Link className={cls} to={`/eq/equipment/${e.id}`} aria-label={label} title={title} data-eq={e.id}>
      {thumb}
      <span className="code">{e.code}{e.lifecycle === 'retired' ? <span className="tag">Retired</span> : null}<StatusBadge status={e.status.current} /><ApprovalBadge target={`equipment:${e.id}`} /></span>
      <span className="meta">{durTxt} · {openTxt}</span>{overTag}
    </Link>
  );
}
