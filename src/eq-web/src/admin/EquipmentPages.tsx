import { SearchableSelect } from '../ui/SearchableSelect';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useQuery, type QueryKey } from '@tanstack/react-query';
import { ErrorState, LoadingState } from '../app/states';
import { Dialog, Icon } from '../ui/u1';
import { AdminUnavailable, Field, Pill, ProblemText, ReasonAction, StatusBadge, colombo, useAdmin, useCommand } from './common';
import type { BindingSummary, EquipmentModel, EquipmentRow, EquipmentType, InstantiationPlan, OperationalStatus, PositionView, SparePartType, Structure } from './types';

const EQUIPMENT_KEY = ['admin', 'equipment'] as const;

/**
 * Admin > EQ settings > Equipment: register with an explicit initial status, list, open (S01, S03, ADM01). Repair-U2c F6: the U1 register
 * (prototype views-admin.js equipmentSection): Code, Type, Model association, Status, Lifecycle, Open jobs and Actions with inline
 * "Associate model..." (active equipment without a verified model) and "Retire" (active equipment); every item is listed, retired ones
 * dimmed. The type / lifecycle / search filters and the code link to the Admin record are kept (open questions in the Repair-U2c report).
 */
export function EquipmentListPage() {
  const admin = useAdmin();
  const [filter, setFilter] = useState({ type: '', lifecycle: '', q: '' });
  const [registering, setRegistering] = useState(false);
  const [action, setAction] = useState<{ kind: 'associate' | 'retire'; e: EquipmentRow } | null>(null);
  const [done, setDone] = useState<{ text: string; id: string } | null>(null);
  const query = useMemo(() => {
    const p = new URLSearchParams();
    if (filter.type) p.set('type', filter.type);
    if (filter.lifecycle) p.set('lifecycle', filter.lifecycle);
    if (filter.q.trim()) p.set('q', filter.q.trim());
    const s = p.toString();
    return s ? `?${s}` : '';
  }, [filter]);
  const list = useQuery({ queryKey: [...EQUIPMENT_KEY, query], queryFn: ({ signal }) => admin!.get<{ items: EquipmentRow[]; total: number }>(`/admin/equipment${query}`, signal), enabled: !!admin });
  const types = useQuery({ queryKey: ['admin', 'types'], queryFn: ({ signal }) => admin!.get<EquipmentType[]>('/equipment-types', signal), enabled: !!admin });
  if (!admin) return <AdminUnavailable />;

  return (
    <section className="admin-page admin-equipment-register" aria-labelledby="eq-title">
      {/* U1 prototype (views-admin.js): "Equipment register" header with the primary action at the right and an information notice. */}
      <div className="row between admin-head">
        <h1 id="eq-title">Equipment register</h1>
        {!registering ? <button type="button" className="btn btn-primary" onClick={() => setRegistering(true)}><Icon name="plus" />Register equipment</button> : null}
      </div>
      <div className="notice info"><Icon name="info" /><p>An Admin must verify each model assignment and add a note. Explicitly select Ready for OPS or Isolated at registration. Model, serial and commissioning date stay unknown until verified.</p></div>
      {done ? <div className="notice ok" role="status"><Icon name="check-circle" /><p>{done.text} <Link to={`/admin/eq/equipment/${done.id}`}>Open the record</Link></p></div> : null}
      {registering ? <RegisterEquipment types={types.data ?? []} onClose={() => setRegistering(false)} /> : null}
      <div className="admin-toolbar" role="search">
        <Field label="Type">
          <SearchableSelect value={filter.type} onChange={(e) => setFilter({ ...filter, type: e.target.value })}>
            <option value="">All types</option>
            {(types.data ?? []).map((t) => <option key={t.id} value={t.code}>{t.code}</option>)}
          </SearchableSelect>
        </Field>
        <Field label="Lifecycle">
          <select value={filter.lifecycle} onChange={(e) => setFilter({ ...filter, lifecycle: e.target.value })}>
            <option value="active">Active</option>
            <option value="retired">Retired</option>
            <option value="">All</option>
          </select>
        </Field>
        <Field label="Search code or name">
          <input value={filter.q} maxLength={32} onChange={(e) => setFilter({ ...filter, q: e.target.value })} />
        </Field>
      </div>
      {list.isPending ? <LoadingState label="Loading equipment" /> : list.isError ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : (
        <div className="panel table-wrap">
          <table data-testid="equipment-table">
            <caption className="sr-only">Equipment register</caption>
            <thead><tr>{['Code', 'Type', 'Model association', 'Status', 'Lifecycle', 'Open jobs', 'Actions'].map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
            <tbody>
              {list.data.items.length === 0 ? <tr><td colSpan={7}>No equipment registered.</td></tr> : sortRegister(list.data.items).map((e) => (
                <tr key={e.id} className={e.lifecycle === 'retired' ? 'inactive' : undefined} data-equipment={e.code}>
                  <th scope="row"><Link to={`/admin/eq/equipment/${e.id}`}>{e.code}</Link></th>
                  <td>{e.type.code}</td>
                  <td>{e.model ? <span>{e.model.code} <span className="tag green">verified</span></span> : <span className="tag dashed">No verified model</span>}</td>
                  <td><StatusBadge status={e.status.current} /></td>
                  <td>{e.lifecycle}</td>
                  <td>{e.openJobs}</td>
                  <td><div className="row">
                    {!e.model && e.lifecycle === 'active' ? <button type="button" className="btn-sm" onClick={() => { setDone(null); setAction({ kind: 'associate', e }); }}>Associate model...<span className="sr-only"> for {e.code}</span></button> : null}
                    {/* Stage B (D-556): Main-part positions and Model bindings open from the row, for equipment the two pages can select (a verified model). */}
                    {e.modelAssociation === 'verified' ? <Link className="btn btn-sm" to={`/admin/eq/positions?equipment=${encodeURIComponent(e.id)}`}>Main-part positions <span className="sr-only">for {e.code}</span></Link> : null}
                    {e.modelAssociation === 'verified' ? <Link className="btn btn-sm" to={`/admin/eq/scene-bindings?equipment=${encodeURIComponent(e.id)}`}>Model bindings <span className="sr-only">for {e.code}</span></Link> : null}
                    {e.lifecycle === 'active' ? <button type="button" className="btn-sm danger-btn" onClick={() => { setDone(null); setAction({ kind: 'retire', e }); }}>Retire<span className="sr-only"> {e.code}</span></button> : null}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {action?.kind === 'associate' ? <AssociateDialog e={action.e} onClose={() => setAction(null)} onDone={(text) => { setDone({ text, id: action.e.id }); setAction(null); }} /> : null}
      {action?.kind === 'retire' ? <RetireDialog e={action.e} onClose={() => setAction(null)} onDone={(text) => { setDone({ text, id: action.e.id }); setAction(null); }} /> : null}
    </section>
  );
}

/** U1 register order: QC, RTG, ES (other types after, by code), then the equipment code (natural order: QC2 before QC10). */
const TYPE_ORDER = ['QC', 'RTG', 'ES'];
export const sortRegister = (items: EquipmentRow[]) => [...items].sort((a, b) => {
  const ta = TYPE_ORDER.indexOf(a.type.code), tb = TYPE_ORDER.indexOf(b.type.code);
  return (ta < 0 ? 99 : ta) - (tb < 0 ? 99 : tb) || a.type.code.localeCompare(b.type.code) || a.code.localeCompare(b.code, undefined, { numeric: true });
});

/**
 * Inline "Associate model..." of the U1 register (prototype views-admin.js assoc()): the existing verified model association with a
 * required note (POST /admin/equipment/{id}/model-association, the same command as the Admin record). Draft positions are then created
 * from the record's Template instantiation, as before; nothing becomes active automatically.
 */
function AssociateDialog({ e, onClose, onDone }: { e: EquipmentRow; onClose: () => void; onDone: (text: string) => void }) {
  const admin = useAdmin();
  const models = useQuery({ queryKey: ['admin', 'models'], queryFn: ({ signal }) => admin!.get<EquipmentModel[]>('/equipment-models', signal), enabled: !!admin });
  const eligible = (models.data ?? []).filter((m) => m.type.id === e.type.id && m.status === 'active');
  const [modelId, setModelId] = useState('');
  const [note, setNote] = useState('');
  const chosen = modelId || (eligible.length === 1 ? eligible[0]!.id : '');
  const save = useCommand((a, body: object) => a.command('POST', `/admin/equipment/${e.id}/model-association`, body), EQ_INVALIDATE,
    () => onDone(`${e.code} is associated with ${eligible.find((m) => m.id === chosen)?.code ?? 'the model'}. Create its draft positions under "Create positions from the model template" on the record.`));
  return (
    <Dialog title={`Verify model association - ${e.code}`} onClose={onClose} labelledBy="assoc-title"
      foot={<><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary" disabled={save.isPending || !chosen || !note.trim()} onClick={() => save.mutate({ version: e.version, equipmentModelId: chosen, note: note.trim() })}>{save.isPending ? 'Working...' : 'Verify association'}</button></>}>
      <p style={{ margin: 0 }}>{models.isPending ? 'Loading models…' : eligible.length ? `Available ${e.type.code} models: ${eligible.map((m) => m.code).join(', ')}.` : `No active ${e.type.code} model is available yet.`} A verified association lets an Admin create draft positions from the model template for review; nothing becomes active automatically.</p>
      <Field label="Model"><SearchableSelect value={chosen} onChange={(ev) => setModelId(ev.target.value)}><option value="">Choose a model</option>{eligible.map((m) => <option key={m.id} value={m.id}>{m.code}</option>)}</SearchableSelect></Field>
      <Field label="Verification note (who confirmed, from what source)"><textarea rows={2} value={note} maxLength={500} onChange={(ev) => setNote(ev.target.value)} /></Field>
      <ProblemText error={save.error} />
    </Dialog>
  );
}

/** Inline "Retire" of the U1 register: the existing retirement with its required reason; open special jobs still block it (409). */
function RetireDialog({ e, onClose, onDone }: { e: EquipmentRow; onClose: () => void; onDone: (text: string) => void }) {
  const [reason, setReason] = useState('');
  const retire = useCommand((a, body: object) => a.command('POST', `/admin/equipment/${e.id}/retire`, body), EQ_INVALIDATE, () => onDone(`${e.code} retired. Its history stays readable; reactivation is on the record.`));
  return (
    <Dialog title={`Retire ${e.code}`} onClose={onClose} labelledBy="retire-title"
      foot={<><button type="button" onClick={onClose}>Cancel</button><button type="button" className="danger-btn" disabled={retire.isPending || !reason.trim()} onClick={() => retire.mutate({ version: e.version, reason: reason.trim() })}>{retire.isPending ? 'Working...' : 'Retire'}</button></>}>
      <p style={{ margin: 0 }}>Retired equipment leaves fleet totals and accepts no new work; its history stays readable. Open special jobs block retirement.</p>
      <Field label="Reason (required)"><textarea rows={2} value={reason} maxLength={500} onChange={(ev) => setReason(ev.target.value)} /></Field>
      <ProblemText error={retire.error} />
    </Dialog>
  );
}

function RegisterEquipment({ types, onClose }: { types: EquipmentType[]; onClose: () => void }) {
  const empty = { code: '', name: '', equipmentTypeId: '', serialNumber: '', manufacturer: '', commissionedOn: '', initialStatus: '' as '' | OperationalStatus, initialStatusReason: '' };
  const [form, setForm] = useState(empty);
  const create = useCommand((a, body: object) => a.command<EquipmentRow>('POST', '/admin/equipment', body), [EQUIPMENT_KEY], () => { setForm(empty); onClose(); });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate({
      code: form.code, name: form.name || null, equipmentTypeId: form.equipmentTypeId || null, serialNumber: form.serialNumber || null,
      manufacturer: form.manufacturer || null, commissionedOn: form.commissionedOn || null,
      initialStatus: form.initialStatus || null, initialStatusReason: form.initialStatusReason || null,
    });
  };
  return (
    <form className="admin-card" onSubmit={submit} aria-labelledby="register-title">
      <h2 id="register-title">Register equipment</h2>
      <div className="admin-grid">
        <Field label="Equipment code"><input required value={form.code} maxLength={32} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
        <Field label="Name (optional)"><input value={form.name} maxLength={200} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Type">
          <SearchableSelect required value={form.equipmentTypeId} onChange={(e) => setForm({ ...form, equipmentTypeId: e.target.value })}>
            <option value="">Choose a type</option>
            {types.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.code} - {t.name}</option>)}
          </SearchableSelect>
        </Field>
        <Field label="Serial number (optional)"><input value={form.serialNumber} maxLength={100} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} /></Field>
        <Field label="Manufacturer (optional)"><input value={form.manufacturer} maxLength={200} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })} /></Field>
        <Field label="Commissioning date (optional)" hint="Leave empty when unknown."><input type="date" value={form.commissionedOn} onChange={(e) => setForm({ ...form, commissionedOn: e.target.value })} /></Field>
      </div>
      <fieldset className="admin-status-choice">
        <legend>Initial status (required; no default)</legend>
        {(['readyForOps', 'isolated'] as const).map((s) => (
          <label key={s}><input type="radio" name="initialStatus" value={s} checked={form.initialStatus === s} onChange={() => setForm({ ...form, initialStatus: s })} /> {s === 'readyForOps' ? 'Ready for OPS' : 'Isolated (Long term isolated EQ)'}</label>
        ))}
        {form.initialStatus === 'isolated' ? (
          <Field label="Reason for Isolated"><input required value={form.initialStatusReason} maxLength={500} onChange={(e) => setForm({ ...form, initialStatusReason: e.target.value })} /></Field>
        ) : form.initialStatus === 'readyForOps' ? (
          <Field label="Reason (optional)"><input value={form.initialStatusReason} maxLength={500} onChange={(e) => setForm({ ...form, initialStatusReason: e.target.value })} /></Field>
        ) : null}
      </fieldset>
      <ProblemText error={create.error} />
      <div className="admin-actions">
        <button type="submit" className="btn btn-primary" disabled={create.isPending || !form.initialStatus}>Register</button>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}

/** One equipment item: details, lifecycle, model association, template instantiation, positions, spare parts and binding. */
export function EquipmentDetailPage() {
  const { equipmentId = '' } = useParams();
  const admin = useAdmin();
  const key = [...EQUIPMENT_KEY, equipmentId];
  const detail = useQuery({ queryKey: [...key, 'detail'], queryFn: ({ signal }) => admin!.get<EquipmentRow>(`/admin/equipment/${equipmentId}`, signal), enabled: !!admin });
  if (!admin) return <AdminUnavailable />;
  if (detail.isPending) return <LoadingState label="Loading equipment" />;
  if (detail.isError) return <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />;
  const e = detail.data;
  return (
    <section className="admin-page" aria-labelledby="eqd-title">
      <p><Link to="/admin/eq/equipment">All equipment</Link></p>
      <h1 id="eqd-title">{e.code} <StatusBadge status={e.status.current} /> {e.lifecycle === 'retired' ? <Pill tone="muted">retired</Pill> : null}</h1>
      <p className="muted">
        {e.type.name}. Status since {colombo(e.status.sinceUtc)}{e.status.changedBy ? ` by ${e.status.changedBy.displayName}` : ''}{e.status.reason ? ` - ${e.status.reason}` : ''}.
        {e.dataOrigin === 'developmentFixture' ? ' Development fixture.' : ''}
      </p>
      <EquipmentDetails e={e} />
      <Lifecycle e={e} />
      <Association e={e} />
      <Instantiation e={e} />
      <PositionsPanel e={e} />
      <BindingPanel e={e} />
    </section>
  );
}

/** Main-part positions and Model bindings: the equipment-scoped editors, opened from the equipment row in Equipment (Stage B, D-556) or by their addresses. */
export function EquipmentEditorPage({ editor }: { editor: 'positions' | 'bindings' }) {
  const admin = useAdmin();
  const [params, setParams] = useSearchParams();
  const list = useQuery({
    queryKey: [...EQUIPMENT_KEY, 'editor-options'],
    queryFn: ({ signal }) => admin!.get<{ items: EquipmentRow[] }>('/admin/equipment', signal),
    enabled: !!admin,
  });

  if (!admin) return <AdminUnavailable />;
  if (list.isPending) return <LoadingState label="Loading equipment" />;
  if (list.isError) return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;

  const choices = list.data.items.filter(item => item.modelAssociation === 'verified');
  const requested = params.get('equipment');
  const selected = requested ? choices.find(item => item.id === requested) : choices[0];
  return (
    <section className="admin-page" aria-labelledby="equipment-editor">
      <p><Link to="/admin/eq/equipment">All equipment</Link></p>
      <h1 id="equipment-editor">{editor === 'positions' ? 'Main-part positions' : 'Model bindings'}</h1>
      <Field label="Equipment">
        <SearchableSelect value={selected?.id ?? ''} onChange={event => setParams({ equipment: event.target.value })}>
          {!selected ? <option value="" disabled>Select equipment</option> : null}
          {choices.map(item => <option key={item.id} value={item.id}>{item.code}</option>)}
        </SearchableSelect>
      </Field>
      {selected
        ? editor === 'positions' ? <PositionsPanel key={selected.id} e={selected} /> : <BindingPanel key={selected.id} e={selected} />
        : <p>{choices.length ? 'Select an equipment item with a verified model.' : 'No equipment has a verified model association.'}</p>}
    </section>
  );
}

/** Every equipment query (list, detail, structure, binding) shares the prefix, so one invalidation refreshes the page. */
const EQ_INVALIDATE: QueryKey[] = [[...EQUIPMENT_KEY]];

function EquipmentDetails({ e }: { e: EquipmentRow }) {
  const [form, setForm] = useState({ code: e.code, name: e.name ?? '', serialNumber: e.serialNumber ?? '', manufacturer: e.manufacturer ?? '', commissionedOn: e.commissionedOn ?? '' });
  const save = useCommand((a, body: object) => a.command('PUT', `/admin/equipment/${e.id}`, body), EQ_INVALIDATE);
  return (
    <form className="admin-card" onSubmit={(ev) => { ev.preventDefault(); save.mutate({ version: e.version, code: form.code, name: form.name || null, serialNumber: form.serialNumber || null, manufacturer: form.manufacturer || null, commissionedOn: form.commissionedOn || null }); }}>
      <h2>Details</h2>
      <div className="admin-grid">
        <Field label="Equipment code"><input value={form.code} maxLength={32} onChange={(ev) => setForm({ ...form, code: ev.target.value })} /></Field>
        <Field label="Name"><input value={form.name} maxLength={200} onChange={(ev) => setForm({ ...form, name: ev.target.value })} /></Field>
        <Field label="Serial number"><input value={form.serialNumber} maxLength={100} onChange={(ev) => setForm({ ...form, serialNumber: ev.target.value })} /></Field>
        <Field label="Manufacturer"><input value={form.manufacturer} maxLength={200} onChange={(ev) => setForm({ ...form, manufacturer: ev.target.value })} /></Field>
        <Field label="Commissioning date" hint="Base of the Original spare-part prediction; empty = unknown."><input type="date" value={form.commissionedOn} onChange={(ev) => setForm({ ...form, commissionedOn: ev.target.value })} /></Field>
      </div>
      <ProblemText error={save.error} />
      <div className="admin-actions"><button type="submit" className="btn btn-primary" disabled={save.isPending}>Save details</button>{save.isSuccess ? <span className="muted">Saved.</span> : null}</div>
    </form>
  );
}

function Lifecycle({ e }: { e: EquipmentRow }) {
  const retire = useCommand((a, reason: string) => a.command('POST', `/admin/equipment/${e.id}/retire`, { version: e.version, reason }), EQ_INVALIDATE);
  const [status, setStatus] = useState<'' | OperationalStatus>('');
  const [reason, setReason] = useState('');
  const [statusReason, setStatusReason] = useState('');
  const reactivate = useCommand((a, body: object) => a.command('POST', `/admin/equipment/${e.id}/reactivate`, body), EQ_INVALIDATE);
  return (
    <div className="admin-card">
      <h2>Lifecycle</h2>
      {e.lifecycle === 'active' ? (
        <>
          <p className="muted">Retired equipment leaves fleet totals and accepts no new work; its history stays readable. Open special jobs block retirement.</p>
          <ReasonAction label="Retire" danger onSubmit={(r) => retire.mutate(r)} busy={retire.isPending} />
          <ProblemText error={retire.error} />
        </>
      ) : (
        <form onSubmit={(ev) => { ev.preventDefault(); reactivate.mutate({ version: e.version, reason, status: status || null, statusReason: statusReason || null }); }}>
          <p className="muted">Retired: {e.retiredReason}. Reactivation needs an explicit status choice.</p>
          <div className="admin-grid">
            <Field label="Reason"><input value={reason} maxLength={500} onChange={(ev) => setReason(ev.target.value)} /></Field>
            <Field label="Status after reactivation">
              <select value={status} onChange={(ev) => setStatus(ev.target.value as OperationalStatus)}>
                <option value="">Choose</option><option value="readyForOps">Ready for OPS</option><option value="isolated">Isolated</option>
              </select>
            </Field>
            <Field label="Status reason"><input value={statusReason} maxLength={500} onChange={(ev) => setStatusReason(ev.target.value)} /></Field>
          </div>
          <ProblemText error={reactivate.error} />
          <button type="submit" className="btn btn-primary" disabled={reactivate.isPending}>Reactivate</button>
        </form>
      )}
    </div>
  );
}

function Association({ e }: { e: EquipmentRow }) {
  const admin = useAdmin();
  const models = useQuery({ queryKey: ['admin', 'models'], queryFn: ({ signal }) => admin!.get<EquipmentModel[]>('/equipment-models', signal), enabled: !!admin });
  const [modelId, setModelId] = useState(e.model?.id ?? '');
  const [note, setNote] = useState('');
  const save = useCommand((a, body: object) => a.command('POST', `/admin/equipment/${e.id}/model-association`, body), EQ_INVALIDATE, () => setNote(''));
  const eligible = (models.data ?? []).filter((m) => m.type.id === e.type.id && m.status === 'active');
  return (
    <form className="admin-card" onSubmit={(ev) => { ev.preventDefault(); save.mutate({ version: e.version, equipmentModelId: modelId || null, note }); }}>
      <h2>Model association</h2>
      <p className="muted">
        {e.model ? <>Verified: <strong>{e.model.code}</strong>{e.modelAssociationNote ? ` (${e.modelAssociationNote})` : ''}.</> : 'Unassigned: no family parameters, template or 3D model apply.'}
        {' '}Only active (reviewed) models of the same type can be associated. Changing it never moves or renames positions.
      </p>
      <div className="admin-grid">
        <Field label="Model">
          <SearchableSelect value={modelId} onChange={(ev) => setModelId(ev.target.value)}>
            <option value="">Unassigned</option>
            {eligible.map((m) => <option key={m.id} value={m.id}>{m.code}</option>)}
          </SearchableSelect>
        </Field>
        <Field label="Note (required)"><input value={note} maxLength={500} onChange={(ev) => setNote(ev.target.value)} /></Field>
      </div>
      <ProblemText error={save.error} />
      <button type="submit" className="btn btn-primary" disabled={save.isPending || note.trim() === '' || modelId === (e.model?.id ?? '')}>Save association</button>
    </form>
  );
}

function Instantiation({ e }: { e: EquipmentRow }) {
  const [include, setInclude] = useState<string[]>([]);
  const preview = useCommand((a, body: object) => a.command<InstantiationPlan>('POST', `/admin/equipment/${e.id}/instantiation/preview`, body), []);
  const apply = useCommand((a, body: object) => a.command('POST', `/admin/equipment/${e.id}/instantiation`, body), EQ_INVALIDATE, () => preview.reset());
  if (e.modelAssociation !== 'verified') return null;
  const plan = preview.data;
  return (
    <div className="admin-card">
      <h2>Create positions from the model template</h2>
      <p className="muted">Preview the additions from {e.model?.code}. Instantiation creates draft positions only; existing positions and history are never changed. Confirm the drafts below.</p>
      <button type="button" className="btn" onClick={() => preview.mutate({ templateRevision: 0, includeUnknownSubDefinitionIds: include })} disabled={preview.isPending}>Preview additions</button>
      <ProblemText error={preview.error} />
      {plan ? (
        <div data-testid="instantiation-plan">
          <p>Template revision {plan.templateRevision}: {plan.additions.mainInstances.length} main, {plan.additions.subInstances.length} sub instances and {plan.additions.positions.length} draft positions to add.</p>
          {plan.unknownApplicabilityNeedingDecision.length > 0 ? (
            <details>
              <summary>{plan.unknownApplicabilityNeedingDecision.length} sub mechanisms of unknown applicability (not added unless chosen)</summary>
              {plan.unknownApplicabilityNeedingDecision.map((u) => (
                <label key={u.subDefinitionId} className="admin-check"><input type="checkbox" checked={include.includes(u.subDefinitionId)}
                  onChange={(ev) => setInclude(ev.target.checked ? [...include, u.subDefinitionId] : include.filter((x) => x !== u.subDefinitionId))} /> {u.code} {u.name}</label>
              ))}
            </details>
          ) : null}
          <button type="button" className="btn btn-primary" disabled={apply.isPending} onClick={() => apply.mutate({ templateRevision: plan.templateRevision, includeUnknownSubDefinitionIds: include })}>Instantiate as drafts</button>
          <ProblemText error={apply.error} />
        </div>
      ) : null}
    </div>
  );
}

function PositionsPanel({ e }: { e: EquipmentRow }) {
  const admin = useAdmin();
  const structure = useQuery({ queryKey: [...EQUIPMENT_KEY, e.id, 'structure'], queryFn: ({ signal }) => admin!.get<Structure>(`/admin/equipment/${e.id}/structure`, signal), enabled: !!admin });
  const spareTypes = useQuery({ queryKey: ['admin', 'spareTypes'], queryFn: ({ signal }) => admin!.get<SparePartType[]>('/admin/spare-part-types', signal), enabled: !!admin });
  const confirm = useCommand((a, ids: string[]) => a.command('POST', `/admin/equipment/${e.id}/positions/confirm`, { positionIds: ids }), EQ_INVALIDATE);
  const [filter, setFilter] = useState('');
  if (structure.isPending) return <LoadingState label="Loading positions" />;
  if (structure.isError) return <ErrorState error={structure.error} />;
  const all = structure.data.mains.flatMap((m) => m.subs.flatMap((s) => s.positions));
  const drafts = all.filter((p) => p.state === 'draft');
  const needle = filter.trim().toLowerCase();
  return (
    <div className="admin-card">
      <h2>Mechanisms and positions</h2>
      <p className="muted">{all.length} positions: {all.filter((p) => p.state === 'active').length} active, {drafts.length} draft, {all.filter((p) => p.state === 'deactivated').length} deactivated. Positions belong to this equipment only; another item of the same model has its own.</p>
      <div className="admin-toolbar">
        <Field label="Filter positions"><input value={filter} onChange={(ev) => setFilter(ev.target.value)} placeholder="key, name or code" /></Field>
        {drafts.length > 0 ? <button type="button" className="btn btn-primary" disabled={confirm.isPending} onClick={() => confirm.mutate(drafts.map((p) => p.id))}>Confirm all {drafts.length} drafts</button> : null}
      </div>
      <ProblemText error={confirm.error} />
      <AddPosition e={e} structure={structure.data} />
      {structure.data.mains.length === 0 ? <p>No mechanism instances yet.</p> : structure.data.mains.map((m) => (
        <details key={m.instanceId} className="admin-tree" open={structure.data.mains.length <= 3 || !!needle}>
          <summary><code>{m.code}</code> {m.name} {m.state !== 'active' ? <Pill tone="muted">{m.state}</Pill> : null}</summary>
          {m.subs.map((s) => {
            const rows = s.positions.filter((p) => !needle || p.semanticKey.includes(needle) || p.displayName.toLowerCase().includes(needle) || s.code.includes(needle));
            if (needle && rows.length === 0) return null;
            return (
              <details key={s.instanceId} className="admin-tree-sub" open={!!needle}>
                <summary><code>{s.code}</code> {s.name} ({s.positions.length}) {!s.definitionActive ? <Pill tone="warn">definition inactive</Pill> : null} {s.state !== 'active' ? <Pill tone="muted">{s.state}</Pill> : null}</summary>
                <table className="admin-table compact">
                  <thead><tr><th>Position</th><th>Kind</th><th>State</th><th>Spare part</th><th>Actions</th></tr></thead>
                  <tbody>{rows.map((p) => <PositionRow key={p.id} e={e} p={p} spareTypes={spareTypes.data ?? []} />)}</tbody>
                </table>
              </details>
            );
          })}
        </details>
      ))}
    </div>
  );
}

function PositionRow({ e, p, spareTypes }: { e: EquipmentRow; p: PositionView; spareTypes: SparePartType[] }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(p.displayName);
  const [spare, setSpare] = useState({ typeId: p.sparePartTypeId ?? '', life: p.expectedLifeMonthsOverride?.toString() ?? '' });
  const inv = EQ_INVALIDATE;
  const rename = useCommand((a, body: object) => a.command('PUT', `/admin/equipment/${e.id}/positions/${p.id}`, body), inv, () => setEditing(false));
  const state = useCommand((a, x: { action: string; reason: string }) => a.command('POST', `/admin/equipment/${e.id}/positions/${p.id}/${x.action}`, { version: p.version, reason: x.reason }), inv);
  const designate = useCommand((a, body: object) => a.command('PUT', `/admin/equipment/${e.id}/positions/${p.id}/spare-part`, body), inv);
  const error = rename.error ?? state.error ?? designate.error;
  return (
    <tr>
      <td>
        {editing ? (
          <span className="reason-inline"><input aria-label="Position name" value={name} maxLength={200} onChange={(ev) => setName(ev.target.value)} />
            <button type="button" className="btn btn-small btn-primary" onClick={() => rename.mutate({ version: p.version, name })}>Save</button>
            <button type="button" className="btn btn-small" onClick={() => setEditing(false)}>Cancel</button></span>
        ) : <>{p.displayName}<div className="muted small"><code>{p.semanticKey}</code></div></>}
        {error ? <ProblemText error={error} /> : null}
      </td>
      <td>{p.kind === 'serialized' ? 'serialized (ea)' : `lot (${p.uom})`}</td>
      <td><Pill tone={p.state === 'active' ? 'ok' : p.state === 'draft' ? 'warn' : 'muted'}>{p.state}</Pill></td>
      <td>
        {p.state === 'active' ? (
          <span className="reason-inline">
            <SearchableSelect aria-label={`Spare-part type for ${p.semanticKey}`} value={spare.typeId} onChange={(ev) => setSpare({ ...spare, typeId: ev.target.value })}>
              <option value="">Not a major spare part</option>
              {spareTypes.filter((t) => t.active || t.id === p.sparePartTypeId).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </SearchableSelect>
            <input aria-label={`Expected life override in months for ${p.semanticKey}`} className="narrow" inputMode="numeric" placeholder="life (months)" value={spare.life} onChange={(ev) => setSpare({ ...spare, life: ev.target.value })} />
            <button type="button" className="btn btn-small" disabled={designate.isPending} onClick={() => designate.mutate({
              version: p.version, isMajorSparePart: spare.typeId !== '', sparePartTypeId: spare.typeId || null, expectedLifeMonthsOverride: spare.life ? Number(spare.life) : null,
            })}>Save</button>
          </span>
        ) : p.isMajorSparePart ? 'designated' : '-'}
      </td>
      <td className="admin-row-actions">
        {!editing ? <button type="button" className="btn btn-small" onClick={() => setEditing(true)}>Rename</button> : null}
        {p.state === 'active' ? <ReasonAction label="Deactivate" onSubmit={(reason) => state.mutate({ action: 'deactivate', reason })} /> : null}
        {p.state === 'deactivated' ? <ReasonAction label="Reactivate" onSubmit={(reason) => state.mutate({ action: 'reactivate', reason })} /> : null}
        {p.state === 'draft' && !p.referenced ? <ReasonAction label="Delete draft" danger onSubmit={(reason) => state.mutate({ action: 'delete', reason })} /> : null}
      </td>
    </tr>
  );
}

function AddPosition({ e, structure }: { e: EquipmentRow; structure: Structure }) {
  const [open, setOpen] = useState(false);
  const empty = { name: '', subInstanceId: '', semanticKey: '', kind: 'serialized', uom: '', sourceReference: '' };
  const [form, setForm] = useState(empty);
  const add = useCommand((a, body: object) => a.command('POST', `/admin/equipment/${e.id}/positions`, body), EQ_INVALIDATE, () => { setForm(empty); setOpen(false); });
  const subs = structure.mains.flatMap((m) => m.subs.filter((s) => s.state === 'active' && s.definitionActive && !s.reserved).map((s) => ({ ...s, mainCode: m.code })));
  if (!open) return <button type="button" className="btn" onClick={() => setOpen(true)} disabled={e.lifecycle !== 'active'}>Add a position to this equipment</button>;
  return (
    <form className="admin-subcard" onSubmit={(ev) => { ev.preventDefault(); add.mutate({ name: form.name, subInstanceId: form.subInstanceId || null, semanticKey: form.semanticKey, kind: form.kind, uom: form.kind === 'serialized' ? null : form.uom || null, sourceReference: form.sourceReference || null }); }}>
      <h3>Add position (draft)</h3>
      <div className="admin-grid">
        <Field label="Name"><input required value={form.name} maxLength={200} onChange={(ev) => setForm({ ...form, name: ev.target.value })} /></Field>
        <Field label="Sub mechanism of this equipment">
          <SearchableSelect required value={form.subInstanceId} onChange={(ev) => setForm({ ...form, subInstanceId: ev.target.value })}>
            <option value="">Choose</option>
            {subs.map((s) => <option key={s.instanceId} value={s.instanceId}>{s.code} {s.name}</option>)}
          </SearchableSelect>
        </Field>
        <Field label="Semantic key" hint="Lowercase segments joined by '.', for example hoist.drive.motor.c. Frozen once confirmed."><input required value={form.semanticKey} maxLength={128} onChange={(ev) => setForm({ ...form, semanticKey: ev.target.value })} /></Field>
        <Field label="Kind">
          <select value={form.kind} onChange={(ev) => setForm({ ...form, kind: ev.target.value })}><option value="serialized">Serialized (ea)</option><option value="quantityLot">Quantity lot</option></select>
        </Field>
        {form.kind === 'quantityLot' ? <Field label="Unit"><input value={form.uom} maxLength={16} onChange={(ev) => setForm({ ...form, uom: ev.target.value })} /></Field> : null}
        <Field label="Source reference (optional)"><input value={form.sourceReference} maxLength={300} onChange={(ev) => setForm({ ...form, sourceReference: ev.target.value })} /></Field>
      </div>
      <ProblemText error={add.error} />
      <div className="admin-actions"><button type="submit" className="btn btn-primary" disabled={add.isPending}>Add draft position</button><button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  );
}

function BindingPanel({ e }: { e: EquipmentRow }) {
  const admin = useAdmin();
  const key = [...EQUIPMENT_KEY, e.id, 'binding'];
  const bindings = useQuery({ queryKey: key, queryFn: ({ signal }) => admin!.get<BindingSummary[]>(`/admin/equipment/${e.id}/scene-binding`, signal), enabled: !!admin && e.modelAssociation === 'verified' });
  const models = useQuery({ queryKey: ['admin', 'models'], queryFn: ({ signal }) => admin!.get<EquipmentModel[]>('/equipment-models', signal), enabled: !!admin && e.modelAssociation === 'verified' });
  const validate = useCommand((a, body: object) => a.command<{ bindingId: string; version: string }>('POST', `/admin/equipment/${e.id}/scene-binding/validate`, body), [key]);
  const activate = useCommand((a, body: object) => a.command('POST', `/admin/equipment/${e.id}/scene-binding/activate`, body), [key]);
  if (e.modelAssociation !== 'verified') return null;
  const versions = (models.data ?? []).find((m) => m.id === e.model?.id)?.sceneVersions.filter((v) => v.status === 'validated' || v.status === 'active') ?? [];
  const latest = bindings.data?.[0];
  return (
    <div className="admin-card">
      <h2>3D model binding</h2>
      <p className="muted">Parts of the 3D model are linked to this equipment's own positions by the position key. Equipment that share a model shape never share history. Activating a link set changes no position or history.</p>
      {versions.map((v) => (
        <button key={v.id} type="button" className="btn" disabled={validate.isPending} onClick={() => validate.mutate({ sceneModelVersionId: v.id })}>Validate against {v.sceneModelCode} v{v.version}{v.revision ? ` (rev ${v.revision})` : ''}</button>
      ))}
      <ProblemText error={validate.error ?? activate.error} />
      {latest ? (
        <div data-testid="binding-report">
          <p>Latest: <Pill tone={latest.status === 'active' ? 'ok' : 'neutral'}>{latest.status}</Pill> {latest.report.ok ? 'all active positions accounted for' : 'needs attention'};
            {' '}{latest.report.exactKeyProposals} matched by position key, {latest.report.hotspots} hotspots,
            {latest.report.defaultsApplied ? ` ${latest.report.carriedMappings ?? 0} links kept from the previous version, ${latest.report.carriedNoVisual ?? 0} kept without a model part, ${latest.report.workbookNoVisual ?? 0} list parts without their own model part, ${latest.report.carriedSkippedCount ?? 0} earlier links skipped,${latest.report.aliasMappings ? ` ${latest.report.aliasMappings} list parts shown on an existing model part,` : ''}` : ''}
            {' '}{latest.report.unaccountedCount} not linked, {latest.report.errorCount} errors.</p>
          {latest.report.unaccountedPositions.length > 0 ? <p className="muted">Not linked: {latest.report.unaccountedPositions.slice(0, 10).join(', ')}</p> : null}
          {latest.status === 'draft' && latest.report.ok ? <button type="button" className="btn btn-primary" disabled={activate.isPending} onClick={() => activate.mutate({ bindingId: latest.id, version: latest.version })}>Activate binding</button> : null}
        </div>
      ) : null}
    </div>
  );
}
