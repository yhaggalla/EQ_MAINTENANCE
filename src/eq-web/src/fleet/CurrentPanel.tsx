import { useState } from 'react';
import { Link } from 'react-router';
import { Field, Pill } from '../admin/common';
import { DrawingList, KIND_TEXT } from '../files/FileViews';
import { RowPanel } from '../jobs/SparePartsPart';
import type { SparePartRow } from '../jobs/types';
import type { CurrentState } from './types';
import { matchesSearch } from './workbook';

const spareLabel = (row: SparePartRow) => row.flag === 'overdue' ? 'Overdue'
  : row.condition === 'original' ? 'Original' : row.condition === 'replaced' ? 'Replaced' : 'Not recorded';

export function CurrentPanel({ data, canJobs, canWrite, onPart }: {
  data: CurrentState;
  canJobs: boolean;
  canWrite: boolean;
  onPart: (id: string) => void;
}) {
  const [term, setTerm] = useState('');
  const [history, setHistory] = useState<SparePartRow | null>(null);
  const searching = !!term.trim();
  const search = (label: string) => (
    <Field label={label}>
      <input type="search" value={term} onChange={event => setTerm(event.target.value)} />
    </Field>
  );
  const noMatches = <p className="placeholder" role="status">No matches in this selection.</p>;

  if (data.tab === 'spare-parts') {
    const rows = (data.rows ?? []).filter(row => matchesSearch(term, row.position.displayName, row.position.semanticKey,
      row.position.mainCode, row.position.subCode, spareLabel(row), row.sparePartType?.name,
      row.itemDescription, row.brand, row.modelOrPartNumber, row.serialNumber, row.replacedOn,
      row.expectedLifeMonths, row.nextPredictedReplacement, row.remarks));
    return (
      <>
        {search('Search spare parts')}
        {rows.map(row => (
          <details className="current-spare" key={row.position.id}>
            <summary>
              <span>{row.position.displayName}</span>
              <Pill tone={row.flag === 'overdue' ? 'danger' : 'neutral'}>{spareLabel(row)}</Pill>
            </summary>
            <dl className="work-facts">
              <dt>Item</dt><dd>{row.itemDescription ?? 'Not recorded'}</dd>
              <dt>Brand</dt><dd>{row.brand ?? 'Unknown'}</dd>
              <dt>Model / part no.</dt><dd>{row.modelOrPartNumber ?? 'Unknown'}</dd>
              <dt>Serial</dt><dd>{row.serialNumber ?? 'Unknown'}</dd>
              <dt>Replaced</dt><dd>{row.replacedOn ?? 'Not recorded'}</dd>
              <dt>Expected life</dt><dd>{row.expectedLifeMonths ? `${row.expectedLifeMonths} months` : 'Not set'}</dd>
              <dt>Next predicted</dt><dd>{row.nextPredictedReplacement ?? 'Unavailable — date or expected life not recorded'}</dd>
              <dt>Remarks</dt><dd>{row.remarks ?? '—'}</dd>
            </dl>
            {canJobs && row.condition === 'replaced' ? (
              <button type="button" className="btn btn-small" onClick={() => setHistory(row)}>History</button>
            ) : null}
            {canJobs && canWrite ? (
              <Link className="btn btn-small" to={`/eq/jobs/spare-parts?equipment=${data.equipmentId}&q=${encodeURIComponent(row.position.semanticKey)}`}>
                Update condition
              </Link>
            ) : null}
          </details>
        ))}
        {!rows.length && (searching ? noMatches : <p className="placeholder">
          {data.notMajorSparePart ? 'This position is not designated as a major spare part.' : 'No major spare parts recorded in this selection.'}
        </p>)}
        {canJobs && canWrite ? <Link className="btn" to={`/eq/jobs/spare-parts?equipment=${data.equipmentId}`}>Add spare part</Link> : null}
        {history ? (
          <div className="spare-history-float" role="region" aria-label="Selected spare replacement history">
            <RowPanel row={history} mode="history" onClose={() => setHistory(null)} />
          </div>
        ) : null}
      </>
    );
  }
  if (data.tab === 'special') {
    const jobs = (data.jobs ?? []).filter(job => matchesSearch(term, job.number, job.title, job.kind,
      job.workStatus, job.plannedOn, job.completedOn));
    return (
      <>
        {search('Search projects and special jobs')}
        {jobs.map(job => (
          <article className="admin-subcard" key={job.id}>
            <strong>{canJobs ? <Link to={`/eq/jobs/special/${job.id}`}>{job.number}</Link> : job.number}</strong>
            <p>{job.title}</p>
            <Pill>{job.workStatus}</Pill>
            <p className="small">{job.completedOn ? `Completed ${job.completedOn}`
              : job.plannedOn ? `Planned ${job.plannedOn}` : 'Planned date not recorded'}</p>
          </article>
        ))}
        {!jobs.length && (searching ? noMatches : <p className="placeholder">No shown special jobs in this selection.</p>)}
        {data.moreCompleted ? <p className="small">Older completed summaries are available in Jobs.</p> : null}
      </>
    );
  }

  const attributes = data.attributes ? [
    ['Commissioned', data.attributes.commissionedOn ?? 'Unknown'],
    ['Manufacturer', data.attributes.manufacturer ?? 'Unknown'],
    ['Serial', data.attributes.serialNumber ?? 'Unknown'],
  ].filter(([label, value]) => matchesSearch(term, label, value)) : [];
  const installations = (data.currentInstallations ?? []).filter(i => matchesSearch(term,
    i.itemDescription, i.quantity, i.uom, i.manufacturer, i.modelOrPartNumber, i.serialNumber));
  const positions = (data.componentPositions ?? []).filter(p => matchesSearch(term, p.name, p.semanticKey, p.workbookRow));
  const parameters = (data.parameters ?? []).filter(p => matchesSearch(term, p.code, p.label, p.value, p.unit,
    p.condition, p.verification, p.sourceNote, ...p.observations.flatMap(o => [o.drawingNumber, o.pdfPage, o.value, o.unit, o.condition, o.verification])));
  const source = data.sourceReferences;
  const documents = (source?.available ? (source.position.length ? source.position : source.family) : [])
    .filter(d => matchesSearch(term, d.drawingNumber, d.title, d.fileName, KIND_TEXT[d.kind],
      ...(d.pages ?? d.referencedPages ?? [])));
  return (
    <>
      {search('Search technical records')}
      {attributes.length ? <dl className="work-facts">
        {attributes.map(([label, value]) => <div className="technical-fact" key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl> : null}
      {data.componentPositions && (!searching || positions.length > 0) ? (
        <>
          <h3>Component positions</h3>
          {positions.length ? <ul className="technical-components">{positions.map(p => (
            <li key={p.id}><button type="button" className="link-button" onClick={() => onPart(p.id)}>{p.name}</button>
              {p.workbookRow ? <small className="muted"> · Workbook row {p.workbookRow}</small> : null}
            </li>
          ))}</ul> : <p>No installed positions recorded in this group.</p>}
        </>
      ) : null}
      {data.currentInstallations && (!searching || installations.length > 0) ? (
        <>
          <h3>Installed item</h3>
          {installations.length ? installations.map(i => (
            <p key={i.id}>{i.itemDescription} · {i.quantity} {i.uom} · {i.manufacturer ?? 'Brand unknown'} · {i.modelOrPartNumber ?? 'Model unknown'} · {i.serialNumber ?? 'Serial unknown'}</p>
          )) : <p>Installed item unknown</p>}
        </>
      ) : null}
      {!searching || parameters.length ? (
        <>
          <h3>Specifications</h3>
          {parameters.length ? <dl className="specifications">{parameters.map(p => (
            <div key={p.code}>
              <dt>{p.label}</dt>
              <dd>
                <strong>{p.value ?? 'Unresolved'} {p.unit}</strong> <span className="small">{p.condition} · {p.verification}</span>
                {p.sourceNote ? <p className="small">{p.sourceNote}</p> : null}
                {p.observations.map((o, i) => (
                  <p className="small muted" key={i}>{o.drawingNumber ?? 'Source observation'}{o.pdfPage ? ` p.${o.pdfPage}` : ''}: {o.value} {o.unit} {o.condition} · {o.verification}</p>
                ))}
              </dd>
            </div>
          ))}</dl> : <p>No verified specifications recorded for this selection.</p>}
        </>
      ) : null}
      {!searching || documents.length ? (
        <>
          <h3>Source documents</h3>
          {source?.available ? <DrawingList items={documents} empty="No source documents linked." caption="Equipment source references" />
            : <p>Source family is not verified for this equipment.</p>}
        </>
      ) : null}
      {searching && !attributes.length && !installations.length && !positions.length && !parameters.length && !documents.length && noMatches}
    </>
  );
}
