import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Field, ProblemText } from '../admin/common';
import { ApiError } from '../api/errors';
import { Dialog, Notice } from '../ui/u1';
import { SearchableSelect } from '../ui/SearchableSelect';
import { WORK_KEY, useEquipmentList, useWork, useWorkCommand, useWorkRights } from './common';

export interface ComponentGroup {
  id: string; parentId: string | null; name: string; level: number; active: boolean; available: boolean; version: string | null; legacySubCode?: string | null;
}

export function AddMajorComponent({ equipmentId = '', onDone }: { equipmentId?: string; onDone: () => void }) {
  const work = useWork();
  const rights = useWorkRights();
  const equipment = useEquipmentList();
  const [form, setForm] = useState({ equipmentId, mechanism: '', assembly: '', subAssemblyId: '', name: '', quantity: '', specification: '', brand: '', life: '', condition: 'notRecorded', replacedOn: '', remarks: '' });
  const hierarchy = useQuery({ queryKey: [...WORK_KEY, 'component-groups', form.equipmentId], queryFn: ({ signal }) => work!.get<{ groups: ComponentGroup[] }>(`/equipment/${form.equipmentId}/component-groups`, signal), enabled: !!work && !!form.equipmentId });
  const groups = hierarchy.data?.groups ?? [];
  const add = useWorkCommand((client, body: object) => client.command('POST', `/equipment/${form.equipmentId}/spare-parts`, body), onDone);
  const conflict = add.error instanceof ApiError ? add.error.code : null;
  const eqCode = equipment.data?.items.find(asset => asset.id === form.equipmentId)?.code;
  const valid = !!groups.find(group => group.id === form.subAssemblyId && group.parentId === form.assembly) && !!form.name.trim()
    && (form.condition !== 'replaced' || !!form.replacedOn && form.replacedOn <= rights.today);
  function submit() {
    if (!valid) return;
    add.mutate({ subAssemblyId: form.subAssemblyId, name: form.name, quantity: form.quantity ? Number(form.quantity) : null,
      specification: form.specification || null, brand: form.brand || null, expectedLifeMonths: form.life ? Number(form.life) : null,
      condition: form.condition, replacedOn: form.condition === 'replaced' ? form.replacedOn : null, remarks: form.remarks || null });
  }
  function options(level: number, parent?: string) {
    return groups.filter(group => group.level === level && (parent === undefined || group.parentId === parent))
      .map(group => <option key={group.id} value={group.id}>{group.name}</option>);
  }
  return (
    <Dialog title={`Add major component${eqCode ? ` - ${eqCode}` : ''}`} onClose={onDone} labelledBy="add-spare-title"
      foot={<><button type="button" onClick={onDone}>Cancel</button><button type="submit" form="add-major-component" className="primary" disabled={!valid || add.isPending}>{add.isPending ? 'Working...' : 'Add major component'}</button></>}>
      <form id="add-major-component" className="stack" onSubmit={event => { event.preventDefault(); submit(); }}>
        <p className="small muted">Choose a sub assembly, then add a major component to this asset. A quantity greater than one stays on one register row.</p>
        <div className="grid-2">
          <Field label="Equipment"><SearchableSelect value={form.equipmentId} onChange={e => setForm({ ...form, equipmentId: e.target.value, mechanism: '', assembly: '', subAssemblyId: '' })}><option value="">Choose equipment</option>{equipment.data?.items.filter(asset => asset.lifecycle === 'active').map(asset => <option key={asset.id} value={asset.id}>{asset.code}</option>)}</SearchableSelect></Field>
          <Field label="Mechanism"><SearchableSelect value={form.mechanism} disabled={!form.equipmentId || hierarchy.isPending} onChange={e => setForm({ ...form, mechanism: e.target.value, assembly: '', subAssemblyId: '' })}><option value="">Choose mechanism</option>{options(1)}</SearchableSelect></Field>
          <Field label="Major Assembly"><SearchableSelect value={form.assembly} disabled={!form.mechanism} onChange={e => setForm({ ...form, assembly: e.target.value, subAssemblyId: '' })}><option value="">Choose major assembly</option>{options(2, form.mechanism)}</SearchableSelect></Field>
          <Field label="Sub Assembly"><SearchableSelect value={form.subAssemblyId} disabled={!form.assembly} onChange={e => setForm({ ...form, subAssemblyId: e.target.value })}><option value="">Choose sub assembly</option>{options(3, form.assembly)}</SearchableSelect></Field>
          <Field label="Major Component"><input required maxLength={200} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Qty"><input type="number" min="0.001" step="0.001" max="999999999.999" value={form.quantity} onChange={e => setForm({ ...form, quantity: e.target.value })} /></Field>
          <Field label="Brand"><input maxLength={200} value={form.brand} onChange={e => setForm({ ...form, brand: e.target.value })} /></Field>
          <Field label="Expected life (months)"><input type="number" min="1" max="600" step="0.001" value={form.life} onChange={e => setForm({ ...form, life: e.target.value })} /></Field>
          <Field label="Condition"><select value={form.condition} onChange={e => setForm({ ...form, condition: e.target.value })}><option value="notRecorded">Condition not recorded</option><option value="original">Original</option><option value="replaced">Replaced</option></select></Field>
          {form.condition === 'replaced' ? <Field label="Replacement date"><input type="date" required max={rights.today} value={form.replacedOn} onChange={e => setForm({ ...form, replacedOn: e.target.value })} /></Field> : null}
        </div>
        <Field label="Type / Spec"><textarea value={form.specification} maxLength={2000} rows={2} onChange={e => setForm({ ...form, specification: e.target.value })} /></Field>
        <Field label="Remarks"><textarea value={form.remarks} maxLength={2000} rows={2} onChange={e => setForm({ ...form, remarks: e.target.value })} /></Field>
        {form.equipmentId && hierarchy.isSuccess && !groups.length ? <Notice tone="info">No component hierarchy is available. Ask an Admin to set one up for this equipment type.</Notice> : null}
        <ProblemText error={hierarchy.error ?? add.error} />
        {rights.admin && conflict === 'retired_major_component' ? <Link to={`/admin/eq/equipment/${form.equipmentId}`}>Manage reactivation in the equipment record</Link> : null}
        {rights.admin && conflict === 'hidden_major_component' ? <Link to="/admin/eq/component-hierarchy">Manage reactivation in the component hierarchy</Link> : null}
      </form>
    </Dialog>
  );
}
