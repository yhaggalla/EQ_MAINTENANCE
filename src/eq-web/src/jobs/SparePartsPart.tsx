import { useMemo, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { ErrorState, LoadingState } from '../app/states';
import { apiUrl } from '../app/paths';
import { Field, Pill, ProblemText, colombo } from '../admin/common';
import { WORK_KEY, WorkUnavailable, query, useEquipmentList, useWork, useWorkCommand, useWorkRights, usePanelFocus } from './common';
import type { Selectable, SparePartRow, SpareType } from './types';

const WHY: Record<string, string> = {
  conditionNotRecorded: 'No prediction (condition not recorded)',
  commissioningDateUnknown: 'No prediction (commissioning date unknown)',
  expectedLifeNotSet: 'No prediction (expected life not set)',
};

/** EQ Jobs > Spare parts condition (S22, APPROVED_REQUIREMENTS s5B): the per-equipment register with predictions and history. */
export function SparePartsPart() {
  const work = useWork();
  const rights = useWorkRights();
  const [params, setParams] = useSearchParams();
  const filter = { equipmentId: params.get('equipment') ?? '', type: params.get('type') ?? '', flag: params.get('flag') ?? '', q: params.get('q') ?? '' };
  function setFilter(next: typeof filter) { const p = new URLSearchParams(params); for (const [key, value] of Object.entries(next)) { const name = key === 'equipmentId' ? 'equipment' : key; if (value) p.set(name, value); else p.delete(name); } setParams(p); }
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<{ row: SparePartRow; mode: 'update' | 'history' } | null>(null);
  const qs = query(filter);
  const list = useQuery({
    queryKey: [...WORK_KEY, 'spare-parts', qs],
    queryFn: ({ signal }) => work!.get<{ rows: SparePartRow[]; counts: { total: number; overdue: number; dueSoon: number; notRecorded: number }; dueSoonDays: number; businessDate: string }>(`/spare-parts${qs}`, signal),
    enabled: !!work,
  });
  const equipment = useEquipmentList(filter.type);

  return (
    <section className="page work-page" aria-labelledby="page-title">
      <h1 id="page-title">Spare parts condition</h1>
      {!work ? <WorkUnavailable /> : (
        <>
          {list.data ? (
            <div className="work-tiles" role="group" aria-label="Spare parts counts">
              {([['', 'All parts', list.data.counts.total], ['overdue', 'Overdue', list.data.counts.overdue], ['dueSoon', `Due soon (${list.data.dueSoonDays} d)`, list.data.counts.dueSoon], ['notRecorded', 'Not recorded', list.data.counts.notRecorded]] as const).map(([flag, label, n]) => (
                <button key={label} type="button" className={`work-tile${filter.flag === flag ? ' active' : ''}`} aria-pressed={filter.flag === flag} onClick={() => setFilter({ ...filter, flag })}>
                  <span className="work-tile-n">{n}</span><span>{label}</span>
                </button>
              ))}
            </div>
          ) : null}
          <div className="admin-toolbar" role="search">
            <Field label="Type">
              <select value={filter.type} onChange={(e) => setFilter({ ...filter, type: e.target.value, equipmentId: '' })}>
                <option value="">All types</option><option value="QC">QC</option><option value="RTG">RTG</option><option value="ES">ES</option>
              </select>
            </Field>
            <Field label="Equipment">
              <select value={filter.equipmentId} onChange={(e) => setFilter({ ...filter, equipmentId: e.target.value })}>
                <option value="">All equipment</option>
                {(equipment.data?.items ?? []).map((e) => <option key={e.id} value={e.id}>{e.code}</option>)}
              </select>
            </Field>
            <Field label="Search part or equipment"><input value={filter.q} maxLength={100} onChange={(e) => setFilter({ ...filter, q: e.target.value })} /></Field>
            {rights.write ? <button type="button" className="btn btn-primary" onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add spare part'}</button> : <Pill tone="muted">Read-only</Pill>}
          </div>
          {adding ? <AddSparePart equipmentId={filter.equipmentId} onDone={() => setAdding(false)} /> : null}
          {rights.export ? <div className="admin-actions"><a className="btn" href={apiUrl(`/exports/spare-parts.xlsx${qs}`)} download>Export to Excel</a></div> : null}
          {open ? <RowPanel row={open.row} mode={open.mode} onClose={() => setOpen(null)} /> : null}
          {list.isPending ? <LoadingState label="Loading the spare-part register" /> : list.isError ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : (
            <table className="admin-table compact" data-testid="spare-parts-table">
              <thead><tr><th>Equipment</th><th>Position</th><th>Type</th><th>Condition</th><th>Brand / model / serial</th><th>Replaced</th><th>Life</th><th>Next predicted</th><th>Remarks</th><th /></tr></thead>
              <tbody>
                {list.data.rows.length === 0 ? <tr><td colSpan={10}>No major spare parts in this view. Parts are added by EQ Team or Admin; nothing is assumed original or healthy.</td></tr> : list.data.rows.map((r) => (
                  <tr key={r.position.id}>
                    <td>{r.equipment.code}</td>
                    <td><div>{r.position.displayName}</div><div className="muted small">{r.position.mainCode} / {r.position.subCode} · <code>{r.position.semanticKey}</code></div></td>
                    <td>{r.sparePartType?.name ?? '-'}</td>
                    <td>{r.condition === 'original' ? 'Original' : r.condition === 'replaced' ? (r.replacedPartial ? 'Replaced (partial)' : 'Replaced') : <Pill tone="muted">Not recorded</Pill>}</td>
                    <td>{[r.brand, r.modelOrPartNumber, r.serialNumber ? `S/N ${r.serialNumber}` : null].filter(Boolean).join(' · ') || <span className="muted">Unknown</span>}</td>
                    <td>{r.replacedOn ?? '-'}</td>
                    <td>{r.expectedLifeMonths ? `${r.expectedLifeMonths} mo (${r.expectedLifeSource})` : '-'}</td>
                    <td>{r.nextPredictedReplacement ? <>{r.nextPredictedReplacement} {r.flag === 'overdue' ? <Pill tone="danger">Overdue</Pill> : r.flag === 'dueSoon' ? <Pill tone="warn">Due soon</Pill> : null}</> : <span className="muted small">{WHY[r.predictionUnavailableReason ?? ''] ?? '-'}</span>}</td>
                    <td className="small">{r.remarks ?? ''}</td>
                    <td className="admin-row-actions">
                      <button type="button" className="btn btn-small" onClick={() => setOpen({ row: r, mode: 'history' })}>History</button>
                      {rights.write && r.equipment.lifecycle === 'active' ? <button type="button" className="btn btn-small" onClick={() => setOpen({ row: r, mode: 'update' })}>Update condition</button> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {list.data ? <p className="muted small">Next predicted replacement is a calendar estimate from the expected life, not a condition assessment. Business date {list.data.businessDate} (Asia/Colombo).</p> : null}
        </>
      )}
    </section>
  );
}

function AddSparePart({ equipmentId = '', onDone }: { equipmentId?: string; onDone: () => void }) {
  const work = useWork();
  const rights = useWorkRights();
  const equipment = useEquipmentList();
  const types = useQuery({ queryKey: [...WORK_KEY, 'spare-types'], queryFn: ({ signal }) => work!.get<SpareType[]>('/spare-part-types', signal), enabled: !!work });
  const empty = { equipmentId, positionId: '', sparePartTypeId: '', life: '', condition: '' as '' | 'original' | 'replaced' | 'keep', replacedOn: '', itemDescription: '', brand: '', modelOrPartNumber: '', serialNumber: '', remarks: '' };
  const [form, setForm] = useState(empty);
  const sel = useQuery({ queryKey: [...WORK_KEY, 'selectable', form.equipmentId], queryFn: ({ signal }) => work!.get<Selectable>(`/catalog/selectable?equipmentId=${form.equipmentId}`, signal), enabled: !!work && !!form.equipmentId });
  const positions = useMemo(() => (sel.data?.mains ?? []).flatMap((m) => m.subs.flatMap((s) => s.positions.filter((p) => !p.isMajorSparePart).map((p) => ({ ...p, path: `${m.code} / ${s.code}` })))), [sel.data]);
  const add = useWorkCommand((w, body: object) => w.command('POST', `/equipment/${form.equipmentId}/spare-parts`, body), () => { setForm(empty); onDone(); });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate({
      positionId: form.positionId || null, sparePartTypeId: form.sparePartTypeId || null, expectedLifeMonthsOverride: form.life ? Number(form.life) : null, condition: form.condition || null,
      replacedOn: form.condition === 'replaced' ? form.replacedOn || null : null, itemDescription: form.itemDescription || null, brand: form.brand || null,
      modelOrPartNumber: form.modelOrPartNumber || null, serialNumber: form.serialNumber || null, remarks: form.remarks || null,
    });
  };
  return (
    <form className="admin-card" onSubmit={submit} aria-labelledby="add-spare-title">
      <h2 id="add-spare-title">Add spare part</h2>
      <div className="admin-grid">
        <Field label="Equipment"><select value={form.equipmentId} onChange={(e) => setForm({ ...form, equipmentId: e.target.value, positionId: '' })}><option value="">Choose</option>{(equipment.data?.items ?? []).map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</select></Field>
        <Field label="Position (not yet in the register)"><select value={form.positionId} onChange={(e) => setForm({ ...form, positionId: e.target.value })}><option value="">Choose</option>{positions.map((p) => <option key={p.id} value={p.id}>{p.path} · {p.displayName}</option>)}</select></Field>
        <Field label="Spare-part type"><select value={form.sparePartTypeId} onChange={(e) => setForm({ ...form, sparePartTypeId: e.target.value })}><option value="">Choose</option>{(types.data ?? []).filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}{t.defaultExpectedLifeMonths ? ` (${t.defaultExpectedLifeMonths} mo)` : ''}</option>)}</select></Field>
        <Field label="Expected life override (months, optional)"><input inputMode="numeric" value={form.life} onChange={(e) => setForm({ ...form, life: e.target.value.replace(/\D/g, '') })} /></Field>
      </div>
      <fieldset className="admin-status-choice">
        <legend>Current condition (choose)</legend>
        {(['original', 'replaced', 'keep'] as const).map((c) => (
          <label key={c} className="admin-check"><input type="radio" name="spare-condition" value={c} checked={form.condition === c} onChange={() => setForm({ ...form, condition: c })} /> {c === 'original' ? 'Original (installation date unknown)' : c === 'replaced' ? 'Replaced' : 'Keep the recorded installation'}</label>
        ))}
      </fieldset>
      {form.condition === 'original' || form.condition === 'replaced' ? (
        <div className="admin-grid">
          {form.condition === 'replaced' ? <Field label="Replaced date"><input type="date" max={rights.today} value={form.replacedOn} onChange={(e) => setForm({ ...form, replacedOn: e.target.value })} /></Field> : null}
          <Field label="Item description"><input value={form.itemDescription} maxLength={500} onChange={(e) => setForm({ ...form, itemDescription: e.target.value })} /></Field>
          <Field label="Brand (optional)"><input value={form.brand} maxLength={200} onChange={(e) => setForm({ ...form, brand: e.target.value })} /></Field>
          <Field label="Model / part no. (optional)"><input value={form.modelOrPartNumber} maxLength={200} onChange={(e) => setForm({ ...form, modelOrPartNumber: e.target.value })} /></Field>
          <Field label="Serial (optional)"><input value={form.serialNumber} maxLength={100} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} /></Field>
        </div>
      ) : null}
      <Field label="Remarks (optional)"><textarea value={form.remarks} maxLength={2000} onChange={(e) => setForm({ ...form, remarks: e.target.value })} /></Field>
      <ProblemText error={add.error} />
      <div className="admin-actions">
        <button type="submit" className="btn btn-primary" disabled={add.isPending || !form.condition || !form.positionId}>Add to register</button>
        <button type="button" className="btn" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}

interface HistoryRow { id: string; revision: number; source: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null; reason: string | null; job: { id: string; number: string } | null; actor: { displayName: string } | null; occurredUtc: string }

export function RowPanel({ row, mode, onClose }: { row: SparePartRow; mode: 'update' | 'history'; onClose: () => void }) {
  const work = useWork();
  const rights = useWorkRights();
  const history = useQuery({
    queryKey: [...WORK_KEY, 'spare-history', row.position.id],
    queryFn: ({ signal }) => work!.get<{ history: HistoryRow[]; installationPeriods: Array<{ id: string; itemDescription: string; manufacturer: string | null; modelOrPartNumber: string | null; serialNumber: string | null; installedOn: string | null; closedOn: string | null; state: string }> }>(`/equipment/${row.equipment.id}/positions/${row.position.id}/spare-part/history`, signal),
    enabled: !!work && mode === 'history',
  });
  const [action, setAction] = useState<'original' | 'replacement' | 'amend' | 'remarks' | 'void'>(row.condition ? 'replacement' : 'original');
  const [f, setF] = useState({ itemDescription: '', brand: row.brand ?? '', modelOrPartNumber: row.modelOrPartNumber ?? '', serialNumber: row.serialNumber ?? '', replacedOn: '', remarks: row.remarks ?? '', reason: '', quantity: '1', removedKnown: false, removedDescription: '' });
  const base = `/equipment/${row.equipment.id}/positions/${row.position.id}/spare-part`;
  const cmd = useWorkCommand((w, x: { path: string; body: object }) => w.command('POST', `${base}/${x.path}`, x.body), onClose);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = row.version;
    if (action === 'original') cmd.mutate({ path: 'record-original', body: { version: v, itemDescription: f.itemDescription || null, brand: f.brand || null, modelOrPartNumber: f.modelOrPartNumber || null, serialNumber: f.serialNumber || null, remarks: f.remarks || null } });
    else if (action === 'replacement') cmd.mutate({ path: 'record-replacement', body: { version: v, expectedCurrentInstallationId: row.currentInstallationId, replacedOn: f.replacedOn || null, itemDescription: f.itemDescription || null, brand: f.brand || null, modelOrPartNumber: f.modelOrPartNumber || null, serialNumber: f.serialNumber || null, removedItemKnown: row.currentInstallationId ? false : f.removedKnown, removedItemDescription: !row.currentInstallationId && f.removedKnown ? f.removedDescription || null : null, removedItemSerial: null, quantity: Number(f.quantity), uom: row.position.uom, remarks: f.remarks || null } });
    else if (action === 'amend') cmd.mutate({ path: 'amend', body: { version: v, itemDescription: f.itemDescription || null, brand: f.brand || null, modelOrPartNumber: f.modelOrPartNumber || null, serialNumber: f.serialNumber || null, reason: f.reason || null } });
    else if (action === 'remarks') cmd.mutate({ path: 'remarks', body: { version: v, remarks: f.remarks || null } });
    else cmd.mutate({ path: 'void-latest', body: { version: v, reason: f.reason || null } });
  };
  const title = `${row.equipment.code} · ${row.position.displayName}`;
  const heading = usePanelFocus<HTMLHeadingElement>();
  return (
    <div className="admin-card work-panel" role="region" aria-label={mode === 'history' ? `History of ${title}` : `Update ${title}`}>
      <div className="work-panel-head"><h2 ref={heading} tabIndex={-1}>{mode === 'history' ? 'History' : 'Update condition'}: {title}</h2><button type="button" className="btn btn-small" onClick={onClose}>Close</button></div>
      {mode === 'history' ? (
        history.isPending ? <LoadingState label="Loading history" /> : history.isError ? <ErrorState error={history.error} onRetry={() => void history.refetch()} /> : (
          <>
            <h3>Installation periods</h3>
            {history.data.installationPeriods.length === 0 ? <p className="muted">No installation recorded. This is not proof that the part is original or healthy.</p> : (
              <ul>{history.data.installationPeriods.map((i) => <li key={i.id}>{i.itemDescription}{i.manufacturer ? ` · ${i.manufacturer}` : ''}{i.modelOrPartNumber ? ` · ${i.modelOrPartNumber}` : ''}{i.serialNumber ? `, S/N ${i.serialNumber}` : ', serial unknown'}: {i.installedOn ?? 'installation date unknown'} to {i.closedOn ?? (i.state === 'open' ? 'now' : '-')}</li>)}</ul>
            )}
            <h3>Register changes (append-only)</h3>
            <table className="admin-table compact" data-testid="spare-history">
              <thead><tr><th>Rev</th><th>When (Colombo)</th><th>Who</th><th>Source</th><th>Before</th><th>After</th><th>Reason / job</th></tr></thead>
              <tbody>{history.data.history.map((h) => (
                <tr key={h.id}><td>{h.revision}</td><td>{colombo(h.occurredUtc)}</td><td>{h.actor?.displayName ?? '-'}</td><td>{h.source}</td>
                  <td className="small">{summary(h.before)}</td><td className="small">{summary(h.after)}</td><td className="small">{h.reason ?? ''}{h.job ? ` ${h.job.number}` : ''}</td></tr>
              ))}</tbody>
            </table>
          </>
        )
      ) : (
        <form onSubmit={submit}>
          <fieldset className="admin-status-choice"><legend>Action</legend>
            {!row.condition ? <label className="admin-check"><input type="radio" name="sp-action" checked={action === 'original'} onChange={() => setAction('original')} /> Record Original</label> : null}
            <label className="admin-check"><input type="radio" name="sp-action" checked={action === 'replacement'} onChange={() => setAction('replacement')} /> Record replacement (work done without a special job)</label>
            {row.currentInstallationId ? <label className="admin-check"><input type="radio" name="sp-action" checked={action === 'amend'} onChange={() => setAction('amend')} /> Amend current item</label> : null}
            <label className="admin-check"><input type="radio" name="sp-action" checked={action === 'remarks'} onChange={() => setAction('remarks')} /> Edit remarks</label>
            {rights.admin && row.condition ? <label className="admin-check"><input type="radio" name="sp-action" checked={action === 'void'} onChange={() => setAction('void')} /> Void latest entry (Admin)</label> : null}
          </fieldset>
          {action === 'replacement' ? <Field label="Replaced date"><input type="date" max={rights.today} value={f.replacedOn} onChange={(e) => setF({ ...f, replacedOn: e.target.value })} /></Field> : null}
          {action === 'replacement' && row.position.kind === 'quantityLot' ? <Field label={`Quantity (${row.position.uom})`}><input inputMode="decimal" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></Field> : null}
          {action === 'replacement' && !row.currentInstallationId ? (
            <label className="admin-check"><input type="checkbox" checked={f.removedKnown} onChange={(e) => setF({ ...f, removedKnown: e.target.checked })} /> The removed item is known (otherwise it is recorded as Unknown)</label>
          ) : null}
          {action === 'replacement' && !row.currentInstallationId && f.removedKnown ? <Field label="Removed item description"><input value={f.removedDescription} onChange={(e) => setF({ ...f, removedDescription: e.target.value })} /></Field> : null}
          {action === 'original' || action === 'replacement' || action === 'amend' ? (
            <div className="admin-grid">
              <Field label="Item description"><input value={f.itemDescription} maxLength={500} onChange={(e) => setF({ ...f, itemDescription: e.target.value })} placeholder={action === 'amend' ? row.itemDescription ?? '' : ''} /></Field>
              <Field label="Brand"><input value={f.brand} maxLength={200} onChange={(e) => setF({ ...f, brand: e.target.value })} /></Field>
              <Field label="Model / part no."><input value={f.modelOrPartNumber} maxLength={200} onChange={(e) => setF({ ...f, modelOrPartNumber: e.target.value })} /></Field>
              <Field label="Serial"><input value={f.serialNumber} maxLength={100} onChange={(e) => setF({ ...f, serialNumber: e.target.value })} /></Field>
            </div>
          ) : null}
          {action !== 'amend' && action !== 'void' ? <Field label="Remarks"><textarea value={f.remarks} maxLength={2000} onChange={(e) => setF({ ...f, remarks: e.target.value })} /></Field> : null}
          {action === 'amend' || action === 'void' ? <Field label="Reason (required)"><input value={f.reason} maxLength={500} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field> : null}
          <ProblemText error={cmd.error} />
          <div className="admin-actions"><button type="submit" className="btn btn-primary" disabled={cmd.isPending}>Save</button></div>
        </form>
      )}
    </div>
  );
}

function summary(v: Record<string, unknown> | null): string {
  if (!v) return '-';
  const parts = [v.condition ?? 'not recorded', v.replacedOn ? `replaced ${String(v.replacedOn)}` : null, v.brand, v.modelOrPartNumber, v.serialNumber ? `S/N ${String(v.serialNumber)}` : null, v.remarks ? `"${String(v.remarks)}"` : null];
  return parts.filter(Boolean).map(String).join(' · ');
}
