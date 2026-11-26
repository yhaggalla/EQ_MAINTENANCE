import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Field, ProblemText, useAdmin } from '../admin/common';
import type { EngineeringLevel } from '../api/types';
import { useSession } from '../app/session';
import { ErrorState, LoadingState } from '../app/states';
import { Dialog } from '../ui/u1';
import { approvalsKey, levelLabels } from './approvalData';
import { Link } from 'react-router';

interface Person {
  profileId: string;
  displayName: string;
  userName: string;
  active: boolean;
  section: 'EQ' | 'FAC' | null;
  level: EngineeringLevel;
  version: number;
}

const key = ['admin', 'engineering-hierarchy'] as const;

export function HierarchyPanel() {
  const admin = useAdmin();
  const session = useSession();
  const client = useQueryClient();
  const enabled = !!admin && !!session.data?.engineering;
  const data = useQuery({ queryKey: key, enabled, queryFn: ({ signal }) => admin!.get<{ department: string; items: Person[] }>('/admin/access/hierarchy', signal) });
  const [edit, setEdit] = useState<Person | null>(null);
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
  const save = useMutation({ mutationFn: (person: Person) => admin!.command('PUT', `/admin/access/hierarchy/${person.profileId}`, {
    section: person.section, level: person.level, version: person.version, reason: reason.trim(),
  }), onSuccess: () => { setEdit(null); void client.invalidateQueries({ queryKey: key }); void client.invalidateQueries({ queryKey: ['session'] });
    void client.invalidateQueries({ queryKey: approvalsKey }); } });
  if (!enabled) return null;
  if (data.isPending) return <LoadingState label="Loading Engineering hierarchy" />;
  if (data.isError) return <ErrorState error={data.error} onRetry={() => void data.refetch()} />;
  const selected = data.data.items.filter((person) => `${person.displayName} ${person.userName} ${person.section ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  const close = () => { if (!save.isPending) setEdit(null); };
  return <section className="admin-card approval-hierarchy" aria-labelledby="engineering-hierarchy-title">
    <div className="row between"><h2 id="engineering-hierarchy-title">{data.data.department} hierarchy</h2><Link to="/admin/eq/audit?action=access.hierarchy.assign">Assignment history</Link></div>
    <p className="muted">Section Heads need their section’s Portal Team role or Admin. The HOD can hold either Team role or Admin. Assignments do not change Portal roles or work permissions.</p>
    <Field label="Find a profile"><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></Field>
    <ul className="hierarchy-people">{selected.map((person) => <li key={person.profileId} className="row between">
      <div><strong>{person.displayName}</strong> <span className="small muted">{person.userName}</span>
        <div><span className="tag">{person.section ?? 'Unassigned'}</span> <span>{levelLabels[person.level]}</span>{!person.active ? ' \u00b7 Inactive' : ''}</div>
      </div>
      {person.active ? <button type="button" className="btn-sm" aria-label={`Edit hierarchy for ${person.displayName}`} onClick={() => {
        save.reset(); setReason(''); setEdit(person);
      }}>Edit</button> : null}
    </li>)}</ul>
    {selected.length === 0 ? <p className="muted">No profiles match.</p> : null}
    {edit ? <Dialog title={`Assign hierarchy: ${edit.displayName}`} onClose={close}
      foot={<><button type="button" className="btn" onClick={close} disabled={save.isPending}>Cancel</button>
        <button type="submit" form="hierarchy-assignment" className="btn btn-primary" disabled={save.isPending || !edit.section || !reason.trim()}>Save assignment</button></>}>
      <form id="hierarchy-assignment" onSubmit={(event) => { event.preventDefault(); save.mutate(edit); }}>
        <Field label="Section"><select value={edit.section ?? ''} required onChange={(event) => setEdit({ ...edit, section: event.target.value as Person['section'] })}>
          <option value="">Choose a section</option><option value="EQ">EQ</option><option value="FAC">FAC</option>
        </select></Field>
        <Field label="Level"><select value={edit.level} onChange={(event) => setEdit({ ...edit, level: event.target.value as EngineeringLevel })}>
          {Object.entries(levelLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></Field>
        <Field label="Reason"><textarea required maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} /></Field>
        <ProblemText error={save.error} />
      </form>
    </Dialog> : null}
  </section>;
}
