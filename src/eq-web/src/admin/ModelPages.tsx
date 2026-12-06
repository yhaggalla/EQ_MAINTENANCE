import { SearchableSelect } from '../ui/SearchableSelect';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, NavLink, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, LoadingState } from '../app/states';
import { AdminUnavailable, Field, Pill, ProblemText, ReasonAction, useAdmin, useCommand } from './common';
import type { Applicability, ApplicabilityEntry, EquipmentModel, EquipmentType, ModelParameters, ParameterItem, SparePartType, TemplateList, TemplateView } from './types';

const MODELS_KEY = ['admin', 'models'] as const;
const TYPES_KEY = ['admin', 'types'] as const;

/** Admin > EQ setup > Models and specifications (S01): equipment types, model families, and the way into each model's Specifications. */
export function ModelsPage() {
  const admin = useAdmin();
  const types = useQuery({ queryKey: TYPES_KEY, queryFn: ({ signal }) => admin!.get<EquipmentType[]>('/equipment-types', signal), enabled: !!admin });
  const models = useQuery({ queryKey: MODELS_KEY, queryFn: ({ signal }) => admin!.get<EquipmentModel[]>('/equipment-models', signal), enabled: !!admin });
  if (!admin) return <AdminUnavailable />;
  return (
    <section className="admin-page" aria-labelledby="models-title">
      <h1 id="models-title">Models and specifications</h1>
      <p className="muted">Equipment types and model families. Open a model for its position templates, applicability and Specifications (the source parameters from the drawings).</p>
      <div className="admin-card">
        <h2>Equipment types</h2>
        {types.isPending ? <LoadingState /> : types.isError ? <ErrorState error={types.error} /> : (
          <table className="admin-table compact">
            <thead><tr><th>Code</th><th>Name</th><th>Active</th><th>Origin</th><th>Actions</th></tr></thead>
            <tbody>{types.data.map((t) => <TypeRow key={t.id} t={t} />)}</tbody>
          </table>
        )}
        <AddType />
      </div>
      <div className="admin-card">
        <h2>Model families and templates</h2>
        <p className="muted">A model holds applicability, position templates and drawing-family parameters. It is associated with equipment only by an explicit Admin action after review.</p>
        {models.isPending ? <LoadingState /> : models.isError ? <ErrorState error={models.error} /> : (
          <table className="admin-table" data-testid="models-table">
            <thead><tr><th>Code</th><th>Type</th><th>Status</th><th>Templates</th><th>Applicable subs</th><th>Equipment</th><th>Open</th></tr></thead>
            <tbody>{models.data.map((m) => (
              <tr key={m.id}>
                <td><Link to={`/admin/eq/models/${m.id}/templates`}>{m.code}</Link><div className="muted small">{m.name}</div></td>
                <td>{m.type.code}</td>
                <td><Pill tone={m.status === 'active' ? 'ok' : m.status === 'draft' ? 'warn' : 'muted'}>{m.status}</Pill></td>
                <td>{m.counts.confirmedTemplates} confirmed, {m.counts.draftTemplates} draft</td>
                <td>{m.counts.applicableSubs}</td>
                <td>{m.counts.associatedEquipment}</td>
                <td><Link to={`/admin/eq/models/${m.id}/parameters`}>Specifications <span className="sr-only">of {m.code}</span></Link></td>
              </tr>
            ))}</tbody>
          </table>
        )}
        <AddModel types={types.data ?? []} />
      </div>
    </section>
  );
}

function TypeRow({ t }: { t: EquipmentType }) {
  const toggle = useCommand((a, reason: string) => a.command('POST', `/admin/equipment-types/${t.id}/${t.active ? 'deactivate' : 'activate'}`, { version: t.version, reason }), [TYPES_KEY]);
  return (
    <tr>
      <td><code>{t.code}</code></td><td>{t.name}</td><td>{t.active ? 'Yes' : 'No'}</td><td>{t.origin === 'referenceImport' ? 'Reference import' : t.origin === 'admin' ? 'Admin-added' : t.origin}</td>
      <td><ReasonAction label={t.active ? 'Deactivate' : 'Activate'} onSubmit={(r) => toggle.mutate(r)} />{toggle.error ? <ProblemText error={toggle.error} /> : null}</td>
    </tr>
  );
}

function AddType() {
  const [form, setForm] = useState({ code: '', name: '' });
  const add = useCommand((a, body: object) => a.command('POST', '/admin/equipment-types', body), [TYPES_KEY], () => setForm({ code: '', name: '' }));
  return (
    <form className="admin-inline-form" onSubmit={(e) => { e.preventDefault(); add.mutate({ code: form.code, name: form.name }); }}>
      <Field label="New type code"><input value={form.code} maxLength={16} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
      <Field label="Name"><input value={form.name} maxLength={200} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
      <button type="submit" className="btn" disabled={add.isPending || !form.code || !form.name}>Add type</button>
      <ProblemText error={add.error} />
    </form>
  );
}

function AddModel({ types }: { types: EquipmentType[] }) {
  const [form, setForm] = useState({ code: '', name: '', equipmentTypeId: '' });
  const add = useCommand((a, body: object) => a.command('POST', '/admin/equipment-models', body), [MODELS_KEY], () => setForm({ code: '', name: '', equipmentTypeId: '' }));
  return (
    <form className="admin-inline-form" onSubmit={(e) => { e.preventDefault(); add.mutate({ ...form, equipmentTypeId: form.equipmentTypeId || null }); }}>
      <Field label="New model code"><input value={form.code} maxLength={32} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
      <Field label="Name"><input value={form.name} maxLength={200} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
      <Field label="Type">
        <SearchableSelect value={form.equipmentTypeId} onChange={(e) => setForm({ ...form, equipmentTypeId: e.target.value })}>
          <option value="">Choose</option>{types.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.code}</option>)}
        </SearchableSelect>
      </Field>
      <button type="submit" className="btn" disabled={add.isPending || !form.code || !form.name}>Add model (draft)</button>
      <ProblemText error={add.error} />
    </form>
  );
}

/** One model: templates (review list), applicability, source parameters. */
export function ModelDetailPage() {
  const { modelId = '', part = 'templates' } = useParams();
  const admin = useAdmin();
  const model = useQuery({ queryKey: [...MODELS_KEY, modelId], queryFn: ({ signal }) => admin!.get<EquipmentModel>(`/equipment-models/${modelId}`, signal), enabled: !!admin });
  if (!admin) return <AdminUnavailable />;
  if (model.isPending) return <LoadingState label="Loading model" />;
  if (model.isError) return <ErrorState error={model.error} onRetry={() => void model.refetch()} />;
  const m = model.data;
  return (
    <section className="admin-page" aria-labelledby="model-title">
      <p><Link to="/admin/eq/models">Models and specifications</Link></p>
      <h1 id="model-title">{m.code} <Pill tone={m.status === 'active' ? 'ok' : m.status === 'draft' ? 'warn' : 'muted'}>{m.status}</Pill></h1>
      <p className="muted">{m.type.name} model. {m.name}. Template revision {m.templateRevision}. {m.counts.associatedEquipment} equipment associated.</p>
      <ModelStatus m={m} />
      <nav className="subtabs model-tabs" aria-label="Model sections">
        <NavLink to={`/admin/eq/models/${m.id}/templates`}>Position templates</NavLink>
        <NavLink to={`/admin/eq/models/${m.id}/applicability`}>Applicability</NavLink>
        <NavLink to={`/admin/eq/models/${m.id}/parameters`}>Specifications</NavLink>
      </nav>
      {part === 'applicability' ? <ApplicabilityEditor modelId={m.id} /> : part === 'parameters' ? <><ModelSwitcher modelId={m.id} /><ParametersPanel modelId={m.id} /></> : <TemplatesPanel m={m} />}
    </section>
  );
}

function ModelStatus({ m }: { m: EquipmentModel }) {
  const change = useCommand((a, x: { to: string; reason: string }) => a.command('POST', `/admin/equipment-models/${m.id}/${x.to}`, { version: m.version, reason: x.reason }), [MODELS_KEY]);
  return (
    <div className="admin-actions">
      {m.status !== 'active' ? <ReasonAction label="Activate model" onSubmit={(reason) => change.mutate({ to: 'activate', reason })} /> : null}
      {m.status !== 'retired' ? <ReasonAction label="Retire model" danger onSubmit={(reason) => change.mutate({ to: 'retire', reason })} /> : null}
      <span className="muted small">Activation needs confirmed templates on applicable sub mechanisms.</span>
      <ProblemText error={change.error} />
    </div>
  );
}

function sourceText(t: TemplateView): string {
  const refs = t.sources.provenance?.sources ?? [];
  const drawings = refs.filter((r) => r.drawing).map((r) => `${r.drawing}${r.pdfPage ? ` p${r.pdfPage}` : ''}`);
  return [...new Set(drawings)].join(', ') || t.sources.reference || '-';
}

function TemplatesPanel({ m }: { m: EquipmentModel }) {
  const admin = useAdmin();
  const key = [...MODELS_KEY, m.id, 'templates'];
  const list = useQuery({ queryKey: key, queryFn: ({ signal }) => admin!.get<TemplateList>(`/admin/equipment-models/${m.id}/position-templates`, signal), enabled: !!admin });
  const spareTypes = useQuery({ queryKey: ['admin', 'spareTypes'], queryFn: ({ signal }) => admin!.get<SparePartType[]>('/admin/spare-part-types', signal), enabled: !!admin });
  const generate = useCommand((a, sceneModelVersionId: string) => a.command<{ created: number; skippedExisting: number; positionNodes: number }>('POST', `/admin/equipment-models/${m.id}/position-templates/generate-from-scene`, { sceneModelVersionId }), [key, MODELS_KEY]);
  const confirm = useCommand((a, templateIds: string[]) => a.command('POST', `/admin/equipment-models/${m.id}/position-templates/confirm`, { templateIds }), [key, MODELS_KEY]);
  const [status, setStatus] = useState('draft');
  const [needle, setNeedle] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const rows = useMemo(() => (list.data?.templates ?? []).filter((t) => (!status || t.status === status) && (!needle || `${t.semanticKey} ${t.displayName} ${t.subCode} ${sourceText(t)}`.toLowerCase().includes(needle.toLowerCase()))), [list.data, status, needle]);
  const validated = m.sceneVersions.filter((v) => v.status === 'validated' || v.status === 'active');
  if (list.isPending) return <LoadingState label="Loading templates" />;
  if (list.isError) return <ErrorState error={list.error} />;
  const counts = { draft: list.data.templates.filter((t) => t.status === 'draft').length, confirmed: list.data.templates.filter((t) => t.status === 'confirmed').length, deactivated: list.data.templates.filter((t) => t.status === 'deactivated').length };
  const notApplicable = rows.filter((t) => t.status === 'draft' && t.applicability !== 'applicable').length;
  return (
    <div className="admin-card">
      <h2>Position templates</h2>
      <p className="muted">Templates are not installed positions. Generating from a registered scene version creates draft rows with the manifest node and drawing references for review; nothing is applied to equipment until an Admin confirms the template and creates positions from it on an equipment item.</p>
      {validated.length === 0 ? <p className="muted">No validated scene version is registered for this model.</p> : validated.map((v) => (
        <button key={v.id} type="button" className="btn" disabled={generate.isPending} onClick={() => generate.mutate(v.id)}>Generate drafts from {v.sceneModelCode} v{v.version}{v.revision ? ` (manifest rev ${v.revision})` : ''}</button>
      ))}
      {generate.data ? <p role="status">Created {generate.data.created} draft templates from {generate.data.positionNodes} position nodes; {generate.data.skippedExisting} existing keys were left unchanged.</p> : null}
      <ProblemText error={generate.error} />
      <div className="admin-toolbar">
        <Field label="Status">
          <select value={status} onChange={(e) => { setStatus(e.target.value); setSelected([]); }}>
            <option value="draft">Draft ({counts.draft})</option><option value="confirmed">Confirmed ({counts.confirmed})</option><option value="deactivated">Deactivated ({counts.deactivated})</option><option value="">All</option>
          </select>
        </Field>
        <Field label="Filter"><input value={needle} onChange={(e) => setNeedle(e.target.value)} placeholder="key, name, code or drawing" /></Field>
        {status === 'draft' && rows.length > 0 ? (
          <>
            <button type="button" className="btn" onClick={() => setSelected(selected.length === rows.length ? [] : rows.map((r) => r.id))}>{selected.length === rows.length ? 'Clear selection' : `Select all ${rows.length}`}</button>
            <button type="button" className="btn btn-primary" disabled={selected.length === 0 || confirm.isPending} onClick={() => confirm.mutate(selected, { onSuccess: () => setSelected([]) })}>Confirm {selected.length} selected</button>
          </>
        ) : null}
      </div>
      {notApplicable > 0 ? <p className="admin-note">{notApplicable} draft rows are on sub mechanisms not yet marked applicable for this model. Set applicability before confirming them.</p> : null}
      <ProblemText error={confirm.error} />
      <table className="admin-table compact" data-testid="template-review">
        <thead><tr>{status === 'draft' ? <th><span className="visually-hidden">Select</span></th> : null}<th>Semantic key</th><th>Name</th><th>Sub</th><th>Kind</th><th>Sources</th><th>Applicability</th><th>Status</th><th>Spare part</th><th /></tr></thead>
        <tbody>{rows.slice(0, 500).map((t) => (
          <TemplateRow key={t.id} t={t} modelId={m.id} listKey={key} selectable={status === 'draft'} checked={selected.includes(t.id)}
            onCheck={(on) => setSelected(on ? [...selected, t.id] : selected.filter((x) => x !== t.id))} spareTypes={spareTypes.data ?? []} />
        ))}</tbody>
      </table>
      {rows.length > 500 ? <p className="muted">Showing 500 of {rows.length}; filter to narrow.</p> : null}
    </div>
  );
}

function TemplateRow({ t, modelId, listKey, selectable, checked, onCheck, spareTypes }: { t: TemplateView; modelId: string; listKey: readonly unknown[]; selectable: boolean; checked: boolean; onCheck: (on: boolean) => void; spareTypes: SparePartType[] }) {
  const deactivate = useCommand((a, reason: string) => a.command('POST', `/admin/equipment-models/${modelId}/position-templates/${t.id}/deactivate`, { version: t.version, reason }), [listKey, MODELS_KEY]);
  const spare = useCommand((a, sparePartTypeId: string | null) => a.command('PUT', `/admin/equipment-models/${modelId}/position-templates/${t.id}/spare-part`, { version: t.version, sparePartTypeId }), [listKey]);
  return (
    <tr>
      {selectable ? <td><input type="checkbox" aria-label={`Select ${t.semanticKey}`} checked={checked} onChange={(e) => onCheck(e.target.checked)} /></td> : null}
      <td><code>{t.semanticKey}</code></td>
      <td>{t.displayName}</td>
      <td><code>{t.subCode}</code> {t.subName}</td>
      <td>{t.kind === 'serialized' ? 'ea' : t.uom}</td>
      <td className="small">{sourceText(t)}{t.sources.provenance?.kind ? <div className="muted">{t.sources.provenance.kind}</div> : null}</td>
      <td><Pill tone={t.applicability === 'applicable' ? 'ok' : t.applicability === 'notApplicable' ? 'danger' : 'warn'}>{t.applicability}</Pill></td>
      <td>{t.status}{t.instantiatedPositions ? <div className="muted small">{t.instantiatedPositions} positions</div> : null}</td>
      <td>
        <SearchableSelect aria-label={`Template spare-part type for ${t.semanticKey}`} value={t.sparePartTypeId ?? ''} disabled={spare.isPending} onChange={(e) => spare.mutate(e.target.value || null)}>
          <option value="">-</option>{spareTypes.filter((s) => s.active || s.id === t.sparePartTypeId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </SearchableSelect>
      </td>
      <td>{t.status !== 'deactivated' ? <ReasonAction label="Deactivate" onSubmit={(r) => deactivate.mutate(r)} /> : null}{deactivate.error || spare.error ? <ProblemText error={deactivate.error ?? spare.error} /> : null}</td>
    </tr>
  );
}

function ApplicabilityEditor({ modelId }: { modelId: string }) {
  const admin = useAdmin();
  const key = [...MODELS_KEY, modelId, 'applicability'];
  const data = useQuery({ queryKey: key, queryFn: ({ signal }) => admin!.get<Applicability>(`/equipment-models/${modelId}/applicability`, signal), enabled: !!admin });
  const [edits, setEdits] = useState<Record<string, ApplicabilityEntry['state']>>({});
  const [source, setSource] = useState('Admin decision');
  const save = useCommand((a, body: object) => a.command('PUT', `/admin/equipment-models/${modelId}/applicability`, body), [key, MODELS_KEY], () => setEdits({}));
  if (data.isPending) return <LoadingState label="Loading applicability" />;
  if (data.isError) return <ErrorState error={data.error} />;
  const entries = data.data.entries;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({
      version: data.data.model.version,
      entries: entries.map((x) => {
        const state = edits[x.subDefinitionId] ?? x.state;
        const changed = edits[x.subDefinitionId] !== undefined && edits[x.subDefinitionId] !== x.state;
        return { subDefinitionId: x.subDefinitionId, state, note: changed ? null : x.note, sourceReference: changed ? source : x.sourceReference };
      }).filter((x, i) => x.state !== 'unknown' || entries[i]!.stored),
    });
  };
  const pending = Object.entries(edits).filter(([id, s]) => entries.find((x) => x.subDefinitionId === id)?.state !== s).length;
  return (
    <form className="admin-card" onSubmit={submit}>
      <h2>Applicability</h2>
      <p className="muted">Applicability belongs to the model. Unknown is never treated as applicable; reserved and inactive definitions cannot be applicable. Saving never changes existing equipment instances, positions or work.</p>
      <div className="admin-toolbar">
        <Field label="Source reference for changed rows"><input value={source} maxLength={300} onChange={(e) => setSource(e.target.value)} /></Field>
        <button type="submit" className="btn btn-primary" disabled={save.isPending || pending === 0}>Save {pending} change{pending === 1 ? '' : 's'}</button>
      </div>
      <ProblemText error={save.error} />
      <table className="admin-table compact" data-testid="applicability-table">
        <thead><tr><th>Sub</th><th>Name</th><th>Main</th><th>Applicability</th><th>Templates</th><th>Source</th></tr></thead>
        <tbody>{entries.map((x) => (
          <tr key={x.subDefinitionId}>
            <td><code>{x.code}</code></td>
            <td>{x.name ?? <em>reserved</em>} {!x.active ? <Pill tone="muted">inactive</Pill> : null}</td>
            <td>{x.mainCode} {x.mainName}</td>
            <td>
              <select aria-label={`Applicability of ${x.code}`} value={edits[x.subDefinitionId] ?? x.state} disabled={x.reserved}
                onChange={(e) => setEdits({ ...edits, [x.subDefinitionId]: e.target.value as ApplicabilityEntry['state'] })}>
                <option value="unknown">Unknown</option>
                <option value="applicable" disabled={!x.active}>Applicable</option>
                <option value="notApplicable">Not applicable</option>
              </select>
            </td>
            <td>{x.templatesUsing || ''}</td>
            <td className="small">{x.sourceReference ?? ''}{x.note ? <div className="muted">{x.note}</div> : null}</td>
          </tr>
        ))}</tbody>
      </table>
    </form>
  );
}

function valueText(v: number | string | null, unit: string | null) {
  return v === null || v === undefined ? '-' : `${v}${unit ? ` ${unit}` : ''}`;
}

/**
 * Explicit model switcher of the Specifications view (Stage B, D-556): one button per model family, labelled with its equipment type
 * (QC / RTG). The current model is marked with aria-current; QC (J526A) is the default of the old Specifications address.
 */
function ModelSwitcher({ modelId }: { modelId: string }) {
  const admin = useAdmin();
  const models = useQuery({ queryKey: MODELS_KEY, queryFn: ({ signal }) => admin!.get<EquipmentModel[]>('/equipment-models', signal), enabled: !!admin });
  if (models.isPending) return <LoadingState label="Loading model families" />;
  if (models.isError) return <ErrorState error={models.error} onRetry={() => void models.refetch()} />;
  const list = [...models.data].sort((a, b) => a.type.code.localeCompare(b.type.code) || a.code.localeCompare(b.code));
  return (
    <div className="model-switch" role="group" aria-label="Model for Specifications">
      <span className="label">Model</span>
      {list.map((m) => (
        <Link key={m.id} to={`/admin/eq/models/${m.id}/parameters`} className="model-switch-item" aria-current={m.id === modelId ? 'true' : undefined}>
          <strong>{m.type.code}</strong> {m.code}
        </Link>
      ))}
    </div>
  );
}

function ParametersPanel({ modelId }: { modelId: string }) {
  const admin = useAdmin();
  const key = [...MODELS_KEY, modelId, 'parameters'];
  const data = useQuery({ queryKey: key, queryFn: ({ signal }) => admin!.get<ModelParameters>(`/equipment-models/${modelId}/parameters`, signal), enabled: !!admin });
  const [only, setOnly] = useState<'conflicts' | 'major' | 'all'>('major');
  if (data.isPending) return <LoadingState label="Loading parameters" />;
  if (data.isError) return <ErrorState error={data.error} />;
  const items = data.data.items.filter((i) => only === 'all' || (only === 'conflicts' ? i.conflict : i.use === 'major'));
  return (
    <div className="admin-card">
      <h2>Specifications (source parameters)</h2>
      <p className="muted">{data.data.note} {data.data.conflicts} unresolved source conflicts.</p>
      <div className="admin-toolbar">
        <Field label="Show">
          <select value={only} onChange={(e) => setOnly(e.target.value as typeof only)}>
            <option value="major">Major parameters</option><option value="conflicts">Source conflicts</option><option value="all">All ({data.data.items.length})</option>
          </select>
        </Field>
      </div>
      <table className="admin-table compact" data-testid="parameters-table">
        <thead><tr><th>Parameter</th><th>Effective value</th><th>Observations (source)</th><th>Decision</th></tr></thead>
        <tbody>{items.map((p) => <ParameterRow key={p.code} p={p} modelId={modelId} listKey={key} />)}</tbody>
      </table>
    </div>
  );
}

function ParameterRow({ p, modelId, listKey }: { p: ParameterItem; modelId: string; listKey: readonly unknown[] }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ observationId: '', value: '', reason: '' });
  const resolve = useCommand((a, body: object) => a.command('POST', '/admin/parameters/values', body), [listKey], () => { setOpen(false); setForm({ observationId: '', value: '', reason: '' }); });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const obs = p.observations.find((o) => o.id === form.observationId);
    const raw = obs ? obs.value : form.value;
    const numeric = p.dataType === 'number';
    resolve.mutate({
      parameterCode: p.code, scopeType: 'equipmentModel', scopeId: modelId, numericValue: numeric ? Number(raw) : null, textValue: numeric ? null : String(raw),
      unit: obs?.unit ?? p.unit, condition: obs?.condition ?? p.condition, selectedObservationId: obs?.id ?? null, reason: form.reason,
    });
  };
  return (
    <tr className={p.conflict && !p.decision ? 'row-conflict' : undefined}>
      <td><strong>{p.label}</strong><div className="muted small"><code>{p.code}</code> {p.use}</div></td>
      <td>
        {p.effective.basis === 'unresolvedConflict' ? <Pill tone="warn">Unresolved source conflict</Pill> : valueText(p.effective.value, p.effective.unit)}
        {p.effective.condition ? <div className="small">{p.effective.condition}</div> : null}
      </td>
      <td className="small">{p.observations.map((o) => (
        <div key={o.id}>{valueText(o.value, o.unit)}{o.condition ? ` (${o.condition})` : ''} - {o.sources.map((s) => `${s.documentNumber}${s.pdfPage ? ` p${s.pdfPage}` : ''}${s.locator ? ` ${s.locator}` : ''}`).join('; ')}</div>
      ))}</td>
      <td className="small">
        {p.decision ? <div>{p.decision.reason} <span className="muted">({p.decision.by.displayName})</span></div> : null}
        {p.history.length ? <div className="muted">{p.history.length} superseded value(s) kept</div> : null}
        {!open ? <button type="button" className="btn btn-small" onClick={() => setOpen(true)}>{p.conflict ? 'Resolve with a reason' : 'Set model value'}</button> : (
          <form onSubmit={submit} className="admin-inline-form">
            <SearchableSelect aria-label={`Observation for ${p.code}`} value={form.observationId} onChange={(e) => setForm({ ...form, observationId: e.target.value })}>
              <option value="">Enter a value</option>
              {p.observations.map((o) => <option key={o.id} value={o.id}>{valueText(o.value, o.unit)} ({o.drawingNumber})</option>)}
            </SearchableSelect>
            {form.observationId === '' ? <input aria-label={`Value for ${p.code}`} value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} /> : null}
            <input aria-label={`Reason for ${p.code}`} value={form.reason} maxLength={500} placeholder="Reason (required)" onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            <button type="submit" className="btn btn-small btn-primary" disabled={resolve.isPending || !form.reason.trim()}>Save</button>
            <button type="button" className="btn btn-small" onClick={() => setOpen(false)}>Cancel</button>
            <ProblemText error={resolve.error} />
          </form>
        )}
      </td>
    </tr>
  );
}
