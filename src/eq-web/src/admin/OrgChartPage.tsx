import { useId, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router';
import { ApiError } from '../api/errors';
import type { EngineeringLevel } from '../api/types';
import { approvalsKey, levelLabels } from '../approvals/approvalData';
import { ErrorState, LoadingState } from '../app/states';
import { Dialog } from '../ui/u1';
import { AdminUnavailable, Field, ProblemText, useAdmin } from './common';

/** One profile as `GET /admin/access/hierarchy` returns it (ApprovalWork.HierarchyAsync). */
interface Person {
  profileId: string;
  displayName: string;
  userName: string;
  active: boolean;
  section: 'EQ' | 'FAC' | null;
  level: EngineeringLevel;
  version: number;
}
interface HierarchyData { department: string; sections?: string[]; items: Person[] }

const HIERARCHY_KEY = ['admin', 'engineering-hierarchy'] as const;
const SECTIONS = ['EQ', 'FAC'] as const;

/** The chart's groups, built from the stored profiles only. Nobody is left out: a profile lands in exactly one place. */
export function buildOrgChart(items: Person[], search: string) {
  const term = search.trim().toLowerCase();
  const matches = (p: Person) => !term || `${p.displayName} ${p.userName} ${p.section ?? ''}`.toLowerCase().includes(term);
  const active = items.filter((p) => p.active);
  const hod = active.filter((p) => p.level === 'hod');
  const heads = Object.fromEntries(SECTIONS.map((s) => [s, active.filter((p) => p.level === 'sectionHead' && p.section === s)])) as Record<(typeof SECTIONS)[number], Person[]>;
  const users = Object.fromEntries(SECTIONS.map((s) => [s, active.filter((p) => p.level === 'user' && p.section === s && matches(p))])) as Record<(typeof SECTIONS)[number], Person[]>;
  const placed = new Set<string>([...hod, ...SECTIONS.flatMap((s) => heads[s]), ...SECTIONS.flatMap((s) => active.filter((p) => p.level === 'user' && p.section === s))].map((p) => p.profileId));
  const notAssigned = active.filter((p) => !placed.has(p.profileId) && matches(p));
  const inactive = items.filter((p) => !p.active && matches(p));
  return { hod, heads, users, notAssigned, inactive };
}

function PersonLine({ person, onEdit, showSection }: { person: Person; onEdit: (p: Person) => void; showSection?: boolean }) {
  return (
    <div className="org-person">
      <div className="org-person-text">
        <strong>{person.displayName}</strong> <span className="small muted">{person.userName}</span>
        <div>
          {showSection ? <span className="tag">{person.section ?? 'No section'}</span> : null} <span>{levelLabels[person.level]}</span>{!person.active ? ' · Inactive' : ''}
        </div>
      </div>
      {person.active ? <button type="button" className="btn-sm" aria-label={`Edit hierarchy for ${person.displayName}`} onClick={() => onEdit(person)}>Edit</button> : null}
    </div>
  );
}

/** A leadership position: its people, or Vacant. */
function Position({ title, people, onEdit }: { title: string; people: Person[]; onEdit: (p: Person) => void }) {
  return (
    <div className={`org-box${people.length ? '' : ' org-vacant'}`}>
      <span className="org-role">{title}</span>
      {people.length ? people.map((p) => <PersonLine key={p.profileId} person={p} onEdit={onEdit} />) : <strong className="org-vacant-text">Vacant</strong>}
    </div>
  );
}

function UserList({ title, people, searching, onEdit }: { title: string; people: Person[]; searching: boolean; onEdit: (p: Person) => void }) {
  const id = useId();
  return (
    <div className="org-users">
      <p className="org-users-title" id={id}>{title} ({people.length})</p>
      {people.length ? <ul aria-labelledby={id}>{people.map((p) => <li key={p.profileId}><PersonLine person={p} onEdit={onEdit} /></li>)}</ul>
        : <p className="muted small">{searching ? 'No users match.' : 'No users assigned'}</p>}
    </div>
  );
}

/**
 * Admin > People & access > Org chart (Admin rearrangement Stage C, D-559..D-563, U2-C71). Draws the stored Engineering hierarchy
 * (Engineering > HOD > EQ and FAC Section Heads > users of each section) from `GET /admin/access/hierarchy` and edits it through the
 * existing `PUT /admin/access/hierarchy/{profileId}` (version check, required reason, audit entry). The panel moved here from the Access
 * matrix page; the workflow is unchanged. Both calls are Admin only on the server (policy admin.access on the whole route group).
 */
export function OrgChartPage() {
  const admin = useAdmin();
  const client = useQueryClient();
  const data = useQuery({ queryKey: HIERARCHY_KEY, enabled: !!admin, queryFn: ({ signal }) => admin!.get<HierarchyData>('/admin/access/hierarchy', signal) });
  const [edit, setEdit] = useState<Person | null>(null);
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
  const [saved, setSaved] = useState('');
  const save = useMutation({
    mutationFn: (person: Person) => admin!.command('PUT', `/admin/access/hierarchy/${person.profileId}`, {
      section: person.section, level: person.level, version: person.version, reason: reason.trim(),
    }),
    onSuccess: (_result, person) => {
      setEdit(null); setSaved(`Assignment saved for ${person.displayName}.`);
      void client.invalidateQueries({ queryKey: HIERARCHY_KEY }); void client.invalidateQueries({ queryKey: ['session'] });
      void client.invalidateQueries({ queryKey: approvalsKey });
    },
    // A refused change (stale version, taken slot, inactive profile) shows the server's message; the chart is reloaded and the open form
    // shows the current assignment so it can be reviewed before it is saved again.
    onError: async (error, person) => {
      if (!(error instanceof ApiError) || error.status !== 409) return;
      await client.refetchQueries({ queryKey: HIERARCHY_KEY });
      const fresh = client.getQueryData<HierarchyData>(HIERARCHY_KEY)?.items.find((p) => p.profileId === person.profileId);
      setEdit((open) => (open && open.profileId === person.profileId && fresh && fresh.active ? fresh : open));
    },
  });
  if (!admin) return <AdminUnavailable />;
  const open = (person: Person) => { save.reset(); setReason(''); setSaved(''); setEdit(person); };
  const close = () => { if (!save.isPending) setEdit(null); };
  const chart = data.data ? buildOrgChart(data.data.items, search) : null;
  const searching = search.trim() !== '';
  return (
    <section className="admin-page org-chart-page" aria-labelledby="org-title">
      <h1 id="org-title">Org chart</h1>
      <p className="muted">The Engineering hierarchy as it is stored: HOD, the EQ and FAC Section Heads, and the users of each section. To fill a vacant position or move someone, choose Edit on that person. Section Heads need their section’s Portal Team role or Admin; the HOD can hold either Team role or Admin. Assignments do not change Portal roles or work permissions.</p>
      {data.isPending ? <LoadingState label="Loading the org chart" /> : data.isError && !data.data ? <ErrorState error={data.error} onRetry={() => void data.refetch()} />
        : data.data!.items.length === 0 ? (
          <div className="state state-empty" data-testid="org-empty"><p>No user profiles exist yet, so there is nobody to place in the chart.</p></div>
        ) : (
          <>
            <div className="admin-toolbar">
              <Field label="Find a profile"><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></Field>
              <Link to="/admin/eq/audit?action=access.hierarchy.assign">Assignment history</Link>
            </div>
            {data.isError ? (
              <div className="stack" data-testid="org-refresh-error">
                <ProblemText error={data.error} fallback="The chart could not be refreshed. The people shown may be out of date." />
                <div><button type="button" className="btn" onClick={() => void data.refetch()}>Try again</button></div>
              </div>
            ) : null}
            <div aria-live="polite" className="org-saved">{saved ? <p className="notice info" role="status">{saved}</p> : null}</div>
            <ul className="org-tree" aria-label={`${data.data!.department} organisation chart`} data-testid="org-tree">
              <li>
                <div className="org-box org-dept"><span className="org-role">Department</span><strong>{data.data!.department}</strong></div>
                <ul>
                  <li>
                    <Position title="HOD" people={chart!.hod} onEdit={open} />
                    <ul>
                      {SECTIONS.map((section) => (
                        <li key={section}>
                          <Position title={`${section} Section Head`} people={chart!.heads[section]} onEdit={open} />
                          <UserList title={`${section} users`} people={chart!.users[section]} searching={searching} onEdit={open} />
                        </li>
                      ))}
                    </ul>
                  </li>
                </ul>
              </li>
            </ul>
            <div className="org-extra" data-testid="org-not-assigned">
              <h2>Not assigned</h2>
              <p className="muted small">Active profiles with no section or no level yet. Choose Edit to place them.</p>
              {chart!.notAssigned.length ? <ul>{chart!.notAssigned.map((p) => <li key={p.profileId}><PersonLine person={p} onEdit={open} showSection /></li>)}</ul>
                : <p className="muted small">{searching ? 'No profiles match.' : 'Everyone active is placed in the chart.'}</p>}
            </div>
            {chart!.inactive.length ? (
              <div className="org-extra" data-testid="org-inactive">
                <h2>Inactive profiles</h2>
                <p className="muted small">Inactive profiles hold no position and cannot be assigned.</p>
                <ul>{chart!.inactive.map((p) => <li key={p.profileId}><PersonLine person={p} onEdit={open} showSection /></li>)}</ul>
              </div>
            ) : null}
          </>
        )}
      {edit ? <Dialog title={`Assign hierarchy: ${edit.displayName}`} onClose={close}
        foot={<><button type="button" className="btn" onClick={close} disabled={save.isPending}>Cancel</button>
          <button type="submit" form="hierarchy-assignment" className="btn btn-primary" disabled={save.isPending || !edit.section || !reason.trim()}>Save assignment</button></>}>
        <form id="hierarchy-assignment" onSubmit={(event) => { event.preventDefault(); if (edit.section && reason.trim()) save.mutate(edit); }}>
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
    </section>
  );
}
