import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { DrawingList, KIND_TEXT } from '../files/FileViews';
import { AddSparePart, RowPanel } from '../jobs/SparePartsPart';
import type { SparePartRow } from '../jobs/types';
import { Icon, fmtDate, plural } from '../ui/u1';
import type { CurrentState } from './types';
import { matchesSearch } from './workbook';

const RANK: Record<string, number> = { overdue: 0, dueSoon: 1 };
/** Status word and class of one register row: the flag first, then whether a due date can be predicted at all (U1-C78). */
export const spareStatus = (r: SparePartRow): [string, string] => (r.flag === 'overdue' ? ['Overdue', 'overdue'] : r.flag === 'dueSoon' ? ['Due soon', 'due-soon']
  : !r.condition ? ['Not recorded', 'none'] : r.nextPredictedReplacement ? ['OK', 'ok'] : ['No due date', 'none']);
const WHY: Record<string, string> = { conditionNotRecorded: 'No prediction: condition not recorded', commissioningDateUnknown: 'No prediction: commissioning date unknown', expectedLifeNotSet: 'No prediction: expected life not set' };
const days = (from: string, to: string) => { const [a, b] = [from, to].map((d) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y!, m! - 1, dd!); }); return Math.round((b! - a!) / 86400000); };

/**
 * Current state of the selection in the U1-approved crane-view panel (U1-C19/C23/C35/C37/C39/C69/C78; U2-C01): one line per spare part
 * opening to its full record with Update condition and History, compact special-job cards with All / Open / Completed filters, and the
 * technical summary. The panel search (term) filters the rendered selection only.
 */
export function CurrentPanel({ data, term, canJobs, canWrite, managementOnly, today, jobsLink, onPart, onAddJob, onHistory, historyOpen }: {
  data: CurrentState; term: string; canJobs: boolean; canWrite: boolean; managementOnly: boolean; today: string;
  jobsLink: (tab: 'spare-parts' | 'special') => string; onPart: (id: string) => void; onAddJob: (() => void) | null;
  onHistory: (row: SparePartRow) => void; historyOpen: string | null;
}) {
  const searching = !!term.trim();
  const noMatches = <p className="panel-search-empty small muted" role="status">No matches in this selection.</p>;
  const openInJobs = (tab: 'spare-parts' | 'special') => managementOnly ? null : canJobs
    ? <Link className="btn btn-sm" to={jobsLink(tab)}><Icon name="ext" />{data.scope === 'group' ? 'Open equipment in Jobs' : 'Open in Jobs'}</Link>
    : <p className="small muted" style={{ margin: 0 }}>The EQ Jobs tab is not available for your role, so earlier work and job records are not shown.</p>;

  if (data.tab === 'spare-parts') return <SparePanel data={data} term={term} canJobs={canJobs} canWrite={canWrite} today={today} footer={openInJobs('spare-parts')} onHistory={onHistory} historyOpen={historyOpen} noMatches={noMatches} />;

  if (data.tab === 'special') return <SpecialPanel data={data} term={term} canJobs={canJobs} managementOnly={managementOnly} jobsLink={jobsLink('special')} onAddJob={onAddJob} noMatches={noMatches} />;

  const attributes = data.attributes ? [
    ['Commissioned', data.attributes.commissionedOn ? fmtDate(data.attributes.commissionedOn) : 'Unknown'],
    ['Manufacturer', data.attributes.manufacturer ?? 'Unknown'],
    ['Serial', data.attributes.serialNumber ?? 'Unknown'],
  ].filter(([label, value]) => matchesSearch(term, label, value)) : [];
  const installations = (data.currentInstallations ?? []).filter(i => matchesSearch(term, i.itemDescription, i.quantity, i.uom, i.manufacturer, i.modelOrPartNumber, i.serialNumber));
  const positions = (data.componentPositions ?? []).filter(p => matchesSearch(term, p.name, p.semanticKey, p.workbookRow));
  const parameters = (data.parameters ?? []).filter(p => matchesSearch(term, p.code, p.label, p.value, p.unit, p.condition, p.verification, p.sourceNote, ...p.observations.flatMap(o => [o.drawingNumber, o.pdfPage, o.value, o.unit, o.condition, o.verification])));
  const source = data.sourceReferences;
  const documents = (source?.available ? (source.position.length ? source.position : source.family) : [])
    .filter(d => matchesSearch(term, d.drawingNumber, d.title, d.fileName, KIND_TEXT[d.kind], ...(d.pages ?? d.referencedPages ?? [])));
  return (
    <div className="stack technical-tab">
      {attributes.length ? <section className="sec"><h3>Equipment</h3><dl className="kv">{attributes.map(([label, value]) => <div className="technical-fact" key={label} style={{ display: 'contents' }}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section> : null}
      {data.componentPositions && (!searching || positions.length > 0) ? (
        <section className="sec"><h3>Component positions</h3>
          {positions.length ? <ul className="technical-components">{positions.map(p => (
            <li key={p.id} data-panel-search-item=""><button type="button" className="link-btn" onClick={() => onPart(p.id)}>{p.name}</button>{p.workbookRow ? <small className="muted"> · Workbook row {p.workbookRow}</small> : null}</li>
          ))}</ul> : <p className="small muted">No installed positions recorded in this group.</p>}
        </section>
      ) : null}
      {data.currentInstallations && (!searching || installations.length > 0) ? (
        <section className="sec"><h3>Installed item</h3>
          {installations.length ? installations.map(i => <p key={i.id} className="small" style={{ margin: 0 }}>{i.itemDescription} · {i.quantity} {i.uom} · {i.manufacturer ?? 'Brand unknown'} · {i.modelOrPartNumber ?? 'Model unknown'} · {i.serialNumber ?? 'Serial unknown'}</p>) : <p className="small muted">Installed item unknown</p>}
        </section>
      ) : null}
      {!searching || parameters.length ? (
        <section className="sec"><h3>Specifications <span className="small muted">{plural(parameters.length, 'item')}</span></h3>
          {parameters.length ? <dl className="kv specifications">{parameters.map(p => (
            <div key={p.code} style={{ display: 'contents' }} data-panel-search-item="">
              <dt title={p.code}>{p.label}</dt>
              <dd>
                <strong>{p.value ?? 'Unresolved'}{p.unit ? ` ${p.unit}` : ''}</strong>{p.condition ? <span className="small muted"> · {p.condition}</span> : null}{p.verification ? <span className="small muted"> · {p.verification}</span> : null}
                {p.sourceNote ? <div className="small">{p.sourceNote}</div> : null}
                {p.observations.map((o, i) => <div className="small muted" key={i}>{o.drawingNumber ?? 'Source observation'}{o.pdfPage ? ` p${o.pdfPage}` : ''}: {o.value}{o.unit ? ` ${o.unit}` : ''}{o.condition ? ` ${o.condition}` : ''} · {o.verification}</div>)}
              </dd>
            </div>
          ))}</dl> : <p className="small muted">No verified specifications recorded for this selection.</p>}
        </section>
      ) : null}
      {!searching || documents.length ? (
        <section className="sec"><h3>Source documents</h3>
          {source?.available ? <DrawingList items={documents} empty="No source documents linked." caption="Equipment source references" /> : <p className="small muted">Source family is not verified for this equipment.</p>}
        </section>
      ) : null}
      {searching && !attributes.length && !installations.length && !positions.length && !parameters.length && !documents.length ? noMatches : null}
    </div>
  );
}

function SparePanel({ data, term, canJobs, canWrite, today, footer, onHistory, historyOpen, noMatches }: {
  data: CurrentState; term: string; canJobs: boolean; canWrite: boolean; today: string; footer: ReactNode; onHistory: (row: SparePartRow) => void; historyOpen: string | null; noMatches: ReactNode;
}) {
  const all = [...(data.rows ?? [])].map((r, i) => [r, i] as const).sort((a, b) => (RANK[a[0].flag ?? ''] ?? 2) - (RANK[b[0].flag ?? ''] ?? 2) || a[1] - b[1]).map(([r]) => r);
  const [flag, setFlag] = useState<'all' | 'overdue' | 'dueSoon'>('all');
  const selectedPart = data.scope === 'part' ? data.targetId : null;
  const [openPos, setOpenPos] = useState<string>(() => historyOpen ?? (all.some((r) => r.position.id === selectedPart) ? selectedPart! : ''));
  const [updating, setUpdating] = useState<SparePartRow | null>(null);
  const [adding, setAdding] = useState(false);
  const overdue = all.filter((r) => r.flag === 'overdue').length, dueSoon = all.filter((r) => r.flag === 'dueSoon').length;
  const activeFlag = flag !== 'all' && !all.some((r) => r.flag === flag) ? 'all' : flag;
  const rows = all.filter((r) => (activeFlag === 'all' || r.flag === activeFlag) && matchesSearch(term, r.position.displayName, r.position.semanticKey, r.position.mainCode, r.position.subCode, spareStatus(r)[0],
    r.sparePartType?.name, r.itemDescription, r.brand, r.modelOrPartNumber, r.serialNumber, r.replacedOn, r.expectedLifeMonths, r.nextPredictedReplacement, r.remarks));
  const selectedRegistered = !!selectedPart && all.some((r) => r.position.id === selectedPart);
  const chip = (v: 'all' | 'overdue' | 'dueSoon', text: string, n: number, cls: string) => (
    <button type="button" className={`tag spare-flag ${cls}`} data-flag={v} aria-pressed={activeFlag === v} disabled={v !== 'all' && !n}
      title={v === 'all' ? 'Show all registered parts' : `Show only ${text} parts`} onClick={() => setFlag(v !== 'all' && activeFlag === v ? 'all' : v)}>{n} {text}</button>
  );
  return (
    <div className="stack">
      {!all.length ? <div className="nonwork"><strong>{data.scope === 'part' || data.notMajorSparePart ? 'Not a major spare part' : 'No major spare parts in this selection'}</strong></div> : (
        <>
          <div className="row spare-flags" role="group" aria-label="Filter spare parts by flag">
            {chip('all', 'registered', all.length, '')}{chip('overdue', 'overdue', overdue, overdue ? 'red' : '')}{chip('dueSoon', 'due soon', dueSoon, dueSoon ? 'gold' : '')}
          </div>
          {rows.length ? (
            <ul className="sp-lines" aria-label="Spare parts">
              {rows.map((r) => {
                const [word, cls] = spareStatus(r);
                const open = openPos === r.position.id;
                const id = `spd-${r.position.id}`;
                const d = r.nextPredictedReplacement ? days(today, r.nextPredictedReplacement) : null;
                const showHistory = canJobs && r.condition === 'replaced';
                return (
                  <li key={r.position.id} className={`sp-row current-spare${RANK[r.flag ?? ''] != null ? ' sp-attention' : ''}${open ? ' is-open' : ''}`} data-pos={r.position.id} data-flag={r.flag ?? 'none'} data-panel-search-item="">
                    <button type="button" className="sp-line" aria-expanded={open} aria-controls={id} onClick={() => setOpenPos(open ? '' : r.position.id)}>
                      <span className="sp-line-label"><strong className="sp-line-name">{r.position.displayName}</strong><span className="sp-line-path"> {r.position.mainCode} / {r.position.subCode}</span></span>
                      <span className={`sp-state ${cls}`}><span className="sp-dot" aria-hidden="true" />{word}</span>
                      <Icon name="chevron-r" className="sp-chev" />
                    </button>
                    <div className="sp-detail" id={id} hidden={!open}>
                      {r.sparePartType || r.position.mainCode ? <p className="sp-detail-meta">{[r.sparePartType?.name, `${r.position.mainCode} / ${r.position.subCode}`].filter(Boolean).join(' · ')}</p> : null}
                      {r.condition ? (
                        <dl className="kv">
                          <dt>Condition</dt><dd>{r.condition === 'original' ? 'Original' : r.replacedPartial ? 'Replaced (partial)' : 'Replaced'}</dd>
                          <dt>Item</dt><dd>{r.itemDescription ?? 'Not recorded'}</dd>
                          <dt>Brand</dt><dd>{r.brand ?? 'Unknown'}</dd>
                          <dt>Model / part no.</dt><dd>{r.modelOrPartNumber ?? 'Unknown'}</dd>
                          <dt>Serial</dt><dd>{r.serialNumber ?? 'Unknown'}</dd>
                          <dt>Replaced</dt><dd>{r.replacedOn ? fmtDate(r.replacedOn) : r.condition === 'original' ? 'Not replaced (Original)' : 'Unknown'}</dd>
                          <dt>Expected life</dt><dd>{r.expectedLifeMonths != null ? `${r.expectedLifeMonths} months (${r.expectedLifeSource === 'position' ? 'set for this equipment' : 'part type default'})` : 'Not set'}</dd>
                          <dt title="Calendar estimate from expected life, not a condition assessment.">Next predicted replacement</dt><dd>{r.nextPredictedReplacement ? `${fmtDate(r.nextPredictedReplacement)}${d !== null ? (d < 0 ? ` (${Math.abs(d)} d ago)` : ` (in ${d} d)`) : ''}` : WHY[r.predictionUnavailableReason ?? ''] ?? 'No prediction'}</dd>
                        </dl>
                      ) : <p className="sp-detail-meta">{WHY[r.predictionUnavailableReason ?? ''] ?? 'Condition not recorded'}</p>}
                      {r.remarks ? <p className="sp-remarks">Remarks: {r.remarks}</p> : null}
                      {(canWrite && canJobs) || showHistory ? (
                        <div className="row spare-actions">
                          {canWrite && canJobs ? <button type="button" className="btn-sm" aria-label={`Update condition for ${r.position.displayName}`} onClick={() => setUpdating(r)}><Icon name="edit" />Update condition</button> : null}
                          {showHistory ? <button type="button" className="btn-sm" aria-label={`Replacement history of ${r.position.displayName}`} aria-expanded={historyOpen === r.position.id} onClick={() => onHistory(r)}><Icon name="history" />History</button> : null}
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
      <div className="row spare-footer">
        {footer}
        {!selectedRegistered && canWrite && canJobs ? <button type="button" className="btn-sm primary" onClick={() => setAdding(true)}><Icon name="plus" />Add spare part</button> : null}
      </div>
      {updating ? <RowPanel row={updating} mode="update" onClose={() => setUpdating(null)} /> : null}
      {adding ? <AddSparePart equipmentId={data.equipmentId} positionId={data.scope === 'part' && data.targetId ? data.targetId : ''} onDone={() => setAdding(false)} /> : null}
    </div>
  );
}

function SpecialPanel({ data, term, canJobs, managementOnly, jobsLink, onAddJob, noMatches }: {
  data: CurrentState; term: string; canJobs: boolean; managementOnly: boolean; jobsLink: string; onAddJob: (() => void) | null; noMatches: ReactNode;
}) {
  const [filter, setFilter] = useState<'all' | 'open' | 'completed'>('all');
  const list = data.jobs ?? [];
  const open = list.filter((j) => j.workStatus !== 'completed').length, done = list.length - open;
  const shown = list.filter((j) => (filter === 'all' || (filter === 'open' ? j.workStatus !== 'completed' : j.workStatus === 'completed')) && matchesSearch(term, j.number, j.title, j.kind, j.workStatus, j.plannedOn, j.completedOn));
  const KIND: Record<string, string> = { repair: 'Repair', replacement: 'Replacement', project: 'Project' };
  return (
    <div className="stack current-special">
      <div className="special-filters" role="group" aria-label="Special job status filters">
        {([['all', 'All', list.length], ['open', 'Open', open], ['completed', 'Completed', done]] as const).map(([v, label, n]) => <button key={v} type="button" aria-pressed={filter === v} onClick={() => setFilter(v)}>{label}<b>{n}</b></button>)}
      </div>
      {list.length === 0 ? <div className="nonwork"><strong>No special jobs</strong></div> : shown.length === 0 ? noMatches : (
        <ul className="tl current-job-list">
          {shown.map((j) => {
            const state = j.workStatus === 'completed' ? 'Completed' : j.workStatus === 'current' ? 'Current' : 'Pending';
            return (
              <li key={j.id} className="eq-current-card" data-current-job={j.workStatus} data-panel-search-item="" aria-label={`${j.number} ${j.title}`}>
                <div className="current-job-head">
                  {canJobs ? <Link className="current-job-title" to={`/eq/jobs/special/${j.id}`} title={`${j.number} · Open job details`}>{j.title}</Link> : <strong className="current-job-title" title={j.number}>{j.title}</strong>}
                  <span className={`current-job-status ${j.workStatus === 'completed' ? 'completed' : j.workStatus === 'current' ? 'current' : 'open'}`}><span className="sp-dot" aria-hidden="true" />{state}</span>
                </div>
                <p className="current-job-meta"><span className="current-job-kind">{KIND[j.kind] ?? j.kind}</span> · {j.number}</p>
                <p className="current-job-date"><Icon name="clock" />{j.workStatus === 'completed' ? `Completed ${fmtDate(j.completedOn)}` : j.plannedOn ? `Planned ${fmtDate(j.plannedOn)}` : 'No planned date'}</p>
              </li>
            );
          })}
        </ul>
      )}
      {data.moreCompleted ? <p className="small muted">Only the most recent completed jobs are listed here; the rest are in Jobs.</p> : null}
      <div className="special-footer">
        <span className="special-result" role="status" aria-live="polite">{plural(list.length, 'special job')}</span>
        {canJobs && !managementOnly ? <Link to={jobsLink}>View in Jobs<Icon name="ext" /></Link> : null}
      </div>
      {onAddJob ? <button type="button" className="btn-sm" onClick={onAddJob}><Icon name="plus" />Add special job here</button> : null}
    </div>
  );
}
