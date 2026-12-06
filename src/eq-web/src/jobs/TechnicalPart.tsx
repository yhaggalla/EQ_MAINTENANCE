import { SearchableSelect } from '../ui/SearchableSelect';
import { useState } from 'react';
import { ApprovalBadge } from '../approvals/ApprovalsPage';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { ApiError } from '../api/errors';
import { ErrorState, LoadingState } from '../app/states';
import { Field, ProblemText, useAdmin, useCommand } from '../admin/common';
import { Dialog, Icon, Notice, fmtInstant, plural } from '../ui/u1';
import { WORK_KEY, WorkUnavailable, codeWords, useWork, useWorkCommand, useWorkRights, useWorkSession } from './common';
import { JobsFrame } from './JobsFrame';

interface ValueView { id: string; value: string | number | null; unit: string | null; basis: string; reason: string; sourceNote: string | null; by: { profileId: string; displayName: string }; utc: string; supersededUtc: string | null }
interface Observation { id: string; value: string | number | null; unit: string | null; condition: string | null; drawingNumber: string | null; pdfPage: number | null; verification: string; sources: Array<{ documentNumber: string; pdfPage: number | null; locator: string | null }> }
export interface TechItem {
  code: string; label: string; unit: string | null; use: string; dataType: string; origin: string; condition: string | null; mechanismCode: string | null; conflict: boolean;
  effective: { value: string | number | null; unit: string | null; basis: string }; observations: Observation[]; current: ValueView | null; history: ValueView[];
}
interface TechData { models: Array<{ id: string; code: string; name: string }>; model: { id: string; code: string; name: string } | null; note?: string; groups: Array<{ code: string; title: string; parameterCodes: string[] }>; items: TechItem[] }

const BASIS: Record<string, string> = { recordedValue: 'Recorded value', adminEntered: 'Admin value', resolvedConflict: 'Admin decision', equipmentOverride: 'Equipment override' };
const unitOf = (u: string | null) => (u ? ` ${u}` : '');
const refText = (o: Observation) => {
  const first = o.sources[0];
  const main = o.drawingNumber ? `${o.drawingNumber}${o.pdfPage ? ` p${o.pdfPage}` : ''}` : first ? `${first.documentNumber}${first.pdfPage ? ` p${first.pdfPage}` : ''}` : 'Source';
  const more = o.sources.slice(o.drawingNumber ? 0 : 1).filter((s) => s.documentNumber !== o.drawingNumber).map((s) => `${s.documentNumber}${s.pdfPage ? ` p${s.pdfPage}` : ''}${s.locator ? ` (${s.locator})` : ''}`);
  return [main, ...more].join('; ');
};

/**
 * EQ Jobs > Technical data (U2-C02; U1-approved 2026-11-21 addition, D-245; D-353): the model family's specification register with
 * source observations. Admin and EQ Team record a value with a reason and an optional source; the original observations stay
 * beside it and earlier values keep their actor and time. Parameters whose source observations differ in value or unit, or state two
 * different non-blank conditions, are an Admin decision (D-217; equal value and unit agree with the same or a blank condition, D-380)
 * and definitions stay in
 * Admin (D-152). Admin gets "Resolve..." / "Revise decision" on such a conflict here, which records the existing Admin decision
 * (POST /admin/parameters/values, admin.access; Repair-U2c F5, prototype views-admin.js parametersSection). Management and other readers
 * see the same table without actions.
 */
export function TechnicalPart() {
  const work = useWork();
  const rights = useWorkRights();
  const session = useWorkSession();
  const isAdmin = session.access.features.includes('admin.access');
  const [params, setParams] = useSearchParams();
  const model = params.get('model') ?? '';
  const [show, setShow] = useState('all');
  const [search, setSearch] = useState('');
  const [flipped, setFlipped] = useState<Set<string>>(() => new Set());
  const flip = (key: string) => setFlipped((prev) => { const n = new Set(prev); if (n.has(key)) n.delete(key); else n.add(key); return n; });
  const [editing, setEditing] = useState<TechItem | null>(null);
  const [resolving, setResolving] = useState<TechItem | null>(null);
  const data = useQuery({ queryKey: [...WORK_KEY, 'technical-data', model], queryFn: ({ signal }) => work!.get<TechData>(`/eq/technical-data${model ? `?model=${model}` : ''}`, signal), enabled: !!work });
  const d = data.data;
  const group = d?.groups.find((g) => `group:${g.code}` === show);
  const terms = search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const shown = (d?.items ?? []).filter((p) => show === 'all' ? true : show === 'reference' ? p.origin !== 'componentReference' && p.origin !== 'admin'
    : show === 'admin' ? p.origin === 'admin' : show === 'conflicts' ? p.conflict && !p.current : show === 'recorded' ? !!p.current : group ? group.parameterCodes.includes(p.code) : true)
    .filter((p) => { const text = [p.label, p.code, p.condition, p.unit, p.effective.value].join(' ').toLowerCase(); return terms.every((t) => text.includes(t)); });
  const write = rights.write;
  // UI-13 (D-586): parameters are grouped by their component group (the first one that lists them; without groups, by main
  // mechanism). A long list starts folded to the group headers; the main parameters stay open and a search opens all.
  const techGroups: Array<{ key: string; title: string; items: TechItem[] }> = [];
  for (const p of shown) {
    const component = d?.groups.find((x) => x.parameterCodes.includes(p.code));
    const key = component ? `c:${component.code}` : p.mechanismCode ? `m:${p.mechanismCode}` : '';
    let g = techGroups.find((x) => x.key === key);
    if (!g) { g = { key, title: component ? component.title : p.mechanismCode ? `Main mechanism ${p.mechanismCode}` : 'Main and family parameters', items: [] }; techGroups.push(g); }
    g.items.push(p);
  }
  techGroups.sort((a, b) => Number(b.key === '') - Number(a.key === '')); // the main parameters first
  const grouped = techGroups.length > 1;
  const foldTech = grouped && shown.length > 60 && terms.length === 0;
  const techFolded = (key: string) => (foldTech && key !== '') !== flipped.has(key);
  const cols = write ? 6 : 5;

  return (
    <JobsFrame part="technical">
      {!work ? <WorkUnavailable /> : data.isPending ? <LoadingState label="Loading technical data" /> : data.isError ? <ErrorState error={data.error} onRetry={() => void data.refetch()} /> : !d!.model ? (
        <div className="panel empty"><Icon name="info" /><p>No model family has technical data yet. An Admin imports the reference specifications.</p></div>
      ) : (
        <div className="stack technical-data">
          <div className="row between"><h2>Technical data</h2>{d!.models.length > 1 ? (
            <div className="field"><label htmlFor="tech-model">Model family</label><SearchableSelect id="tech-model" value={d!.model.id} onChange={(e) => { const p = new URLSearchParams(params); p.set('model', e.target.value); setParams(p); }}>{d!.models.map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}</SearchableSelect></div>
          ) : null}</div>
          <Notice tone="info"><p>These specifications apply to the {d!.model.code} model family. Recorded values appear alongside the source observations and earlier values stay in history.</p></Notice>
          <div className="row">
            <div className="field"><label htmlFor="tech-show">Show</label>
              <SearchableSelect id="tech-show" value={show} onChange={(e) => setShow(e.target.value)}>
                <option value="reference">Major and family parameters</option>
                <option value="conflicts">Unresolved source conflicts</option>
                <option value="recorded">Parameters with a recorded value</option>
                <option value="admin">Admin-entered specifications</option>
                <option value="all">All parameters ({d!.items.length})</option>
                {d!.groups.length ? <optgroup label="Component groups">{d!.groups.map((g) => <option key={g.code} value={`group:${g.code}`}>{g.title}</option>)}</optgroup> : null}
              </SearchableSelect>
            </div>
            <div className="field"><label htmlFor="tech-search">Search</label><input id="tech-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} autoComplete="off" /></div>
            <span className="small muted" role="status">{plural(shown.length, 'parameter')}</span>
            {grouped ? <><button type="button" className="btn-sm" onClick={() => setFlipped(new Set(foldTech ? techGroups.map((g) => g.key).filter(Boolean) : []))}>Expand all</button><button type="button" className="btn-sm" onClick={() => setFlipped(new Set(foldTech ? [''] : techGroups.map((g) => g.key)))}>Collapse all</button></> : null}
          </div>
          <p className="small muted" data-testid="tech-legend"><strong>Use:</strong> Major = a main parameter of the equipment; Technical = supporting detail. <strong>State:</strong> Source value = taken from the drawing or manual; Recorded value / Admin value = entered in this application; Unresolved conflict = the sources disagree and an Admin decides.</p>
          {shown.length === 0 ? <div className="panel empty"><p>No technical data matches.</p></div> : (
            <div className="panel table-wrap">
              <table data-testid="technical-data">
                <caption className="sr-only">Source parameters of {d!.model.code}</caption>
                <thead><tr>{['Parameter', 'Observations', 'Condition', 'Use', 'State', ...(write ? ['Action'] : [])].map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
                <tbody>
                  {techGroups.flatMap((g) => [grouped ? (
                    <tr key={`g-${g.key}`} className="grp-row" data-tech-group={g.key}><th colSpan={cols} scope="colgroup">
                      <button type="button" className="btn-sm grp-fold" aria-expanded={!techFolded(g.key)} aria-label={`${techFolded(g.key) ? 'Show' : 'Hide'} the parameters of ${g.title}`} onClick={() => flip(g.key)}><span aria-hidden="true">{techFolded(g.key) ? '▸' : '▾'}</span></button>
                      {' '}{g.title} <span className="g-n">{g.items.length}</span>
                    </th></tr>
                  ) : null, ...(grouped && techFolded(g.key) ? [] : g.items).flatMap((p) => {
                    const res = p.current;
                    const rows = [
                      <tr key={p.code} data-param={p.code}>
                        <th scope="row">{p.label}{p.origin === 'admin' ? <div><span className="tag gold">Admin-entered</span></div> : null}</th>
                        <td>{p.origin === 'admin' && p.observations.length === 0 ? <span className="small muted">No drawing observation</span> : p.observations.map((o) => <div key={o.id}>{o.value}{unitOf(o.unit ?? p.unit)} <span className="small muted">{refText(o)}</span></div>)}</td>
                        <td className="small">{p.condition ?? ''}</td>
                        <td>{codeWords(p.use)}{p.mechanismCode && !grouped ? ` · main ${p.mechanismCode}` : ''}</td>
                        <td>
                          {p.conflict && !res ? <span className="tag red">Unresolved conflict</span> : res ? <span className="tag green">{BASIS[res.basis] ?? res.basis}: {res.value}{unitOf(p.unit)}</span> : <span className="tag">Source value</span>}
                          <ApprovalBadge target={`parameter:${d!.model!.id}:${p.code}`} />
                          {res?.sourceNote ? <div className="small muted">Source: {res.sourceNote}</div> : null}
                          {res ? <div className="small muted">{res.by.displayName} · {fmtInstant(res.utc)}<div>{res.reason}</div></div> : null}
                        </td>
                        {write ? <td style={{ whiteSpace: 'nowrap' }}>{p.conflict ? (isAdmin ? <button type="button" className="btn-sm" onClick={() => setResolving(p)}>{res ? 'Revise decision' : 'Resolve...'}<span className="sr-only"> for {p.label}</span></button> : <span className="small muted">Admin decision</span>)
                          : <button type="button" className="btn-sm" onClick={() => setEditing(p)}>Adjust value<span className="sr-only"> of {p.label}</span></button>}</td> : null}
                      </tr>,
                    ];
                    if (p.history.length) rows.push(
                      <tr key={`${p.code}-h`} className="hist-row" data-param-hist={p.code}><td colSpan={cols}>
                        <details><summary>Earlier values and edits ({p.history.length})</summary>
                          <ul className="tl">{p.history.map((x) => <li key={x.id} className="status"><span className="small"><s>{x.value}{unitOf(x.unit ?? p.unit)}</s> {BASIS[x.basis] ?? x.basis} {fmtInstant(x.utc)} by {x.by.displayName}{x.reason ? ` (${x.reason})` : ''}{x.sourceNote ? `, source ${x.sourceNote}` : ''}{x.supersededUtc ? `; superseded ${fmtInstant(x.supersededUtc)}` : ''}</span></li>)}</ul>
                        </details>
                      </td></tr>,
                    );
                    return rows;
                  })])}
                </tbody>
              </table>
            </div>
          )}
          {editing ? <ValueDialog item={editing} modelId={d!.model.id} modelCode={d!.model.code} onClose={() => setEditing(null)} /> : null}
          {resolving ? <ResolveDialog item={resolving} modelId={d!.model.id} onClose={() => setResolving(null)} /> : null}
        </div>
      )}
    </JobsFrame>
  );
}

function ValueDialog({ item: p, modelId, modelCode, onClose }: { item: TechItem; modelId: string; modelCode: string; onClose: () => void }) {
  const [f, setF] = useState({ value: String(p.effective.value ?? ''), source: '', reason: '' });
  const save = useWorkCommand((w, body: object) => w.command('POST', '/eq/technical-data/values', body), onClose);
  const numeric = p.dataType === 'number' || p.observations.some((o) => typeof o.value === 'number');
  const conflict = save.error instanceof ApiError && save.error.status === 409;
  const submit = () => save.mutate({ modelId, parameterCode: p.code, value: f.value, sourceNote: f.source || null, reason: f.reason, expectedCurrentValueId: p.current?.id ?? null });
  return (
    <Dialog title={`${p.current ? 'Change value' : 'Set value'} - ${p.label}`} onClose={onClose} labelledBy="tech-value-title"
      foot={<><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary" disabled={save.isPending || !f.value.trim() || !f.reason.trim()} onClick={submit}>{save.isPending ? 'Working...' : 'Record value'}</button></>}>
      <Notice tone="info"><p>{p.observations.length ? `Drawing observation: ${p.observations.map((o) => `${o.value}${unitOf(o.unit ?? p.unit)} (${refText(o)})`).join('; ')}. It stays visible beside the recorded value. ` : ''}{p.current ? `Current value ${p.current.value}${unitOf(p.unit)} is kept as an earlier value. ` : ''}The value applies to the {modelCode} model scope.</p></Notice>
      <Field label={`Value${p.unit ? ` (${p.unit})` : ''} *`} hint={numeric ? 'Enter a number in the stated unit.' : undefined}><input value={f.value} maxLength={100} inputMode={numeric ? 'decimal' : undefined} onChange={(e) => setF({ ...f, value: e.target.value })} /></Field>
      <Field label="Source (optional)" hint="Drawing number and page, manual, measurement or another reference."><input value={f.source} maxLength={300} onChange={(e) => setF({ ...f, source: e.target.value })} /></Field>
      <Field label="Reason / technical decision reference *"><textarea rows={2} value={f.reason} maxLength={500} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
      <ProblemText error={save.error} />
      {conflict ? <p className="small">Close this dialog to load the latest value, then decide again.</p> : null}
    </Dialog>
  );
}

/**
 * Admin source-conflict decision from EQ Jobs (prototype dialogs.js resolveParam): the observations stay listed; the chosen value and a
 * reason are recorded through the existing Admin decision (POST /admin/parameters/values, scope equipmentModel, admin.access only) exactly
 * as Admin > Specifications does; a value equal to an observation keeps that observation as the selected source.
 */
function ResolveDialog({ item: p, modelId, onClose }: { item: TechItem; modelId: string; onClose: () => void }) {
  const admin = useAdmin();
  const [f, setF] = useState({ value: '', reason: '' });
  const [errors, setErrors] = useState<{ value?: string; reason?: string }>({});
  const save = useCommand((a, body: object) => a.command('POST', '/admin/parameters/values', body), [[...WORK_KEY, 'technical-data'], ['admin']], onClose);
  const numeric = p.dataType === 'number' || p.observations.some((o) => typeof o.value === 'number');
  const submit = () => {
    const value = f.value.trim(), reason = f.reason.trim();
    const found = { value: !value ? 'Enter the chosen value.' : numeric && !Number.isFinite(Number(value)) ? 'Enter a number in the stated unit.' : undefined, reason: reason ? undefined : 'Enter the reason / technical decision reference.' };
    setErrors(found); if (found.value || found.reason) return;
    const chosen = p.observations.find((o) => String(o.value) === (numeric ? String(Number(value)) : value));
    save.mutate({ parameterCode: p.code, scopeType: 'equipmentModel', scopeId: modelId, numericValue: numeric ? Number(value) : null, textValue: numeric ? null : value,
      unit: chosen?.unit ?? p.unit, condition: chosen?.condition ?? p.condition, selectedObservationId: chosen?.id ?? null, reason });
  };
  return (
    <Dialog title={`Resolve source conflict - ${p.label}`} onClose={onClose} labelledBy="tech-resolve-title"
      foot={<><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary" disabled={save.isPending || !admin} onClick={submit}>{save.isPending ? 'Working...' : 'Record decision'}</button></>}>
      <Notice tone="warn"><p>Original observations stay visible. Your decision applies to this model only; past work and model history stay unchanged.</p></Notice>
      <ul style={{ margin: 0, paddingLeft: '1.1rem' }}>{p.observations.map((o) => <li key={o.id}>{o.value}{unitOf(o.unit ?? p.unit)}{o.condition ? ` (${o.condition})` : ''} - {refText(o)}</li>)}</ul>
      {p.current ? <p className="small muted" style={{ margin: 0 }}>Current decision {p.current.value}{unitOf(p.unit)} by {p.current.by.displayName} is kept as an earlier value.</p> : null}
      <Field label={`Chosen value${p.unit ? ` (${p.unit})` : ''} *`} id="rp-val" error={errors.value}><input value={f.value} maxLength={100} inputMode={numeric ? 'decimal' : undefined} onChange={(e) => setF({ ...f, value: e.target.value })} /></Field>
      <Field label="Reason / technical decision reference *" id="rp-reason" error={errors.reason}><textarea rows={2} value={f.reason} maxLength={500} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
      <ProblemText error={save.error} />
    </Dialog>
  );
}
