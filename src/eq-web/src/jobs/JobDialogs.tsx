import { SearchableSelect } from '../ui/SearchableSelect';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router';
import { useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../api/errors';
import { newIdempotencyKey } from '../api/dataSource';
import { isApprovalPending } from '../approvals/approvalData';
import { ErrorSummary, Field, ProblemText } from '../admin/common';
import { Dialog, Icon, Notice } from '../ui/u1';
import { KIND_LABEL, WORK_KEY, useEquipmentList, useWork, useWorkCommand, useWorkRights, useWorkSession } from './common';
import { classifyBackdate, isEqLeader } from './backdate';
import type { JobDetail, JobKind, JobSummary, LineView, PositionState, Selectable, SelectablePosition, TargetLevel } from './types';

export type Target = { level: TargetLevel; main: string; sub: string; part: string };
export const NO_TARGET: Target = { level: 'equipment', main: '', sub: '', part: '' };

export function targetBody(t: Target) {
  return { level: t.level, mainInstanceId: t.main || null, subInstanceId: t.sub || null, partPositionId: t.part || null };
}

/**
 * Job target in the U1 wording (prototype store.js targetLabel; Repair-U2c F7): "Whole fleet · QC" for a shared type-wide job,
 * "Whole equipment (QC06)" for an equipment-level job, otherwise "Main name (01) / Sub name (011) / Part name".
 */
export function targetText(j: Pick<JobSummary, 'target' | 'equipment' | 'equipmentTypeCode'>): string {
  if (!j.equipment) return `Whole fleet · ${j.equipmentTypeCode ?? ''}`;
  if (j.target.level === 'equipment') return `Whole equipment (${j.equipment.code})`;
  return j.target.breadcrumb.filter((c) => c.level !== 'equipment').map((c) => (c.code ? `${c.name} (${c.code})` : c.name)).join(' / ');
}

function useJobDetail(jobId: string) {
  const work = useWork();
  return useQuery({ queryKey: [...WORK_KEY, 'job', jobId], queryFn: ({ signal }) => work!.get<JobDetail>(`/jobs/${jobId}`, signal), enabled: !!work && !!jobId });
}

function Conflict({ error, jobId }: { error: unknown; jobId: string }) {
  const client = useQueryClient();
  if (!(error instanceof ApiError) || error.status !== 409) return <ProblemText error={error} />;
  return <div className="stack"><ProblemText error={error} /><button type="button" className="btn-sm" onClick={() => void client.invalidateQueries({ queryKey: [...WORK_KEY, 'job', jobId] })}>Reload and review</button></div>;
}

/** Scope target (level radios, then main / sub / part) over the equipment's selectable hierarchy (active, non-reserved). */
export function TargetFields({ equipmentId, value, onChange, error }: { equipmentId: string; value: Target; onChange: (v: Target) => void; error?: string | null }) {
  const work = useWork();
  const sel = useQuery({ queryKey: [...WORK_KEY, 'selectable', equipmentId], queryFn: ({ signal }) => work!.get<Selectable>(`/catalog/selectable?equipmentId=${equipmentId}`, signal), enabled: !!work && !!equipmentId });
  const allMains = sel.data?.mains ?? [];
  const main = allMains.find((m) => m.instanceId === value.main);
  const sub = main?.subs.find((s) => s.instanceId === value.sub);
  const subs = value.main ? main?.subs ?? [] : allMains.flatMap((m) => m.subs);
  const positions = (value.sub ? sub?.positions : (value.main ? main?.subs ?? [] : allMains.flatMap((m) => m.subs)).flatMap((s) => s.positions)) ?? [];
  const findSub = (id: string) => allMains.flatMap((m) => m.subs.map((s) => ({ m, s }))).find((x) => x.s.instanceId === id);
  const findPos = (id: string) => allMains.flatMap((m) => m.subs.flatMap((s) => s.positions.map((p) => ({ m, s, p })))).find((x) => x.p.id === id);
  const levels: Array<[TargetLevel, string]> = [['equipment', 'Whole equipment'], ['main', 'Main mechanism'], ['sub', 'Submechanism'], ['part', 'Part position']];
  return (
    <fieldset>
      <legend>Scope target</legend>
      <div className="stack">
        <div className="row" role="radiogroup" aria-label="Level">
          {levels.map(([v, label]) => <label key={v} className="check"><input type="radio" name="jf-level" id={`jf-level-${v}`} value={v} checked={value.level === v} onChange={() => onChange({ level: v, main: v === 'equipment' ? '' : value.main, sub: v === 'sub' || v === 'part' ? value.sub : '', part: v === 'part' ? value.part : '' })} />{label}</label>)}
        </div>
        {!equipmentId ? <p className="muted small">Choose equipment first.</p> : value.level === 'equipment' ? <p className="muted small">Applies to the whole equipment, with no component target. It appears once at equipment level.</p>
          : sel.data && allMains.length === 0 ? <Notice tone="warn"><p>{sel.data.code} has no mechanism instances: it has no verified model association or no instantiated template. Only equipment-level jobs are possible.</p></Notice> : (
            <div className="grid-2">
              <Field label="Main mechanism" id="jf-main" error={value.level === 'main' ? error : null}><SearchableSelect value={value.main} onChange={(e) => onChange({ ...value, main: e.target.value, sub: '', part: '' })}><option value="">Choose main mechanism</option>{allMains.map((m) => <option key={m.instanceId} value={m.instanceId}>{m.code}  {m.name}</option>)}</SearchableSelect></Field>
              {value.level === 'sub' || value.level === 'part' ? <Field label="Submechanism" id="jf-sub" error={value.level === 'sub' ? error : null}><SearchableSelect value={value.sub} onChange={(e) => { const x = findSub(e.target.value); onChange({ ...value, sub: e.target.value, main: x?.m.instanceId ?? value.main, part: '' }); }}><option value="">Choose submechanism</option>{subs.map((s) => <option key={s.instanceId} value={s.instanceId}>{s.code}  {s.name}</option>)}</SearchableSelect></Field> : null}
              {value.level === 'part' ? <Field label="Part position" id="jf-part" error={error} hint="Only confirmed (active) positions are offered. Draft positions cannot be targeted."><SearchableSelect value={value.part} onChange={(e) => { const x = findPos(e.target.value); onChange({ ...value, part: e.target.value, main: x?.m.instanceId ?? value.main, sub: x?.s.instanceId ?? value.sub }); }}><option value="">{positions.length ? 'Choose part position' : 'No active positions here'}</option>{positions.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}</SearchableSelect></Field> : null}
            </div>
          )}
      </div>
    </fieldset>
  );
}

/**
 * Add special job / Edit job in the U1-approved dialog (U1-C21, C49, C51; U2-C03): EQ type, then Equipment filtered by that type with
 * "All <type> equipment" for one shared type-wide record (Projects and fleet work), Kind (Repair / Replacement / Project), title,
 * description, scope target, planned date, priority, responsible person and the initial work status.
 * Repair-U2c F7 (prototype dialogs.js jobForm): Create job / Save changes stay enabled; a submit with missing fields shows each field's
 * error and an error summary instead of sending; equipment without a verified model is marked "(no verified model)"; closing with
 * unsaved input (Cancel, the close button or Escape) asks "Discard unsaved changes?" first.
 */
export function JobFormDialog({ job, equipmentId = '', typeCode = '', prefill, onClose }: { job?: JobSummary | JobDetail; equipmentId?: string; typeCode?: string; prefill?: Target | null; onClose: () => void }) {
  const navigate = useNavigate();
  const equipment = useEquipmentList();
  const editing = !!job;
  const items = useMemo(() => equipment.data?.items ?? [], [equipment.data]);
  const startType = job ? job.equipment?.type ?? job.equipmentTypeCode ?? '' : items.find((e) => e.id === equipmentId)?.type ?? typeCode;
  const [f, setF] = useState({
    type: startType, equipmentId: job ? (job.equipment ? job.equipment.id : 'all') : equipmentId, kind: (job?.kind ?? '') as '' | JobKind, title: job?.title ?? '',
    description: (job && 'description' in job ? job.description : null) ?? '', priority: job?.priority ?? '', plannedOn: job?.plannedOn ?? '', responsiblePerson: job?.responsiblePerson ?? '', initialStatus: 'pending',
  });
  const [target, setTarget] = useState<Target>(job ? { level: job.target.level, main: job.target.mainInstanceId ?? '', sub: job.target.subInstanceId ?? '', part: job.target.partPositionId ?? '' } : prefill ?? NO_TARGET);
  const [initial] = useState(() => JSON.stringify([f, target]));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [attempt, setAttempt] = useState(0);
  const [confirmClose, setConfirmClose] = useState(false);
  const dirty = JSON.stringify([f, target]) !== initial;
  const requestClose = () => { if (dirty) setConfirmClose(true); else onClose(); };
  const edited = (...keys: string[]) => setErrors((all) => { if (!keys.some((k) => k in all)) return all; const next = { ...all }; for (const k of keys) delete next[k]; return next; });
  const type = f.type || items.find((e) => e.id === f.equipmentId)?.type || '';
  const types = useMemo(() => [...new Set(items.map((e) => e.type))].sort((a, b) => ['QC', 'RTG', 'ES'].indexOf(a) - ['QC', 'RTG', 'ES'].indexOf(b)), [items]);
  const fleet = f.equipmentId === 'all';
  const create = useWorkCommand((w, body: object) => w.command<JobDetail>('POST', '/jobs', body), (created) => { onClose(); if (!isApprovalPending(created)) navigate(`/eq/jobs/special/${created.id}`); });
  const edit = useWorkCommand((w, body: object) => w.command<JobDetail>('PUT', `/jobs/${job?.id}`, body), () => onClose());
  const busy = create.isPending || edit.isPending;
  const submit = () => {
    const found: Record<string, string> = {};
    // As in the prototype (store.js createJob): choosing equipment sets its EQ type, so the type itself is never reported separately.
    if (!editing && !f.equipmentId) found.equipmentId = 'Choose an equipment item.';
    if (!f.kind) found.kind = 'Choose Repair, Replacement or Project.';
    if (!f.title.trim()) found.title = 'Enter a title.';
    const scoped = editing ? !!job!.equipment : !fleet && !!f.equipmentId;
    if (scoped && target.level === 'main' && !target.main) found.target = 'Choose a main mechanism of this equipment.';
    if (scoped && target.level === 'sub' && !target.sub) found.target = 'Choose a submechanism of this equipment.';
    if (scoped && target.level === 'part' && !target.part) found.target = 'Choose a part position of this equipment.';
    setErrors(found); setAttempt((n) => n + 1);
    if (Object.keys(found).length) return;
    const common = { kind: f.kind || null, title: f.title, description: f.description || null, priority: f.priority || null, plannedOn: f.plannedOn || null, responsiblePerson: f.responsiblePerson || null };
    if (editing) edit.mutate({ version: job!.version, target: job!.equipment ? targetBody(target) : { level: 'equipment' }, ...common });
    else create.mutate({ equipmentId: fleet ? null : f.equipmentId || null, equipmentTypeCode: fleet ? type || null : null, target: fleet ? { level: 'equipment' } : targetBody(target), initialStatus: f.initialStatus, ...common });
  };
  const eqOptions = items.filter((e) => e.lifecycle === 'active' && (!type || e.type === type));
  const summary = Object.entries(errors).map(([k, msg]) => [k === 'equipmentId' ? 'jf-equipment' : k === 'kind' ? 'jf-kind-repair' : k === 'title' ? 'jf-title'
    : target.level === 'part' ? 'jf-part' : target.level === 'sub' ? 'jf-sub' : 'jf-main', msg] as [string, string]);
  return (
    <Dialog title={editing ? `Edit job ${job!.number}` : 'Add special job'} onClose={requestClose} labelledBy="job-form-title"
      foot={<><button type="button" onClick={requestClose}>Cancel</button><button type="button" className="primary" disabled={busy} onClick={submit}>{busy ? 'Working...' : editing ? 'Save changes' : 'Create job'}</button></>}>
      <ErrorSummary items={summary} focusKey={attempt} />
      {editing ? <Notice tone="info"><p>Editing {job!.number}. Equipment scope, number and creator cannot change.</p></Notice> : null}
      <div className="grid-2">
        <Field label="EQ type *" id="jf-type">{editing ? <select disabled><option>{type}</option></select> : (
          <SearchableSelect value={type} onChange={(e) => { setF({ ...f, type: e.target.value, equipmentId: '' }); setTarget(NO_TARGET); setErrors({}); }}><option value="">{equipment.isPending ? 'Loading equipment...' : 'Choose EQ type'}</option>{types.map((t) => <option key={t} value={t}>{t}</option>)}</SearchableSelect>
        )}</Field>
        <Field label="Equipment *" id="jf-equipment" error={errors.equipmentId}>{editing ? <select disabled><option>{job!.equipment ? job!.equipment.code : `All ${job!.equipmentTypeCode} equipment`}</option></select> : (
          <SearchableSelect value={f.equipmentId} onChange={(e) => { const picked = items.find((x) => x.id === e.target.value); setF({ ...f, equipmentId: e.target.value, type: picked?.type ?? type }); setTarget(NO_TARGET); setErrors({}); }}>
            <option value="">{equipment.isPending ? 'Loading equipment...' : 'Choose equipment'}</option>
            {type ? <option value="all">All {type} equipment</option> : null}
            {eqOptions.map((x) => <option key={x.id} value={x.id}>{x.code}{x.model ? '' : ' (no verified model)'}</option>)}
          </SearchableSelect>
        )}</Field>
      </div>
      <fieldset aria-describedby={errors.kind ? 'jf-kind-err' : undefined}><legend>Kind *</legend><div className="row">
        {(['repair', 'replacement', 'project'] as const).map((k) => <label key={k} className="check"><input type="radio" name="jf-kind" id={`jf-kind-${k}`} checked={f.kind === k} onChange={() => { setF({ ...f, kind: k }); edited('kind'); }} />{KIND_LABEL[k]}</label>)}
      </div>{errors.kind ? <div className="err" id="jf-kind-err"><Icon name="alert" />{errors.kind}</div> : null}</fieldset>
      <Field label="Title *" id="jf-title" error={errors.title} hint="What will be done, in a few words."><input value={f.title} maxLength={200} autoComplete="off" onChange={(e) => { setF({ ...f, title: e.target.value }); edited('title'); }} /></Field>
      <Field label="Description" hint="Optional. Do not enter secrets or personal data."><textarea rows={3} value={f.description} maxLength={4000} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      {fleet ? <Notice tone="info"><p>One shared job for all active {type} equipment, including equipment added later. Progress and completion apply to all.</p></Notice>
        : <TargetFields equipmentId={f.equipmentId} value={target} onChange={(t) => { setTarget(t); edited('target'); }} error={errors.target} />}
      <div className="grid-2">
        <Field label="Planned date" hint={job?.plannedOn ? 'Clearing or moving this date later requires approval.' : 'If known.'}><input type="date" min="2000-01-01" value={f.plannedOn} onChange={(e) => setF({ ...f, plannedOn: e.target.value })} /></Field>
        <Field label="Priority" hint="Simple optional field; no approval workflow."><select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}><option value="">Not set</option><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select></Field>
        <Field label="Responsible person" hint="Optional."><input value={f.responsiblePerson} maxLength={200} onChange={(e) => setF({ ...f, responsiblePerson: e.target.value })} /></Field>
        {!editing ? <fieldset><legend>Initial work status</legend><div className="row">
          {(['pending', 'current'] as const).map((s) => <label key={s} className="check"><input type="radio" name="jf-init" checked={f.initialStatus === s} onChange={() => setF({ ...f, initialStatus: s })} />{s === 'pending' ? 'Pending' : 'Current (started)'}</label>)}
        </div></fieldset> : null}
      </div>
      <p className="muted small">Creating or completing a job never changes the equipment's Ready for OPS / Isolated status; change it with Update status on the equipment page or in EQ Jobs › EQ status.</p>
      {editing ? <Conflict error={edit.error} jobId={job!.id} /> : <ProblemText error={create.error} />}
      {confirmClose ? <DiscardDialog onKeep={() => setConfirmClose(false)} onDiscard={onClose} /> : null}
    </Dialog>
  );
}

/**
 * Prototype dialogs.js confirmDialog for the unsaved-changes guard: Keep editing (focused) or Discard changes. Repair-U2e / N1: like
 * the prototype (document.body.appendChild), it is portalled to document.body as a sibling of the form's dialog, never inside it.
 */
export function DiscardDialog({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  const keep = useRef<HTMLButtonElement>(null);
  useEffect(() => { keep.current?.focus(); }, []);
  return createPortal(
    <Dialog title="Discard unsaved changes?" onClose={onKeep} labelledBy="discard-title"
      foot={<><button ref={keep} type="button" onClick={onKeep}>Keep editing</button><button type="button" className="danger-btn" onClick={onDiscard}>Discard changes</button></>}>
      <p style={{ margin: 0 }}>You have entered data that has not been submitted. Closing now discards it.</p>
    </Dialog>,
    document.body,
  );
}

interface DraftLine {
  key: string; equipmentId: string; positionId: string; mode: 'full' | 'partial'; expected: string | null; removedQuantity: string; removedKnown: boolean; removedDescription: string;
  itemDescription: string; manufacturer: string; modelOrPartNumber: string; serialNumber: string; quantity: string; uom: string; replacedOn: string; note: string; conditionRemarks: string;
}

function inTarget(job: JobDetail, mainId: string, subId: string, posId: string): boolean {
  if (job.target.level === 'main') return mainId === job.target.mainInstanceId;
  if (job.target.level === 'sub') return subId === job.target.subInstanceId;
  if (job.target.level === 'part') return posId === job.target.partPositionId;
  return true;
}

function LineEditor({ job, line, index, onChange, onRemove, taken }: { job: JobDetail; line: DraftLine; index: number; onChange: (l: DraftLine) => void; onRemove: () => void; taken: string[] }) {
  const work = useWork();
  const rights = useWorkRights();
  const sel = useQuery({ queryKey: [...WORK_KEY, 'selectable', line.equipmentId], queryFn: ({ signal }) => work!.get<Selectable>(`/catalog/selectable?equipmentId=${line.equipmentId}`, signal), enabled: !!work && !!line.equipmentId });
  const options = useMemo(() => (sel.data?.mains ?? []).flatMap((m) => m.subs.flatMap((s) => s.positions.filter((p) => inTarget(job, m.instanceId, s.instanceId, p.id)).map((p) => ({ ...p, path: `${m.code} / ${s.code}` })))), [sel.data, job]);
  const position: (SelectablePosition & { path: string }) | undefined = options.find((p) => p.id === line.positionId);
  const state = useQuery({ queryKey: [...WORK_KEY, 'position', line.positionId], queryFn: ({ signal }) => work!.get<PositionState>(`/equipment/${line.equipmentId}/positions/${line.positionId}/installations`, signal), enabled: !!work && !!line.positionId });
  const choose = (id: string) => {
    const p = options.find((o) => o.id === id);
    onChange({ ...line, positionId: id, uom: p?.uom ?? 'ea', quantity: p?.kind === 'quantityLot' ? String(p.nominalQuantity ?? '') : '1', mode: 'full', expected: null });
  };
  const tracked = state.data?.current ?? [];
  // Repair-U2ac2 (D-532..D-534): a line before the part's latest recorded date is back-dated (a leader with a reason; the form shows
  // the reason field), before an app event's date or (back-dated) before the Commissioned on it is refused for everyone.
  const floor = state.data?.dateFloor;
  const dateKind = line.positionId ? classifyBackdate(line.replacedOn, floor) : 'none';
  const dateError = dateKind === 'belowEvent' ? `Not before the latest recorded replacement at this position (${floor?.eventFloorOn}).`
    : dateKind === 'beforeCommissioning' ? `Not before the equipment's Commissioned on date (${floor?.commissionedOn}).` : null;
  return (
    <fieldset className="line-card work-line">
      <legend>Replacement line {index + 1}</legend>
      <div className="grid-2">
        {job.members ? <Field label="Equipment"><SearchableSelect value={line.equipmentId} onChange={(e) => onChange({ ...line, equipmentId: e.target.value, positionId: '' })}><option value="">Choose</option>{job.members.map((m) => <option key={m.id} value={m.id}>{m.code}</option>)}</SearchableSelect></Field> : null}
        <Field label="Main-part position"><SearchableSelect value={line.positionId} onChange={(e) => choose(e.target.value)}><option value="">Choose the specific position</option>{options.filter((o) => o.id === line.positionId || !taken.includes(o.id)).map((o) => <option key={o.id} value={o.id}>{o.path} · {o.displayName}{o.isMajorSparePart ? ' (major spare part)' : ''}</option>)}</SearchableSelect></Field>
        <Field label="Replaced on" error={dateError}><input type="date" min={floor?.eventFloorOn ?? undefined} max={rights.today} value={line.replacedOn} onChange={(e) => onChange({ ...line, replacedOn: e.target.value })} /></Field>
      </div>
      {line.positionId ? (
        <>
          <p className="small">Currently installed: {tracked.length === 0 ? 'nothing tracked (the removed item can be described or left Unknown)' : tracked.map((t) => `${t.itemDescription}${t.serialNumber ? `, S/N ${t.serialNumber}` : ', serial unknown'} (${t.remainingQuantity} ${t.uom}${t.installedOn ? `, since ${t.installedOn}` : ''})`).join('; ')}{state.data?.latestEventDate ? `. Latest recorded event ${state.data.latestEventDate}.` : ''}</p>
          {dateKind === 'backdated' ? <p className="small" data-testid="line-backdated">Back-dated: before the latest recorded date of this part ({floor?.latestRecordedOn}).</p> : null}
          <div className="grid-2">
            {position?.kind === 'quantityLot' ? <Field label="Mode"><select value={line.mode} onChange={(e) => onChange({ ...line, mode: e.target.value as 'full' | 'partial', expected: null })}><option value="full">Full (all open lots)</option><option value="partial">Partial (from one lot)</option></select></Field> : null}
            {line.mode === 'partial' ? (
              <>
                <Field label="Lot removed from"><SearchableSelect value={line.expected ?? ''} onChange={(e) => onChange({ ...line, expected: e.target.value || null })}><option value="">Choose</option>{tracked.map((t) => <option key={t.id} value={t.id}>{t.itemDescription} ({t.remainingQuantity} {t.uom})</option>)}</SearchableSelect></Field>
                <Field label={`Removed quantity (${line.uom})`}><input inputMode="decimal" value={line.removedQuantity} onChange={(e) => onChange({ ...line, removedQuantity: e.target.value })} /></Field>
              </>
            ) : null}
            <Field label={`Installed quantity (${line.uom})`}><input inputMode="decimal" value={line.quantity} disabled={position?.kind !== 'quantityLot'} onChange={(e) => onChange({ ...line, quantity: e.target.value })} /></Field>
          </div>
          {tracked.length === 0 ? (
            <div className="grid-2">
              <label className="check"><input type="checkbox" checked={line.removedKnown} onChange={(e) => onChange({ ...line, removedKnown: e.target.checked })} />Removed item is known</label>
              {line.removedKnown ? <Field label="Removed item description"><input value={line.removedDescription} maxLength={500} onChange={(e) => onChange({ ...line, removedDescription: e.target.value })} /></Field> : null}
            </div>
          ) : null}
          <div className="grid-2">
            <Field label="Installed item description"><input value={line.itemDescription} maxLength={500} onChange={(e) => onChange({ ...line, itemDescription: e.target.value })} /></Field>
            <Field label={position?.isMajorSparePart ? 'Brand (condition form)' : 'Manufacturer (optional)'}><input value={line.manufacturer} maxLength={200} onChange={(e) => onChange({ ...line, manufacturer: e.target.value })} /></Field>
            <Field label="Model / part no. (optional)"><input value={line.modelOrPartNumber} maxLength={200} onChange={(e) => onChange({ ...line, modelOrPartNumber: e.target.value })} /></Field>
            <Field label="Serial (optional)"><input value={line.serialNumber} maxLength={100} onChange={(e) => onChange({ ...line, serialNumber: e.target.value })} /></Field>
          </div>
          {position?.isMajorSparePart ? (
            <div className="nonwork" aria-label="Spare-part condition form">
              <strong>Spare-part condition (saved with the completion):</strong> condition Replaced, replaced date {line.replacedOn || '—'}, brand {line.manufacturer || 'unknown'}, model {line.modelOrPartNumber || 'unknown'}, serial {line.serialNumber || 'unknown'}.
              <Field label="Condition remarks (optional)"><textarea rows={2} value={line.conditionRemarks} maxLength={2000} onChange={(e) => onChange({ ...line, conditionRemarks: e.target.value })} /></Field>
            </div>
          ) : null}
        </>
      ) : null}
      <div><button type="button" className="btn-sm" onClick={onRemove}><Icon name="x" />Remove line</button></div>
    </fieldset>
  );
}

function newLine(job: JobDetail, date: string): DraftLine {
  return {
    key: newIdempotencyKey(), equipmentId: job.equipment?.id ?? '', positionId: '', mode: 'full', expected: null, removedQuantity: '', removedKnown: false, removedDescription: '',
    itemDescription: '', manufacturer: '', modelOrPartNumber: '', serialNumber: '', quantity: '1', uom: 'ea', replacedOn: date, note: '', conditionRemarks: '',
  };
}

/**
 * The user's view of the position is sent as expectedCurrentInstallationId: for a full replacement the newest open item/lot shown
 * in the form, for a partial one the chosen lot. If it changed meanwhile the server answers 409 installation_changed.
 */
function lineBody(l: DraftLine, shown: PositionState | undefined) {
  const expected = l.mode === 'partial' ? l.expected : shown?.newestOpenInstallationId ?? null;
  return {
    partPositionId: l.positionId || null, mode: l.mode, expectedCurrentInstallationId: expected, removedQuantity: l.mode === 'partial' && l.removedQuantity ? Number(l.removedQuantity) : null,
    removedItemKnown: expected ? false : l.removedKnown, removedItemDescription: !expected && l.removedKnown ? l.removedDescription || null : null, removedItemSerial: null,
    itemDescription: l.itemDescription || null, manufacturer: l.manufacturer || null, modelOrPartNumber: l.modelOrPartNumber || null, serialNumber: l.serialNumber || null,
    quantity: l.quantity ? Number(l.quantity) : null, uom: l.uom, replacedOn: l.replacedOn || null, note: l.note || null, conditionRemarks: l.conditionRemarks || null,
  };
}

/**
 * Update progress (U1-C50 / D-194): an overall percentage with a required work date and note. 100 % completes the job in the same
 * dialog with the completion note and the replacement lines (atomic, retry-safe: one Idempotency-Key per dialog). "Complete..."
 * opens the same dialog at 100 %.
 */
export function ProgressDialog({ jobId, complete = false, onClose }: { jobId: string; complete?: boolean; onClose: () => void }) {
  const detail = useJobDetail(jobId);
  if (!detail.data) return <Dialog title={complete ? 'Complete job' : 'Update progress'} onClose={onClose} labelledBy="progress-title">{detail.isError ? <ProblemText error={detail.error} /> : <p className="muted">Loading the job…</p>}</Dialog>;
  return <ProgressForm job={detail.data} complete={complete} onClose={onClose} />;
}

function ProgressForm({ job, complete, onClose }: { job: JobDetail; complete: boolean; onClose: () => void }) {
  const rights = useWorkRights();
  const session = useWorkSession();
  const work = useWork();
  const client = useQueryClient();
  const [reason, setReason] = useState('');
  const [percent, setPercent] = useState(complete ? '100' : String(job.progressPercent ?? 0));
  const [workDate, setWorkDate] = useState(rights.today);
  const [note, setNote] = useState('');
  const committed = job.lines.filter((l) => l.state === 'committed');
  const [lines, setLines] = useState<DraftLine[]>(job.kind === 'replacement' && committed.length === 0 ? [newLine(job, rights.today)] : []);
  const [key] = useState(() => newIdempotencyKey());
  const completing = Number(percent) === 100;
  // Repair-U2ac2 A4 (D-534): back-dated lines follow the register's direct rule: an Admin, HOD or EQ Section Head completes them with a
  // required reason (kept in the installation.backdated audit); anyone else records them as a register request for approval.
  const states = useQueries({ queries: lines.map((l) => ({ queryKey: [...WORK_KEY, 'position', l.positionId], queryFn: ({ signal }: { signal: AbortSignal }) => work!.get<PositionState>(`/equipment/${l.equipmentId}/positions/${l.positionId}/installations`, signal), enabled: !!work && !!l.positionId })) });
  const kinds = completing && job.kind !== 'repair' ? lines.map((l, i) => (l.positionId ? classifyBackdate(l.replacedOn, states[i]?.data?.dateFloor) : 'none')) : [];
  const backdated = kinds.includes('backdated');
  const refused = kinds.some((k) => k === 'belowEvent' || k === 'beforeCommissioning');
  const leader = isEqLeader(session);
  const progress = useWorkCommand((w, body: object) => w.command('POST', `/jobs/${job.id}/progress`, body), onClose);
  const finish = useWorkCommand((w, body: object) => w.command('POST', `/jobs/${job.id}/complete`, body, key), onClose);
  const submit = () => {
    if (completing) finish.mutate({ version: job.version, completedOn: workDate, completionNote: note, lines: lines.map((l) => lineBody(l, client.getQueryData<PositionState>([...WORK_KEY, 'position', l.positionId]))), ...(backdated && leader ? { reason } : {}) });
    else progress.mutate({ version: job.version, percent: Number(percent), workDate, note });
  };
  const busy = progress.isPending || finish.isPending;
  const valid = percent !== '' && Number(percent) >= 0 && Number(percent) <= 100 && !!workDate && note.trim().length > 0
    && !refused && (!backdated || (leader && reason.trim().length > 0));
  return (
    <Dialog title={`${complete ? 'Complete job' : 'Update progress -'} ${job.number}`} onClose={onClose} labelledBy="progress-title" wide={completing && job.kind !== 'repair'}
      foot={<><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary" disabled={busy || !valid} onClick={submit}>{busy ? 'Working...' : completing ? 'Complete job' : 'Save progress'}</button></>}>
      <Notice tone="info"><p><strong>{job.number} - {job.title}</strong><br />Target: {targetText(job)}. Kind: {KIND_LABEL[job.kind]}.</p></Notice>
      {!job.equipment ? <p className="small muted">Progress and completion are shared by all {job.equipmentTypeCode} equipment, including equipment added later.</p> : null}
      {completing ? <Notice tone="warn"><p>{job.equipment ? `Completing this job does not change the equipment status of ${job.equipment.code}.` : 'Completing this job does not change equipment statuses.'}</p></Notice> : null}
      <Field label="Overall progress (%) *" hint="100% completes the job after the required details are entered."><input type="number" min={0} max={100} step={1} inputMode="numeric" value={percent} placeholder="0 to 100" onChange={(e) => setPercent(e.target.value.replace(/[^\d]/g, '').slice(0, 3))} /></Field>
      <div className="grid-2">
        <Field label={completing ? 'Actual completion date *' : 'Work date *'} hint={completing ? 'Work date in Asia/Colombo. The audit timestamp is recorded separately in UTC.' : 'Today or an earlier date; not before the latest update.'}><input type="date" min="2000-01-01" max={rights.today} value={workDate} onChange={(e) => setWorkDate(e.target.value)} /></Field>
        <Field label={completing ? 'Completion note *' : 'Progress note *'}><textarea rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      {!completing ? null : job.kind === 'repair' ? <p className="muted small">Repair jobs take no replacement lines.</p> : (
        <section className="stack" aria-labelledby="cf-lines-h">
          <div className="row between"><h3 id="cf-lines-h">Replacement lines{job.kind === 'project' ? ' (optional)' : ''}</h3><button type="button" className="btn-sm" onClick={() => setLines([...lines, newLine(job, workDate)])}><Icon name="plus" />Add line</button></div>
          {committed.length > 0 ? <p className="small">Committed lines kept from the earlier completion: {committed.map((l: LineView) => l.position.displayName).join(', ')}.</p> : null}
          {lines.map((l, i) => (
            <LineEditor key={l.key} job={job} line={l} index={i} taken={[...lines.filter((_, k) => k !== i).map((x) => x.positionId), ...committed.map((c) => c.position.id)]}
              onChange={(n) => setLines((all) => all.map((x) => (x.key === l.key ? n : x)))} onRemove={() => setLines((all) => all.filter((x) => x.key !== l.key))} />
          ))}
          {backdated ? <Notice tone="warn"><p data-testid="backdated-lines-note">{leader
            ? 'A replacement line is dated before the latest recorded date of its part. Enter a reason: you record it directly (self-authorised) and the reason is kept in the audit.'
            : 'A replacement line is dated before the latest recorded date of its part. Only an Admin, HOD or EQ Section Head completes such a line. Change the date, or record the back-dated replacement in Jobs > Spare parts > Update condition > Record replacement with a reason (it waits for approval).'}</p></Notice> : null}
          {backdated && leader ? <Field label="Reason for the back-dated line *"><textarea rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field> : null}
        </section>
      )}
      <p className="muted small">Recorded once, even if you click twice or retry.</p>
      <Conflict error={progress.error ?? finish.error} jobId={job.id} />
    </Dialog>
  );
}

/** Cancel or Admin reopen with a required reason. */
export function ReasonDialog({ job, path, onClose }: { job: Pick<JobSummary, 'id' | 'number' | 'version'>; path: 'cancel' | 'reopen'; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const save = useWorkCommand((w, body: object) => w.command('POST', `/jobs/${job.id}/${path}`, body), onClose);
  const title = path === 'cancel' ? `Cancel ${job.number}` : `Reopen ${job.number}`;
  return (
    <Dialog title={title} onClose={onClose} labelledBy="reason-title"
      foot={<><button type="button" onClick={onClose}>Keep job</button><button type="button" className={path === 'cancel' ? 'danger-btn' : 'primary'} disabled={save.isPending || !reason.trim()} onClick={() => save.mutate({ version: job.version, reason })}>{save.isPending ? 'Working...' : path === 'cancel' ? 'Cancel job' : 'Reopen job'}</button></>}>
      <p style={{ margin: 0 }}>{path === 'cancel' ? 'The job stays findable with Cancelled, with who cancelled it and why. It is not deleted or counted as Completed.' : 'Reopening makes the job Current again. Committed installations stay committed and are never undone by reopening.'}</p>
      <Field label="Reason *"><textarea rows={2} value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
      <Conflict error={save.error} jobId={job.id} />
    </Dialog>
  );
}
