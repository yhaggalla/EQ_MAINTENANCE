import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ErrorState, LoadingState } from '../app/states';
import type { ComponentGroup } from '../jobs/AddMajorComponent';
import { Dialog } from '../ui/u1';
import { AdminUnavailable, Field, Pill, ProblemText, useAdmin, useCommand } from './common';
import type { EquipmentType } from './types';

type Report = { source: string; sourceSha256: string; outcome: string; missingEquipment: string[]; datedRows: number; historyEvents: number; newHistoryEvents: number; preservedCurrentRecords: number;
  equipment: Array<{ code: string; sourceRows: number; existing: number; new: number; retired: number; restored?: number }> };

const LEVELS = ['Mechanism', 'Major Assembly', 'Sub Assembly'];
const KEY = ['admin', 'component-groups'] as const;
const INVALIDATE = [KEY, ['work'], ['fleet']];

export function ComponentHierarchyPage() {
  const admin = useAdmin();
  const [typeId, setTypeId] = useState('');
  const [editor, setEditor] = useState<{ level: number; name: string; parentId: string; legacySubCode?: string; group?: ComponentGroup } | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [result, setResult] = useState<Report | null>(null);
  const types = useQuery({ queryKey: ['admin', 'types'], queryFn: ({ signal }) => admin!.get<EquipmentType[]>('/equipment-types', signal), enabled: !!admin });
  const type = types.data?.find(item => item.id === typeId) ?? types.data?.find(item => item.code === 'QC') ?? types.data?.[0];
  const workbook = type?.code === 'QC' || type?.code === 'RTG' ? type.code : null;
  const importPath = `/admin/${workbook?.toLowerCase()}-parts`;
  const previewKey = ['admin', 'parts-preview', workbook] as const;
  const base = `/admin/equipment-types/${type?.id ?? ''}/component-groups`;
  const hierarchy = useQuery({ queryKey: [...KEY, type?.id], queryFn: ({ signal }) => admin!.get<{ groups: ComponentGroup[]; legacySubCodes: Array<{ code: string; name: string | null }> }>(base, signal), enabled: !!admin && !!type });
  const preview = useQuery({ queryKey: previewKey, queryFn: ({ signal }) => admin!.get<Report>(`${importPath}/import-preview`, signal), enabled: !!admin && !!workbook && showPreview, staleTime: 0 });
  const save = useCommand((client, input: { group?: ComponentGroup; parentId: string | null; name: string; active?: boolean; legacySubCode?: string }) =>
    client.command(input.group ? 'PUT' : 'POST', input.group ? `${base}/${input.group.id}` : base,
      { parentId: input.parentId, name: input.name, active: input.active, version: input.group?.version, legacySubCode: input.legacySubCode }), INVALIDATE, () => setEditor(null));
  const apply = useCommand((client, sourceSha256: string) => client.command<Report>('POST', `${importPath}/import`, { sourceSha256 }),
    [...INVALIDATE, previewKey], value => { setResult(value); setShowPreview(false); });
  if (!admin) return <AdminUnavailable />;
  const groups = hierarchy.data?.groups ?? [];
  const byId = new Map(groups.map(group => [group.id, group]));
  const legacyCode = editor?.level === 3 ? editor.group?.legacySubCode ?? byId.get(editor.parentId)?.legacySubCode : null;
  const pickLegacyCode = editor?.level === 3 && !!editor.parentId && !legacyCode;
  function namePath(group: ComponentGroup): string {
    const parent = group.parentId ? byId.get(group.parentId) : undefined;
    return parent ? `${namePath(parent)} / ${group.name}` : group.name;
  }
  return <>
    <div className="page-head"><div><h1>Component hierarchy</h1><p>Mechanisms, major assemblies and sub assemblies are shared by all assets of the same type.</p></div><Link className="btn" to="/admin/eq/equipment">Equipment register</Link></div>
    <section className="panel panel-pad stack" aria-label="Hierarchy controls">
      <div className="row"><Field label="Equipment type"><select value={type?.id ?? ''} onChange={event => { setTypeId(event.target.value); setResult(null); save.reset(); }}>
        {types.data?.map(item => <option key={item.id} value={item.id}>{item.code} — {item.name}</option>)}
      </select></Field>
      {LEVELS.map((level, index) => <button type="button" key={level} disabled={!type || (index > 0 && !groups.some(group => group.level === index && group.available))}
        onClick={() => { save.reset(); setEditor({ level: index + 1, name: '', parentId: '' }); }}>Add {level.toLowerCase()}</button>)}
      {workbook ? <button type="button" className="primary" onClick={() => { apply.reset(); setShowPreview(true); }}>Preview {workbook} workbook</button> : null}</div>
      {result ? <p role="status">{workbook} import {result.outcome}. {result.equipment.length} cranes · {result.equipment.reduce((count, row) => count + row.sourceRows, 0)} workbook rows · {result.preservedCurrentRecords} existing current records preserved.</p> : null}
      <ProblemText error={!editor ? save.error : null} />
    </section>
    {types.isError || hierarchy.isError ? <ErrorState error={types.error ?? hierarchy.error} onRetry={() => void (types.isError ? types.refetch() : hierarchy.refetch())} /> :
      types.isPending || (!!type && hierarchy.isPending) ? <LoadingState label="Loading component hierarchy" /> :
      <div className="panel table-wrap"><table><caption className="sr-only">Shared component groups</caption>
        <thead><tr><th scope="col">Level</th><th scope="col">Hierarchy path</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
        <tbody>{[...groups].sort((left, right) => namePath(left).localeCompare(namePath(right))).map(group => <tr key={group.id}>
          <td>{LEVELS[group.level - 1]}</td><td>{namePath(group)}</td><td><Pill tone={group.available ? 'ok' : 'muted'}>{group.available ? 'Active' : group.active ? 'Parent inactive' : 'Inactive'}</Pill></td>
          <td><button type="button" className="btn-sm" onClick={() => { save.reset(); setEditor({ group, level: group.level, name: group.name, parentId: group.parentId ?? '' }); }}>Edit</button></td>
        </tr>)}</tbody>
      </table>{!groups.length ? <p className="panel-pad muted">No groups configured for this equipment type.</p> : null}</div>}
    {editor ? <Dialog title={editor.group ? `Edit ${LEVELS[editor.level - 1]}` : `Add ${LEVELS[editor.level - 1]}`} labelledBy="component-group-editor" onClose={() => setEditor(null)}
      foot={<><button type="button" onClick={() => setEditor(null)}>Cancel</button>
        {editor.group ? <button type="button" disabled={save.isPending} onClick={() => save.mutate({ group: editor.group, parentId: editor.parentId || null, name: editor.group!.name, active: !editor.group!.active })}>{editor.group.active ? 'Deactivate' : 'Reactivate'}</button> : null}
        <button type="submit" form="component-group-form" className="primary" disabled={save.isPending || !editor.name.trim() || (editor.level > 1 && !editor.parentId) || (pickLegacyCode && !editor.group && !editor.legacySubCode)}>Save</button></>}>
      <form id="component-group-form" className="stack" onSubmit={event => { event.preventDefault(); save.mutate({ group: editor.group, parentId: editor.parentId || null, name: editor.name, legacySubCode: editor.legacySubCode || undefined }); }}>
        {editor.level > 1 && !editor.group ? <Field label={LEVELS[editor.level - 2] ?? 'Parent'}><select required value={editor.parentId} onChange={event => setEditor({ ...editor, parentId: event.target.value, legacySubCode: '' })}>
          <option value="">Choose parent</option>{groups.filter(group => group.level === editor.level - 1 && group.available).map(group => <option key={group.id} value={group.id}>{namePath(group)}</option>)}
        </select></Field> : null}
        <Field label="Name"><input required maxLength={200} value={editor.name} onChange={event => setEditor({ ...editor, name: event.target.value })} /></Field>
        {pickLegacyCode ? <Field label="Catalogue submechanism"><select required={!editor.group} value={editor.legacySubCode ?? ''} onChange={event => setEditor({ ...editor, legacySubCode: event.target.value })}>
          <option value="">Choose a catalogue submechanism</option>{hierarchy.data?.legacySubCodes?.map(item => <option key={item.code} value={item.code}>{item.code} · {item.name}</option>)}
        </select></Field> : null}
        {editor.group ? <p className="small muted">Deactivation hides the group and its components across this asset type. It does not delete records or history.</p> : null}
        <ProblemText error={save.error} />
      </form>
    </Dialog> : null}
    {showPreview ? <Dialog title={`Preview ${workbook} workbook import`} labelledBy="part-workbook-preview" onClose={() => setShowPreview(false)}
      foot={<><button type="button" onClick={() => setShowPreview(false)}>Cancel</button><button type="button" className="primary" disabled={!preview.data || preview.isFetching || preview.data.missingEquipment.length > 0 || apply.isPending}
        onClick={() => { if (preview.data) apply.mutate(preview.data.sourceSha256); }}>{apply.isPending ? 'Importing...' : 'Confirm import'}</button></>}>
      {preview.isPending ? <LoadingState label={`Preparing ${workbook} workbook preview`} /> : <ProblemText error={preview.error ?? apply.error} />}
      {preview.data ? <><p>{preview.data.source}</p><p>{preview.data.historyEvents} workbook history events · {preview.data.newHistoryEvents} to add.</p><p className="small muted">Keeps matched position IDs and existing user history. Retires unmatched legacy positions, without deleting history. Restores any workbook part that was retired, removed from the register or renamed.</p>
        {preview.data.missingEquipment.length ? <p role="alert">Register these assets first: {preview.data.missingEquipment.join(', ')}.</p> : null}
        <div className="table-wrap"><table><thead><tr>{(['Crane', 'Rows', 'Matched', 'New', 'Retire', 'Restore'] as const).map(label => <th key={label} scope="col" title={label === 'Restore' ? 'Matched rows whose part was retired, removed from the register or renamed; the import makes them active register parts with the workbook name again (D-496)' : undefined}>{label}</th>)}</tr></thead>
          <tbody>{preview.data.equipment.map(row => <tr key={row.code}><th scope="row">{row.code}</th><td>{row.sourceRows}</td><td>{row.existing}</td><td>{row.new}</td><td>{row.retired}</td><td>{row.restored ?? 0}</td></tr>)}</tbody></table></div></> : null}
    </Dialog> : null}
  </>;
}
