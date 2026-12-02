import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Field, ProblemText } from '../admin/common';
import { SearchableSelect } from '../ui/SearchableSelect';
import { Dialog } from '../ui/u1';
import { WORK_KEY, query, useEquipmentList, useWork, useWorkCommand, useWorkRights } from './common';
import type { EquipmentItem, Selectable, SpareType } from './types';

export function canRegisterExistingPart(asset: EquipmentItem): boolean {
  return asset.lifecycle === 'active' && !(asset.usesWorkbookRegister ?? asset.type === 'QC');
}

const ADD_SPARE_FIELDS = {
  positionId: 'Main-part position', sparePartTypeId: 'Spare-part type', expectedLifeMonthsOverride: 'Expected life (months)',
  condition: 'Condition', replacedOn: 'Fitted / replaced date', itemDescription: 'Item description', brand: 'Brand',
  modelOrPartNumber: 'Model / part number', serialNumber: 'Serial number', remarks: 'Remarks', quantity: 'Quantity', body: 'Installation details',
};

export function RegisterExistingPart({ equipmentId = '', positionId = '', scope, onDone }: {
  equipmentId?: string; positionId?: string; scope?: { mainId: string | null; subId: string | null; partId: string | null } | undefined; onDone: () => void;
}) {
  const work = useWork();
  const rights = useWorkRights();
  const equipment = useEquipmentList();
  const types = useQuery({ queryKey: [...WORK_KEY, 'spare-types'], queryFn: ({ signal }) => work!.get<SpareType[]>('/spare-part-types', signal), enabled: !!work });
  const empty = { equipmentId, mainId: scope?.mainId ?? '', subId: scope?.subId ?? '', positionId: scope?.partId ?? positionId, sparePartTypeId: '', life: '', condition: '' as '' | 'original' | 'replaced' | 'keep', replacedOn: '', itemDescription: '', brand: '', modelOrPartNumber: '', serialNumber: '', remarks: '' };
  const [form, setForm] = useState(empty);
  const [submitted, setSubmitted] = useState(false);
  const sel = useQuery({ queryKey: [...WORK_KEY, 'selectable', form.equipmentId], queryFn: ({ signal }) => work!.get<Selectable>(`/catalog/selectable${query({ equipmentId: form.equipmentId })}`, signal), enabled: !!work && !!form.equipmentId });
  const assets = (equipment.data?.items ?? []).filter(canRegisterExistingPart);
  const selectedAsset = assets.find(asset => asset.id === form.equipmentId);
  const mains = selectedAsset ? sel.data?.mains ?? [] : [];
  const subs = mains.flatMap(main => main.subs.map(sub => ({ ...sub, main })));
  const selectedSub = scope ? subs.find(sub => sub.positions.some(position => position.id === form.positionId)) ?? subs.find(sub => sub.instanceId === form.subId) : undefined;
  const mainId = selectedSub?.main.instanceId ?? mains.find(main => main.instanceId === form.mainId)?.instanceId ?? '';
  const subId = selectedSub?.instanceId ?? subs.find(sub => sub.instanceId === form.subId && (!mainId || sub.main.instanceId === mainId))?.instanceId ?? '';
  const availableSubs = subs.filter(sub => !mainId || sub.main.instanceId === mainId);
  const positions = availableSubs.filter(sub => !subId || sub.instanceId === subId).flatMap(sub => sub.positions.filter(position => !position.isMajorSparePart).map(position => ({ ...position, path: `${sub.main.code} / ${sub.code}` })));
  const selectedPositionId = positions.some(position => position.id === form.positionId) ? form.positionId : '';
  const registeredPosition = selectedSub?.positions.find(position => position.id === form.positionId && position.isMajorSparePart);
  const add = useWorkCommand((w, body: object) => w.command('POST', `/equipment/${form.equipmentId}/spare-parts`, body), () => { setForm(empty); onDone(); });
  const recordsItem = form.condition === 'original' || form.condition === 'replaced';
  const life = form.life ? Number(form.life) : null;
  const errors = {
    sparePartTypeId: !form.sparePartTypeId ? 'Choose the spare-part type.' : null,
    expectedLifeMonthsOverride: life !== null && (life < 1 || life > 600) ? 'Enter 1 to 600 months, or leave blank.' : null,
    replacedOn: form.condition === 'replaced' && (!form.replacedOn || form.replacedOn > rights.today) ? 'Enter a replacement date that is not in the future.' : null,
    itemDescription: recordsItem && !form.itemDescription.trim() ? 'Describe the installed item.' : null,
  };
  const submit = () => {
    setSubmitted(true);
    add.reset();
    if (Object.values(errors).some(Boolean)) return;
    add.mutate({
      positionId: selectedPositionId, sparePartTypeId: form.sparePartTypeId, expectedLifeMonthsOverride: life, condition: form.condition,
      replacedOn: form.condition === 'replaced' ? form.replacedOn : null, itemDescription: recordsItem ? form.itemDescription.trim() : null, brand: form.brand || null,
      modelOrPartNumber: form.modelOrPartNumber || null, serialNumber: form.serialNumber || null, remarks: form.remarks || null,
    });
  };
  const eqCode = selectedAsset?.code;
  return (
    <Dialog title={`Register existing position${eqCode ? ` - ${eqCode}` : ''}`} onClose={onDone} labelledBy="add-spare-title"
      foot={<><button type="button" onClick={onDone}>Cancel</button><button type="button" className="primary" disabled={add.isPending || !form.condition || !selectedPositionId} onClick={submit}>{add.isPending ? 'Working...' : 'Register position'}</button></>}>
      <div className="grid-2">
        <Field label="Equipment"><SearchableSelect value={selectedAsset?.id ?? ''} onChange={(e) => setForm({ ...form, equipmentId: e.target.value, mainId: '', subId: '', positionId: '' })}><option value="">Choose equipment</option>{assets.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}</SearchableSelect></Field>
        {scope ? <>
          <Field label="Main mechanism"><SearchableSelect value={mainId} onChange={(e) => setForm({ ...form, mainId: e.target.value, subId: '', positionId: '' })}><option value="">All main mechanisms</option>{mains.map(main => <option key={main.instanceId} value={main.instanceId}>{main.code} · {main.name}</option>)}</SearchableSelect></Field>
          <Field label="Submechanism"><SearchableSelect value={subId} onChange={(e) => setForm({ ...form, mainId, subId: e.target.value, positionId: '' })}><option value="">All submechanisms</option>{availableSubs.map(sub => <option key={sub.instanceId} value={sub.instanceId}>{sub.code} · {sub.name ?? sub.code}</option>)}</SearchableSelect></Field>
        </> : null}
        <Field label="Main-part position" hint={eqCode ? `Confirmed positions of ${eqCode} that are not yet in its register.` : undefined}><SearchableSelect searchable value={registeredPosition?.id ?? selectedPositionId} onChange={(e) => setForm({ ...form, mainId, subId, positionId: e.target.value })}><option value="">{!selectedAsset ? 'Choose equipment first' : positions.length ? 'Choose a position' : 'No position left to add here'}</option>{registeredPosition ? <option value={registeredPosition.id} disabled>{registeredPosition.displayName} (already registered)</option> : null}{positions.map((p) => <option key={p.id} value={p.id}>{p.path} · {p.displayName}</option>)}</SearchableSelect></Field>
        <Field label="Spare-part type *" id="add-spare-type" error={submitted ? errors.sparePartTypeId : null}><SearchableSelect searchable required value={form.sparePartTypeId} onChange={(e) => setForm({ ...form, sparePartTypeId: e.target.value })}><option value="">Choose a type</option>{(types.data ?? []).filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}{t.defaultExpectedLifeMonths ? ` (${t.defaultExpectedLifeMonths} months)` : ' (no default life)'}</option>)}</SearchableSelect></Field>
        <Field label="Expected life (months)" id="add-spare-life" error={submitted ? errors.expectedLifeMonthsOverride : null} hint="Leave blank to use the part-type default. A value here applies to this equipment only."><input inputMode="numeric" value={form.life} onChange={(e) => setForm({ ...form, life: e.target.value.replace(/\D/g, '') })} /></Field>
      </div>
      <fieldset>
        <legend>Condition *</legend>
        <div className="stack">
          {(['original', 'replaced', 'keep'] as const).map((c) => (
            <label key={c} className="check"><input type="radio" name="spare-condition" value={c} checked={form.condition === c} onChange={() => setForm({ ...form, condition: c })} />{c === 'original' ? 'Original (installation date unknown)' : c === 'replaced' ? 'Replaced' : 'Keep the recorded installation'}</label>
          ))}
        </div>
      </fieldset>
      {recordsItem ? (
        <div className="grid-2">
          {form.condition === 'replaced' ? <Field label="Fitted / replaced date *" id="add-spare-date" error={submitted ? errors.replacedOn : null} hint="Business date, not in the future."><input type="date" required max={rights.today} value={form.replacedOn} onChange={(e) => setForm({ ...form, replacedOn: e.target.value })} /></Field> : null}
          <Field label="Item description *" id="add-spare-description" error={submitted ? errors.itemDescription : null} hint="Required for Original or Replaced, even when brand or model is entered."><input required value={form.itemDescription} maxLength={500} onChange={(e) => setForm({ ...form, itemDescription: e.target.value })} /></Field>
          <Field label="Brand"><input value={form.brand} maxLength={200} onChange={(e) => setForm({ ...form, brand: e.target.value })} /></Field>
          <Field label="Model / part number (optional)"><input value={form.modelOrPartNumber} maxLength={200} onChange={(e) => setForm({ ...form, modelOrPartNumber: e.target.value })} /></Field>
          <Field label="Serial number (optional)"><input value={form.serialNumber} maxLength={100} onChange={(e) => setForm({ ...form, serialNumber: e.target.value })} /></Field>
        </div>
      ) : null}
      <Field label="Remarks"><textarea value={form.remarks} maxLength={2000} rows={2} onChange={(e) => setForm({ ...form, remarks: e.target.value })} /></Field>
      {submitted && Object.values(errors).some(Boolean) ? <p className="small" role="alert">Nothing was saved. Complete the marked fields and try again.</p> : null}
      <ProblemText error={equipment.error ?? (selectedAsset ? sel.error : null) ?? types.error ?? add.error} fieldLabels={ADD_SPARE_FIELDS} fallback="The spare-part form could not finish the request. Check the register before trying again." />
    </Dialog>
  );
}
