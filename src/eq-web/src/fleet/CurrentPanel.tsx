import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ApprovalBadge } from '../approvals/ApprovalsPage';
import { DrawingList, KIND_TEXT } from '../files/FileViews';
import { WORK_KEY, query, useWork } from '../jobs/common';
import { RowPanel } from '../jobs/SparePartsPart';
import { AddMajorComponent } from '../jobs/AddMajorComponent';
import { RegisterExistingPart } from '../jobs/RegisterExistingPart';
import type { SparePartRow } from '../jobs/types';
import { Icon, fmtDate, plural } from '../ui/u1';
import type { CurrentState, Hierarchy, Selection } from './types';
import { matchesSearch } from './workbook';

const sameSelection = (a: Selection | null | undefined, b: Selection | null | undefined) => !!a && !!b && a.scope === b.scope && a.targetId === b.targetId;

/**
 * U2-C13 / U2-C14 (D-412, D-415): the one open line of a card list that keeps its list while the 3D selection moves (spare lines and
 * Component positions lines). It starts on `initial`; when the picked part changes (another line, Back or Forward) the picked line opens if
 * it is listed, so the open line follows the URL without remounting the list; a new resetSignal (the viewer's Reset, D-410) folds it.
 * Folding and unfolding in between is the user's (U1-C78: one line open at a time).
 */
function useOpenLine(picked: string | null, listed: (id: string | null) => boolean, initial: () => string, resetSignal: number) {
  const [open, setOpen] = useState<string>(initial);
  const [seen, setSeen] = useState({ pick: picked, reset: resetSignal });
  if (seen.pick !== picked || seen.reset !== resetSignal) {
    setSeen({ pick: picked, reset: resetSignal });
    if (seen.reset !== resetSignal) setOpen(''); // Reset (D-410) returns the card to its folded whole-equipment list
    else if (listed(picked)) setOpen(picked!);
  }
  return [open, setOpen] as const;
}

const RANK: Record<string, number> = { overdue: 0, dueSoon: 1 };
const jobsUnavailable = <p className="small muted" style={{ margin: 0 }}>The EQ Jobs tab is not available for your role, so earlier work and job records are not shown.</p>;
/** Status word and class of one register row: the flag first, then whether a due date can be predicted at all (U1-C78). */
export const spareStatus = (r: SparePartRow): [string, string] => (r.flag === 'overdue' ? ['Overdue', 'overdue'] : r.flag === 'dueSoon' ? ['Due soon', 'due-soon']
  : !r.condition ? ['Not recorded', 'none'] : r.nextPredictedReplacement ? ['OK', 'ok'] : ['No due date', 'none']);
const WHY: Record<string, string> = { conditionNotRecorded: 'No prediction: condition not recorded', commissioningDateUnknown: 'No prediction: commissioning date unknown', expectedLifeNotSet: 'No prediction: expected life not set' };
const days = (from: string, to: string) => { const [a, b] = [from, to].map((d) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y!, m! - 1, dd!); }); return Math.round((b! - a!) / 86400000); };

/**
 * U1 prototype sparePartRow (panel-tabs.js, splitPath in the crane panel): a name that carries its assembly path as "Name (A > B)" shows
 * "Name" with the path "A / B" beside it; every other line shows the name only (Repair-U2c F7). The codes stay in the opened record.
 */
export function spareLineName(name: string): { name: string; path: string | null } {
  const m = /^(.+) \(([^()]+ > [^()]+)\)$/.exec(name);
  return m ? { name: m[1]!, path: m[2]!.replaceAll(' > ', ' / ') } : { name, path: null };
}

export function SpareFlags({ rows }: { rows: SparePartRow[] }) {
  const overdue = rows.filter(row => row.flag === 'overdue').length;
  const dueSoon = rows.filter(row => row.flag === 'dueSoon').length;
  return (
    <div className="row spare-flags" role="group" aria-label="Spare part counts">
      <span className="tag spare-flag" data-flag="all">{rows.length} registered</span>
      <span className={`tag spare-flag${overdue ? ' red' : ' empty-count'}`} data-flag="overdue">{overdue} overdue</span>
      <span className={`tag spare-flag${dueSoon ? ' gold' : ' empty-count'}`} data-flag="dueSoon">{dueSoon} due soon</span>
    </div>
  );
}

export type CurrentJob = NonNullable<CurrentState['jobs']>[number];
const KIND: Record<string, string> = { repair: 'Repair', replacement: 'Replacement', project: 'Project' };

/**
 * Target of a current-state job in the U1 wording (prototype store.js targetLabel, panel-tabs.js jobMini; Repair-U2c F4/F7): "Whole fleet ·
 * QC", "Whole equipment (QC06)", or the main / sub / part names with codes from this equipment's tree. Null when the tree is not loaded.
 */
export function currentJobTarget(j: CurrentJob, equipmentCode: string, hierarchy: Hierarchy | undefined): string | null {
  if (j.equipmentTypeCode) return `Whole fleet · ${j.equipmentTypeCode}`;
  const t = j.target; if (!t || t.level === 'equipment') return `Whole equipment (${equipmentCode})`;
  const main = hierarchy?.mains.find((m) => m.instanceId === t.mainInstanceId); if (!main) return null;
  const sub = main.subs.find((s) => s.instanceId === t.subInstanceId);
  const part = sub?.positions.find((p) => p.id === t.partPositionId);
  return [`${main.name} (${main.code})`, sub && t.level !== 'main' ? `${sub.name} (${sub.code})` : null, part && t.level === 'part' ? part.displayName : null].filter(Boolean).join(' / ');
}

/**
 * U2-C13 (D-412): the 3D selection a current-state job card shows: its main, sub or part on this equipment's tree. Whole-equipment and
 * fleet-wide jobs, and targets not in the loaded tree, have nothing to frame (null).
 */
export function currentJobSelection(j: CurrentJob, hierarchy: Hierarchy | undefined): Selection | null {
  const t = j.target; if (j.equipmentTypeCode || !t || t.level === 'equipment') return null;
  const main = hierarchy?.mains.find((m) => m.instanceId === t.mainInstanceId); if (!main) return null;
  if (t.level === 'main') return { scope: 'main', targetId: main.instanceId };
  const sub = main.subs.find((s) => s.instanceId === t.subInstanceId); if (!sub) return null;
  if (t.level === 'sub') return { scope: 'sub', targetId: sub.instanceId };
  const part = t.level === 'part' ? sub.positions.find((p) => p.id === t.partPositionId) : undefined;
  return part ? { scope: 'part', targetId: part.id } : null;
}

/**
 * One compact current-state job card (U1 prototype panel-tabs.js jobMini, current view): title (job number in its tooltip), status, kind and
 * target, date. U2-C13 (D-412): with onSelect, the card shows its target in the 3D view (a click anywhere on the card except the title link,
 * or the target line as a button for the keyboard); selected marks the card whose target is the current 3D selection.
 */
export function CurrentJobCard({ job: j, canJobs, target, onSelect, selected = false }: { job: CurrentJob; canJobs: boolean; target?: string | null; onSelect?: () => void; selected?: boolean }) {
  const state = j.workStatus === 'completed' ? 'Completed' : j.workStatus === 'current' ? 'Current' : 'Pending';
  const meta = <><span className="current-job-kind">{KIND[j.kind] ?? j.kind}</span> · {target ?? j.number}</>;
  return (
    <li className={`eq-current-card${onSelect ? ' is-selectable' : ''}${selected ? ' is-selected' : ''}`} data-current-job={j.workStatus} data-job-id={j.id} data-panel-search-item="" aria-label={`${j.number} ${j.title}`}
      onClick={onSelect ? (ev) => { if (!(ev.target as HTMLElement).closest('a, button')) onSelect(); } : undefined}>
      <div className="current-job-head">
        {canJobs ? <Link className="current-job-title" to={`/eq/jobs/special/${j.id}`} title={`${j.number} · Open job details`}>{j.title}</Link> : <strong className="current-job-title" title={j.number}>{j.title}</strong>}
        <span className={`current-job-status ${j.workStatus === 'completed' ? 'completed' : j.workStatus === 'current' ? 'current' : 'open'}`}><span className="sp-dot" aria-hidden="true" />{state}</span>
      </div>
      <p className="current-job-meta" title={target ?? undefined}>
        {onSelect ? <button type="button" className="current-job-pick" aria-current={selected || undefined} title="Show this job's target in the 3D view" onClick={onSelect}>{meta}</button> : meta}
      </p>
      <p className="current-job-date"><Icon name="clock" />{j.workStatus === 'completed' ? `Completed ${fmtDate(j.completedOn)}` : j.plannedOn ? `Planned ${fmtDate(j.plannedOn)}` : 'No planned date'}</p>
    </li>
  );
}

/**
 * Current state of the selection in the U1-approved crane-view panel (U1-C19/C23/C35/C37/C39/C69/C78; U2-C01): one line per spare part
 * opening to its full record with Update condition and History, compact special-job cards with All / Open / Completed filters, and the
 * technical summary. The panel search (term) filters the rendered selection only.
 * U2-C13 / U2-C14 (D-412, D-415): onSelectPart (a spare line or a Component positions line) / onSelectJob show a clicked line's part (or a
 * job's target) in the 3D view while this list stays as it is; picked is that 3D selection while the card keeps a wider list, and marks its
 * line(s) in place. A new resetSignal (the viewer's Reset, D-410) folds the open line. partJobsLink is the exact Jobs history of a part.
 */
export function WorkbookReferenceNote() {
  return <div className="sp-body" id="current-state"><p className="muted">Listed in the workbook. There is no part-position record, spare status or history for this item yet.</p></div>;
}

export function CurrentPanel({ data, term, canJobs, canWrite, managementOnly, today, jobsLink, partJobsLink, refreshMs, onSelectPart, onOpenSpare, onSelectJob, jobSelection, picked = null, resetSignal = 0, onAddJob, onHistory, historyOpen, jobTarget }: {
  data: CurrentState; term: string; canJobs: boolean; canWrite: boolean; managementOnly: boolean; today: string; jobTarget?: (job: CurrentJob) => string | null;
  jobsLink: (tab: 'spare-parts' | 'special') => string; partJobsLink: (positionId: string) => string; refreshMs?: number; onAddJob: (() => void) | null;
  onSelectPart?: (id: string) => void; onSelectJob?: (target: Selection) => void; jobSelection?: (job: CurrentJob) => Selection | null; picked?: Selection | null; resetSignal?: number;
  onHistory: (row: SparePartRow, button: HTMLButtonElement) => void; onOpenSpare?: (row: SparePartRow) => void; historyOpen: string | null;
}) {
  const noMatches = <p className="panel-search-empty small muted" role="status">No matches in this selection.</p>;
  const openInJobs = (tab: 'spare-parts' | 'special') => managementOnly ? null : canJobs
    ? <Link className="btn btn-sm" to={jobsLink(tab)}><Icon name="ext" />{(picked ?? data).scope === 'group' ? 'Open equipment in Jobs' : 'Open in Jobs'}</Link>
    : jobsUnavailable;

  if (data.tab === 'spare-parts') return <SparePanel data={data} term={term} canJobs={canJobs} canWrite={canWrite && !data.readOnly} today={today} footer={openInJobs('spare-parts')} onSelectPart={onSelectPart} onOpenSpare={onOpenSpare} picked={picked} resetSignal={resetSignal} onHistory={onHistory} historyOpen={historyOpen} noMatches={noMatches} />;

  if (data.tab === 'special') return <SpecialPanel data={data} term={term} canJobs={canJobs} managementOnly={managementOnly} jobsLink={jobsLink('special')} onAddJob={data.readOnly ? null : onAddJob} noMatches={noMatches} jobTarget={jobTarget} onSelectJob={onSelectJob} jobSelection={jobSelection} picked={picked} />;

  return <TechnicalPanel data={data} term={term} noMatches={noMatches} onSelectPart={onSelectPart} picked={picked} resetSignal={resetSignal} refreshMs={refreshMs}
    partJobsLink={!managementOnly && canJobs ? partJobsLink : null} />;
}

/** The Installed item, Specifications and Source documents rows of a Technical read that match the panel search. */
function technicalRows(data: CurrentState, term: string) {
  const source = data.sourceReferences;
  return {
    installations: (data.currentInstallations ?? []).filter(i => matchesSearch(term, i.itemDescription, i.quantity, i.uom, i.manufacturer, i.modelOrPartNumber, i.serialNumber)),
    parameters: (data.parameters ?? []).filter(p => matchesSearch(term, p.code, p.label, p.value, p.unit, p.condition, p.verification, p.sourceNote, ...p.observations.flatMap(o => [o.drawingNumber, o.pdfPage, o.value, o.unit, o.condition, o.verification]))),
    documents: (source?.available ? (source.position.length ? source.position : source.family) : [])
      .filter(d => matchesSearch(term, d.drawingNumber, d.title, d.fileName, KIND_TEXT[d.kind], ...(d.pages ?? d.referencedPages ?? []))),
  };
}

/**
 * The record sections of a Technical read (installed item, specifications, source documents with their View / Download actions). The tab
 * shows them for its own list scope (h3 sections). An opened Component positions line shows the same sections of its part (U2-C14 / D-415)
 * compactly: the installed item as an h4 section, the specifications and source documents as folded disclosures that open in place and give
 * their counts (U2-C75: a part lists only its own mechanism's specifications; equipment-wide ones stay with the group list below).
 */
function TechnicalRecord({ data, term, rows, compact = false, caption }: { data: CurrentState; term: string; rows: ReturnType<typeof technicalRows>; compact?: boolean; caption: string }) {
  const searching = !!term.trim();
  const { installations, parameters, documents } = rows;
  const H = compact ? 'h4' : 'h3';
  const component = data.component ? [['Type / Spec', data.component.specification], ['Qty', data.component.quantity], ['Brand', data.component.brand], ...(data.equipmentType === 'RTG' ? [['Serial', data.component.serialNumber], ['Manual page', data.component.manualPage]] as const : [])] as const : [];
  const fold = (kind: string, title: string, count: string | null, body: ReactNode) => compact
    ? <details className="sec component-fold" data-fold={kind}><summary><span className="component-fold-title">{title}</span>{count ? <span className="small muted">{count}</span> : null}</summary>{body}</details>
    : <section className="sec"><h3>{title}{count ? <> <span className="small muted">{count}</span></> : null}</h3>{body}</section>;
  return (
    <>
      {component.length ? <section className="sec major-component-facts"><H>Major component</H><dl className="kv">
        {component.filter(([label, value]) => matchesSearch(term, label, value)).map(([label, value]) => <div key={label} className="technical-fact" style={{ display: 'contents' }}><dt>{label}</dt><dd>{value ?? 'Not recorded'}</dd></div>)}
      </dl></section> : null}
      {data.currentInstallations && (!searching || installations.length > 0) ? (
        <section className="sec"><H>Installed item</H>
          {installations.length ? installations.map(i => <p key={i.id} className="small" style={{ margin: 0 }}>{i.itemDescription} · {i.quantity} {i.uom} · {i.manufacturer ?? 'Brand unknown'} · {i.modelOrPartNumber ?? 'Model unknown'} · {i.serialNumber ?? 'Serial unknown'}</p>) : <p className="small muted">Installed item unknown</p>}
        </section>
      ) : null}
      {!searching || parameters.length ? fold('specifications', 'Specifications', plural(parameters.length, 'item'),
          parameters.length ? <dl className="kv specifications">{parameters.map(p => (
            <div key={p.code} style={{ display: 'contents' }} data-panel-search-item="">
              <dt title={p.code}>{p.label}</dt>
              <dd>
                <strong>{p.value ?? 'Unresolved'}{p.unit ? ` ${p.unit}` : ''}</strong>{p.condition ? <span className="small muted"> · {p.condition}</span> : null}{p.verification ? <span className="small muted"> · {p.verification}</span> : null}
                {p.sourceNote ? <div className="small">{p.sourceNote}</div> : null}
                {p.observations.map((o, i) => <div className="small muted" key={i}>{o.drawingNumber ?? 'Source observation'}{o.pdfPage ? ` p${o.pdfPage}` : ''}: {o.value}{o.unit ? ` ${o.unit}` : ''}{o.condition ? ` ${o.condition}` : ''} · {o.verification}</div>)}
              </dd>
            </div>
          ))}</dl> : <p className="small muted">{data.scope === 'part' ? 'No specifications recorded for this part.' : 'No verified specifications recorded for this selection.'}</p>) : null}
      {!searching || documents.length ? fold('documents', 'Source documents', compact && data.sourceReferences?.available ? plural(documents.length, 'document') : null,
          data.sourceReferences?.available ? <DrawingList items={documents} empty="No source documents linked." caption={caption} layout="list" /> : <p className="small muted">Source family is not verified for this equipment.</p>) : null}
    </>
  );
}

/**
 * U2-C14 (D-415): the part's own Technical record inside its opened Component positions line, read with the same part-scoped current-state
 * read (and cache entry) the card uses when it is narrowed to that part, so nothing is narrowed to show it. Read-only; the source documents
 * keep their View / Download actions, and a user with EQ Jobs (not Management) also gets the part's exact Jobs history.
 */
function ComponentRecord({ equipmentId, positionId, name, refreshMs, jobsLink }: { equipmentId: string; positionId: string; name: string; refreshMs?: number; jobsLink: string | null }) {
  const work = useWork();
  const record = useQuery({
    queryKey: [...WORK_KEY, 'current', equipmentId, 'part', positionId, 'technical'],
    queryFn: ({ signal }) => work!.get<CurrentState>(`/equipment/${equipmentId}/current-state/technical${query({ scope: 'part', targetId: positionId })}`, signal),
    enabled: !!work, retry: false, refetchInterval: refreshMs,
  });
  const data = record.data?.equipmentId === equipmentId && record.data.scope === 'part' && record.data.targetId === positionId ? record.data : null;
  if (!data) return record.isError
    ? <p className="sp-detail-meta" role="status">The technical record of this part could not be loaded. <button type="button" className="btn-sm" onClick={() => void record.refetch()}>Try again</button></p>
    : <p className="sp-detail-meta" role="status">Loading the technical record of this part…</p>;
  return (
    <>
      <TechnicalRecord data={data} term="" rows={technicalRows(data, '')} compact caption={`Source references of ${name}`} />
      {jobsLink ? <div className="row spare-actions"><Link className="btn btn-sm" to={jobsLink} title="Exact history of this part position in Jobs"><Icon name="ext" />Open in Jobs</Link></div> : null}
    </>
  );
}

/**
 * Technical tab (U1-C80 group parts list, U2-C14 / D-415): a workbook group lists its Component positions as lines. With a 3D view a line
 * click selects and frames its part like a spare line (onSelectPart, D-409 / D-412) while this list, its search and scroll stay; the line
 * opens in place, is marked, and shows the part's own technical record. Without a 3D view the line only opens.
 */
function TechnicalPanel({ data, term, noMatches, onSelectPart, picked, resetSignal, refreshMs, partJobsLink }: {
  data: CurrentState; term: string; noMatches: ReactNode; onSelectPart?: (id: string) => void; picked: Selection | null; resetSignal: number; refreshMs?: number;
  partJobsLink: ((positionId: string) => string) | null;
}) {
  const searching = !!term.trim();
  const attributes = data.attributes ? [
    ['Commissioned', data.attributes.commissionedOn ? fmtDate(data.attributes.commissionedOn) : 'Unknown'],
    ['Manufacturer', data.attributes.manufacturer ?? 'Unknown'],
    ['Serial', data.attributes.serialNumber ?? 'Unknown'],
  ].filter(([label, value]) => matchesSearch(term, label, value)) : [];
  const all = data.componentPositions ?? [];
  const positions = all.filter(p => matchesSearch(term, p.name, p.semanticKey, p.workbookRow));
  const rows = technicalRows(data, term);
  // The part selected in 3D from a line of this list (the list itself stays); its line is marked and opens in place.
  const pickedPart = picked?.scope === 'part' ? picked.targetId : null;
  const listed = (id: string | null) => !!id && all.some((p) => p.id === id);
  const [openPos, setOpenPos] = useOpenLine(pickedPart, listed, () => (listed(pickedPart) ? pickedPart! : ''), resetSignal);
  return (
    <div className="stack technical-tab">
      {attributes.length ? <section className="sec"><h3>Equipment</h3><dl className="kv">{attributes.map(([label, value]) => <div className="technical-fact" key={label} style={{ display: 'contents' }}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section> : null}
      {data.componentPositions && (!searching || positions.length > 0) ? (
        <section className="sec"><h3>Component positions</h3>
          {positions.length ? <ul className="sp-lines technical-components" aria-label="Component positions">{positions.map(p => {
            const open = openPos === p.id;
            const marked = pickedPart === p.id;
            const id = `tcd-${p.id}`;
            return (
              <li key={p.id} className={`sp-row component-line${open ? ' is-open' : ''}${marked ? ' is-selected' : ''}`} data-component-id={p.id} data-panel-search-item="">
                {/* U2-C14 (D-415): like a spare line (D-412), opening a line also selects its part in 3D; the list stays and the line opens in
                    place. A line of the part already selected just folds and unfolds. */}
                <button type="button" className="sp-line" aria-expanded={open} aria-controls={id} aria-current={marked || undefined} onClick={() => {
                  if (open) { setOpenPos(''); return; }
                  setOpenPos(p.id);
                  if (onSelectPart && pickedPart !== p.id) onSelectPart(p.id);
                }}>
                  <strong className="sp-line-name">{p.name}</strong>
                  <span className="component-row small">{p.workbookRow ? `Workbook row ${p.workbookRow}` : ''}</span>
                  <Icon name="chevron-r" className="sp-chev" />
                </button>
                <div className="sp-detail component-detail" id={id} hidden={!open}>
                  {open ? <ComponentRecord equipmentId={data.equipmentId} positionId={p.id} name={p.name} refreshMs={refreshMs} jobsLink={partJobsLink?.(p.id) ?? null} /> : null}
                </div>
              </li>
            );
          })}</ul> : <p className="small muted">No installed positions recorded in this group.</p>}
        </section>
      ) : null}
      <TechnicalRecord data={data} term={term} rows={rows} caption="Equipment source references" />
      {searching && !attributes.length && !rows.installations.length && !positions.length && !rows.parameters.length && !rows.documents.length ? noMatches : null}
    </div>
  );
}

function SparePanel({ data, term, canJobs, canWrite, today, footer, onSelectPart, onOpenSpare, picked, resetSignal, onHistory, historyOpen, noMatches }: {
  data: CurrentState; term: string; canJobs: boolean; canWrite: boolean; today: string; footer: ReactNode; onHistory: (row: SparePartRow, button: HTMLButtonElement) => void; historyOpen: string | null; noMatches: ReactNode;
  onSelectPart?: (id: string) => void; onOpenSpare?: (row: SparePartRow) => void; picked: Selection | null; resetSignal: number;
}) {
  const registered = [...(data.rows ?? [])].map((r, i) => [r, i] as const).sort((a, b) => (RANK[a[0].flag ?? ''] ?? 2) - (RANK[b[0].flag ?? ''] ?? 2) || a[1] - b[1]).map(([r]) => r);
  const selectedPart = data.scope === 'part' ? data.targetId : null;
  const legacyPosition = !!selectedPart && !!data.equipmentType && data.equipmentType !== 'QC' && data.equipmentType !== 'RTG';
  // U2-C13 (D-412): the part selected in 3D from a line of this list (the list itself stays); its line is marked and opens in place.
  const pickedPart = picked?.scope === 'part' ? picked.targetId : null;
  // U2-C50 (D-472): only this list follows the Jobs "show in the right card" tick; a part selected in 3D or the tree is always listed.
  const all = registered.filter((r) => r.shownInRightCard !== false || r.position.id === selectedPart || r.position.id === pickedPart);
  const hiddenCount = registered.length - all.length;
  const listed = (id: string | null) => !!id && all.some((r) => r.position.id === id);
  const [openPos, setOpenPos] = useOpenLine(pickedPart, listed, () => historyOpen ?? (listed(pickedPart ?? selectedPart) ? (pickedPart ?? selectedPart)! : ''), resetSignal);
  const [updating, setUpdating] = useState<SparePartRow | null>(null);
  const [adding, setAdding] = useState(false);
  const rows = all.filter((r) => matchesSearch(term, r.position.displayName, r.position.majorAssembly, r.position.semanticKey, r.position.mainCode, r.position.subCode, spareStatus(r)[0],
    r.sparePartType?.name, r.itemDescription, r.brand, r.modelOrPartNumber, r.serialNumber, r.replacedOn, r.fittedOn, r.expectedLifeMonths, r.nextPredictedReplacement, r.remarks));
  const selectedRegistered = !!selectedPart && registered.some((r) => r.position.id === selectedPart);
  return (
    <div className="stack">
      {!all.length ? <div className="nonwork"><strong>{hiddenCount ? 'No spare parts are shown in this card' : data.scope === 'part' || data.notMajorSparePart ? 'Not a major spare part' : 'No major spare parts in this selection'}</strong></div> : (
        <>
          {rows.length ? (
            <ul className="sp-lines" aria-label="Spare parts">
              {rows.map((r) => {
                const [word, cls] = spareStatus(r);
                const open = openPos === r.position.id;
                const id = `spd-${r.position.id}`;
                const d = r.nextPredictedReplacement ? days(today, r.nextPredictedReplacement) : null;
                const equipmentLife = r.expectedLifeSource === 'position' || r.expectedLifeSource === 'override';
                const life = r.expectedLifeMonths == null ? 'Expected life not set' : `${r.expectedLifeMonths} months${equipmentLife ? '*' : ''} (${r.expectedLifeSource === 'workbook' ? `${r.equipment.type} workbook` : equipmentLife ? 'set for this equipment' : 'part type default'})`;
                const next = r.nextPredictedReplacement ? `${fmtDate(r.nextPredictedReplacement)}${d !== null ? (d < 0 ? ` (${Math.abs(d)} d ago)` : ` (in ${d} d)`) : ''}${r.predictionSource === 'manual' ? ' · Set manually' : ''}` : WHY[r.predictionUnavailableReason ?? ''] ?? 'No prediction';
                const showHistory = canJobs && !!r.hasHistory;
                const label = spareLineName(r.position.displayName);
                const major = r.position.majorAssembly?.trim() || null;
                const marked = pickedPart === r.position.id;
                return (
                  <li key={r.position.id} className={`sp-row current-spare${RANK[r.flag ?? ''] != null ? ' sp-attention' : ''}${open ? ' is-open' : ''}${marked ? ' is-selected' : ''}`} data-pos={r.position.id} data-flag={r.flag ?? 'none'} data-panel-search-item="">
                    {/* U2-C10 (D-409) / U2-C13 (D-412): with a 3D view, opening a line also selects its part so the view frames it like the
                        tree; the list, its search, filter and scroll stay, and this line opens in place. A line of the part already selected
                        just folds and unfolds. */}
                    <button type="button" className="sp-line" aria-expanded={open} aria-controls={id} aria-current={marked || undefined} onClick={() => {
                      if (open) { setOpenPos(''); return; }
                      setOpenPos(r.position.id);
                      onOpenSpare?.(r);
                      if (onSelectPart && (pickedPart ?? selectedPart) !== r.position.id) onSelectPart(r.position.id);
                    }}>
                      {/* D-552: the Major Assembly above the part name, in the same row height. */}
                      {major || label.path ? <span className={`sp-line-label${major ? ' has-major' : ''}`}>
                        {major ? <span className="sp-line-major" title={major}>{major}</span> : null}
                        <strong className="sp-line-name">{label.name}</strong>
                        {label.path ? <span className="sp-line-path"> {label.path}</span> : null}
                      </span> : <strong className="sp-line-name">{label.name}</strong>}
                      <span className={`sp-state ${cls}`}><span className="sp-dot" aria-hidden="true" />{word} <ApprovalBadge target={`position:${r.position.id}`} /></span>
                      <Icon name="chevron-r" className="sp-chev" />
                    </button>
                    <div className="sp-detail" id={id} hidden={!open}>
                      {r.sparePartType || r.position.mainCode ? <p className="sp-detail-meta">{[r.sparePartType?.name, `Mechanism ${r.position.mainCode} / ${r.position.subCode}`].filter(Boolean).join(' · ')}</p> : null}
                      {r.condition ? (
                        <dl className="kv">
                          <dt>Condition</dt><dd>{r.condition === 'original' ? 'Original' : r.replacedPartial ? 'Replaced (partial)' : 'Replaced'}</dd>
                          <dt>Item</dt><dd>{r.itemDescription || r.position.displayName}</dd>
                          <dt>Brand</dt><dd>{r.brand ?? 'Unknown'}</dd>
                          <dt>Model / part no.</dt><dd>{r.modelOrPartNumber ?? 'Unknown'}</dd>
                          <dt>Serial</dt><dd>{r.serialNumber ?? 'Unknown'}</dd>
                          <dt>{r.condition === 'original' && r.fittedOn ? 'Fitted' : 'Replaced'}</dt><dd>{r.condition === 'original' && r.fittedOn ? fmtDate(r.fittedOn) : r.replacedOn ? fmtDate(r.replacedOn) : r.condition === 'original' ? 'Not replaced (Original)' : 'Unknown'}</dd>
                          <dt>Expected life</dt><dd>{life}</dd>
                          <dt title={r.predictionNote}>Next predicted replacement</dt><dd>{next}</dd>
                        </dl>
                      ) : <dl className="kv"><dt>Condition</dt><dd>Condition not recorded</dd><dt>Brand</dt><dd>{r.brand ?? 'Unknown'}</dd>
                        <dt>Expected life</dt><dd>{life}</dd>
                        <dt title={r.predictionNote}>Next predicted replacement</dt><dd>{next}</dd></dl>}
                      {r.remarks ? <p className="sp-remarks">Remarks: {r.remarks}</p> : null}
                      {(canWrite && canJobs) || showHistory ? (
                        <div className="row spare-actions">
                          {canWrite && canJobs ? <button type="button" className="btn-sm" aria-label={`Update condition for ${r.position.displayName}`} onClick={() => setUpdating(r)}><Icon name="edit" />Update condition</button> : null}
                          {showHistory ? <button type="button" className="btn-sm" aria-label={`Replacement history of ${r.position.displayName}`} aria-controls={historyOpen === r.position.id ? 'equipment-history' : undefined} aria-expanded={historyOpen === r.position.id} onClick={event => onHistory(r, event.currentTarget)}><Icon name="history" />History</button> : null}
                        </div>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : noMatches}
        </>
      )}
      {hiddenCount ? <p className="small muted spare-hidden-note" role="note">{plural(hiddenCount, 'part')} not listed here (Jobs › Spare parts condition). Select a part in 3D or the tree to see it.</p> : null}
      <div className="row spare-footer">
        {footer}
        {!selectedRegistered && canWrite && canJobs ? <button type="button" className="btn-sm primary" onClick={() => setAdding(true)}><Icon name="plus" />{legacyPosition ? 'Register existing position' : 'Add major component'}</button> : null}
      </div>
      {updating ? <RowPanel row={updating} onClose={() => setUpdating(null)} /> : null}
      {adding ? legacyPosition
        ? <RegisterExistingPart equipmentId={data.equipmentId} positionId={selectedPart ?? ''} onDone={() => setAdding(false)} />
        : <AddMajorComponent equipmentId={data.equipmentId} onDone={() => setAdding(false)} /> : null}
    </div>
  );
}

function SpecialPanel({ data, term, canJobs, managementOnly, jobsLink, onAddJob, noMatches, jobTarget, onSelectJob, jobSelection, picked }: {
  data: CurrentState; term: string; canJobs: boolean; managementOnly: boolean; jobsLink: string; onAddJob: (() => void) | null; noMatches: ReactNode; jobTarget?: (job: CurrentJob) => string | null;
  onSelectJob?: (target: Selection) => void; jobSelection?: (job: CurrentJob) => Selection | null; picked: Selection | null;
}) {
  const [filter, setFilter] = useState<'all' | 'open' | 'completed'>('all');
  const list = data.jobs ?? [];
  const open = list.filter((j) => j.workStatus !== 'completed').length, done = list.length - open;
  const shown = list.filter((j) => (filter === 'all' || (filter === 'open' ? j.workStatus !== 'completed' : j.workStatus === 'completed')) && matchesSearch(term, j.number, j.title, j.kind, j.workStatus, j.plannedOn, j.completedOn, jobTarget?.(j)));
  return (
    <div className="stack current-special">
      <div className="special-filters" role="group" aria-label="Special job status filters">
        {([['all', 'All', list.length], ['open', 'Open', open], ['completed', 'Completed', done]] as const).map(([v, label, n]) => <button key={v} type="button" aria-pressed={filter === v} onClick={() => setFilter(v)}>{label}<b>{n}</b></button>)}
      </div>
      {list.length === 0 ? <div className="nonwork"><strong>No special jobs</strong></div> : shown.length === 0 ? noMatches : (
        <ul className="tl current-job-list">
          {shown.map((j) => {
            // U2-C13 (D-412): a card with a main, sub or part target shows it in 3D; this list, its filter and search stay.
            const target = jobSelection?.(j) ?? null;
            return <CurrentJobCard key={j.id} job={j} canJobs={canJobs} target={jobTarget?.(j)} selected={sameSelection(target, picked)}
              onSelect={onSelectJob && target ? () => onSelectJob(target) : undefined} />;
          })}
        </ul>
      )}
      {data.moreCompleted ? <p className="small muted">Only the most recent completed jobs are listed here; the rest are in Jobs.</p> : null}
      <div className="special-footer">
        <span className="special-result" role="status" aria-live="polite">{plural(list.length, 'special job')}</span>
        {canJobs && !managementOnly ? <Link to={jobsLink}>View in Jobs<Icon name="ext" /></Link> : null}
      </div>
      {!canJobs && !managementOnly ? jobsUnavailable : null}
      {onAddJob ? <button type="button" className="btn-sm" onClick={onAddJob}><Icon name="plus" />Add special job here</button> : null}
    </div>
  );
}
