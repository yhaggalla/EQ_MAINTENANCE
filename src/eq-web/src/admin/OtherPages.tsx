import { SearchableSelect } from '../ui/SearchableSelect';
import { useState, type FormEvent } from 'react';
import { Link, Navigate, NavLink, Outlet, useOutletContext, useSearchParams } from 'react-router';
import { HierarchyPanel } from '../approvals/HierarchyPanel';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, LoadingState } from '../app/states';
import { AdminUnavailable, Field, Pill, ProblemText, ReasonAction, colombo, useAdmin, useCommand } from './common';
import { Icon } from '../ui/u1';
import type { AccessChange, AccessMatrix, AuditItem, Catalogue, EqSettings, MainDefinition, SparePartType, SubDefinition } from './types';

/**
 * Admin section frame (DATA_CONTRACT s14.1) with the U1 navigation (prototype views-admin2.js NAV; Repair-U2c F6): EQ settings, FAC settings
 * (Master job list, Import preview, Lists and settings) and Access (Access matrix). The Admin audit log stays available from the Access page.
 */
const ADMIN_NAV: Array<[string, Array<[string, string, string]>]> = [
  ['EQ settings', [['/admin/eq/equipment', 'Equipment', 'list'], ['/admin/eq/component-hierarchy', 'Component hierarchy', 'tree'], ['/admin/eq/models', 'Models and applicability', 'cube'], ['/admin/eq/catalogue', 'Mechanism catalogue', 'tree'], ['/admin/eq/positions', 'Main-part positions', 'wrench'], ['/admin/eq/parameters', 'Specifications', 'file'], ['/admin/eq/scene-bindings', 'Model bindings', 'gear'], ['/admin/eq/spare-parts', 'Spare parts', 'cube']]],
  ['FAC settings', [['/admin/fac/master-list', 'Master job list', 'list'], ['/admin/fac/import', 'Import preview', 'download'], ['/admin/fac/settings', 'Lists and settings', 'sliders']]],
  ['Access', [['/admin/access', 'Access matrix', 'lock']]],
];

/**
 * Admin frame in the U1-approved layout (U2-C01): page head, side section navigation grouped EQ settings / FAC settings / Access, then
 * the section. Main-part positions and model bindings retain their equipment scope.
 */
export function AdminLayout() {
  const session = useOutletContext();
  return (
    <div className="page admin-shell">
      <div className="page-head"><div><p className="eyebrow">EQ &amp; FAC Asset Management Admin</p><p className="admin-title">Administration</p><p>Manage EQ, FAC and feature access here. User accounts and roles are managed in ENG Portal.</p></div></div>
      <div className="admin-layout">
        <nav className="panel subnav admin-subnav" aria-label="Admin sections">
          {ADMIN_NAV.flatMap(([label, list]) => [
            <h2 key={label} className="subnav-h">{label}</h2>,
            ...list.map(([to, text, icon]) => <NavLink key={to} to={to}><Icon name={icon} />{text}</NavLink>),
          ])}
        </nav>
        <div className="stack" style={{ minWidth: 0 }}><Outlet context={session} /></div>
      </div>
    </div>
  );
}

/** Admin > Specifications: the source parameters of the model family (one family today; a choice when several have parameters). */
export function SpecificationsRedirect() {
  const admin = useAdmin();
  const models = useQuery({ queryKey: ['admin', 'models', 'for-specifications'], queryFn: ({ signal }) => admin!.get<Array<{ id: string; code: string; name: string }> | { items: Array<{ id: string; code: string; name: string }> }>('/equipment-models', signal), enabled: !!admin });
  if (!admin) return <AdminUnavailable />;
  if (models.isPending) return <LoadingState label="Loading model families" />;
  if (models.isError) return <ErrorState error={models.error} onRetry={() => void models.refetch()} />;
  const list = Array.isArray(models.data) ? models.data : models.data.items;
  const first = list.find((m) => /J526A/i.test(m.code)) ?? list[0];
  return first ? <Navigate to={`/admin/eq/models/${first.id}/parameters`} replace /> : <p className="placeholder">No model family is registered yet.</p>;
}

const CATALOG_KEY = ['admin', 'catalogue'] as const;

/** Admin > Mechanism catalogue (S10; DATA_CONTRACT s3.1 C2-C5). */
export function CataloguePage() {
  const admin = useAdmin();
  const cat = useQuery({ queryKey: CATALOG_KEY, queryFn: ({ signal }) => admin!.get<Catalogue>('/catalog/mechanisms?includeInactive=true', signal), enabled: !!admin });
  const report = useQuery({ queryKey: [...CATALOG_KEY, 'report'], queryFn: ({ signal }) => admin!.get<{ available: boolean; outcome?: string; completedUtc?: string; report?: { created: number; updated: number; unchanged: number; conflicts: number } }>('/admin/catalog/import-report', signal), enabled: !!admin });
  if (!admin) return <AdminUnavailable />;
  if (cat.isPending) return <LoadingState label="Loading catalogue" />;
  if (cat.isError) return <ErrorState error={cat.error} onRetry={() => void cat.refetch()} />;
  const c = cat.data;
  return (
    <section className="admin-page" aria-labelledby="cat-title">
      <h1 id="cat-title">Mechanism catalogue</h1>
      <p className="muted" data-testid="catalogue-counts">
        Reference catalogue: {c.counts.referenceMain} main and {c.counts.referenceSub} sub definitions ({c.counts.referenceActiveSub} active, {c.counts.reserved} reserved).
        Main code {c.unassignedMainCodes.join(', ')} is unassigned and cannot be created. {c.counts.adminMain + c.counts.adminSub} Admin-added definitions.
      </p>
      {report.data?.available ? (
        <p className="muted">Last import: {report.data.outcome} on {colombo(report.data.completedUtc)}{report.data.report ? ` (${report.data.report.created} created, ${report.data.report.updated} updated, ${report.data.report.unchanged} unchanged, ${report.data.report.conflicts} conflicts)` : ''}.</p>
      ) : null}
      <AddDefinition mains={c.mains} />
      {c.mains.map((m) => (
        <details key={m.id} className="admin-tree" open>
          <summary><code>{m.code}</code> {m.name} {!m.active ? <Pill tone="muted">inactive</Pill> : null} {m.origin === 'admin' ? <Pill>Admin-added</Pill> : null}</summary>
          <MainRow m={m} />
          <table className="admin-table compact">
            <thead><tr><th>Code</th><th>Name</th><th>Description</th><th>Source</th><th>State</th><th>Actions</th></tr></thead>
            <tbody>{c.subs.filter((s) => s.mainDefinitionId === m.id).map((s) => <SubRow key={s.id} s={s} />)}</tbody>
          </table>
        </details>
      ))}
    </section>
  );
}

function MainRow({ m }: { m: MainDefinition }) {
  const toggle = useCommand((a, reason: string) => a.command('POST', `/admin/catalog/main-mechanisms/${m.id}/${m.active ? 'deactivate' : 'activate'}`, { version: m.version, reason }), [CATALOG_KEY]);
  return <div className="admin-actions"><ReasonAction label={m.active ? `Deactivate main ${m.code}` : `Activate main ${m.code}`} onSubmit={(r) => toggle.mutate(r)} /><ProblemText error={toggle.error} /></div>;
}

function SubRow({ s }: { s: SubDefinition }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: s.name ?? '', description: s.description ?? '', reason: '' });
  const save = useCommand((a, body: object) => a.command(s.reserved ? 'POST' : 'PUT', s.reserved ? `/admin/catalog/sub-mechanisms/${s.id}/define-reserved` : `/admin/catalog/sub-mechanisms/${s.id}`, body), [CATALOG_KEY], () => setEditing(false));
  const toggle = useCommand((a, reason: string) => a.command('POST', `/admin/catalog/sub-mechanisms/${s.id}/${s.active ? 'deactivate' : 'activate'}`, { version: s.version, reason }), [CATALOG_KEY]);
  return (
    <tr>
      <td><code>{s.code}</code></td>
      <td>
        {editing ? <input aria-label={`Name of ${s.code}`} value={form.name} maxLength={200} disabled={s.nameLocked} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          : <>{s.name ?? <em>reserved, unnamed</em>}{s.nameLocked ? <div className="muted small">name confirmed by the user</div> : null}</>}
      </td>
      <td className="small">
        {editing ? <textarea aria-label={`Description of ${s.code}`} value={form.description} maxLength={2000} onChange={(e) => setForm({ ...form, description: e.target.value })} /> : s.description}
      </td>
      <td className="small">{s.origin === 'admin' ? 'Admin-added' : <>source label <q>{s.sourceName ?? ''}</q>{s.sourceLine ? `, line ${s.sourceLine}` : ''}</>}{s.nameDecision === 'admin_renamed' ? <div><Pill tone="warn">renamed by Admin</Pill></div> : null}</td>
      <td>{s.reserved ? <Pill tone="muted">reserved, inactive</Pill> : s.active ? <Pill tone="ok">active</Pill> : <Pill tone="muted">inactive</Pill>}</td>
      <td className="admin-row-actions">
        {editing ? (
          <span className="reason-inline">
            <input aria-label={`Reason for ${s.code}`} placeholder={s.reserved ? 'Reason (required)' : 'Reason (optional)'} value={form.reason} maxLength={500} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
            <button type="button" className="btn btn-small btn-primary" disabled={save.isPending} onClick={() => save.mutate({ version: s.version, name: form.name, description: form.description || null, reason: form.reason || null })}>{s.reserved ? 'Define' : 'Save'}</button>
            <button type="button" className="btn btn-small" onClick={() => setEditing(false)}>Cancel</button>
          </span>
        ) : <button type="button" className="btn btn-small" onClick={() => setEditing(true)}>{s.reserved ? 'Define reserved' : 'Edit'}</button>}
        {!s.reserved ? <ReasonAction label={s.active ? 'Deactivate' : 'Activate'} onSubmit={(r) => toggle.mutate(r)} /> : null}
        {save.error || toggle.error ? <ProblemText error={save.error ?? toggle.error} /> : null}
      </td>
    </tr>
  );
}

function AddDefinition({ mains }: { mains: MainDefinition[] }) {
  const [form, setForm] = useState({ level: 'sub', code: '', mainDefinitionId: '', name: '', description: '' });
  const add = useCommand((a, body: object) => a.command('POST', form.level === 'main' ? '/admin/catalog/main-mechanisms' : '/admin/catalog/sub-mechanisms', body), [CATALOG_KEY], () => setForm({ ...form, code: '', name: '', description: '' }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate(form.level === 'main' ? { code: form.code, name: form.name, description: form.description || null } : { code: form.code, mainDefinitionId: form.mainDefinitionId || null, name: form.name, description: form.description || null });
  };
  return (
    <form className="admin-card admin-inline-form" onSubmit={submit} aria-label="Add definition">
      <Field label="Add"><select value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value })}><option value="sub">Sub definition</option><option value="main">Main definition</option></select></Field>
      {form.level === 'sub' ? (
        <Field label="Parent main"><SearchableSelect value={form.mainDefinitionId} onChange={(e) => setForm({ ...form, mainDefinitionId: e.target.value })}><option value="">Choose</option>{mains.filter((m) => m.active).map((m) => <option key={m.id} value={m.id}>{m.code} {m.name}</option>)}</SearchableSelect></Field>
      ) : null}
      <Field label="New code" hint={form.level === 'main' ? 'Two digits, not 00 or 10' : 'Parent code plus one digit'}><input value={form.code} maxLength={3} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
      <Field label="Name"><input value={form.name} maxLength={200} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
      <Field label="Description"><input value={form.description} maxLength={2000} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
      <button type="submit" className="btn" disabled={add.isPending || !form.code || !form.name}>Add</button>
      <ProblemText error={add.error} />
    </form>
  );
}

const SPARE_KEY = ['admin', 'spareTypes'] as const;

/** Admin > Spare parts and EQ settings (S22 designation inputs; DATA_CONTRACT s16.1, s16.2). */
export function SparePartsPage() {
  const admin = useAdmin();
  const types = useQuery({ queryKey: SPARE_KEY, queryFn: ({ signal }) => admin!.get<SparePartType[]>('/admin/spare-part-types', signal), enabled: !!admin });
  const settings = useQuery({ queryKey: ['admin', 'settings'], queryFn: ({ signal }) => admin!.get<EqSettings>('/admin/settings/eq', signal), enabled: !!admin });
  const [form, setForm] = useState({ code: '', name: '', life: '' });
  const add = useCommand((a, body: object) => a.command('POST', '/admin/spare-part-types', body), [SPARE_KEY], () => setForm({ code: '', name: '', life: '' }));
  if (!admin) return <AdminUnavailable />;
  return (
    <section className="admin-page" aria-labelledby="sp-title">
      <h1 id="sp-title">Spare parts and EQ settings</h1>
      <p className="muted">Spare-part types and expected lives are Admin decisions, not drawing facts; no list is seeded. Designate positions on each equipment page. Predictions use the replaced date or the equipment commissioning date plus the expected life and are never invented.</p>
      <div className="admin-card">
        <h2>Spare-part types</h2>
        {types.isPending ? <LoadingState /> : types.isError ? <ErrorState error={types.error} /> : (
          <table className="admin-table compact">
            <thead><tr><th>Code</th><th>Name</th><th>Default expected life</th><th>State</th><th>Actions</th></tr></thead>
            <tbody>{types.data.length === 0 ? <tr><td colSpan={5}>No spare-part types yet.</td></tr> : types.data.map((t) => <SpareTypeRow key={t.id} t={t} />)}</tbody>
          </table>
        )}
        <form className="admin-inline-form" onSubmit={(e) => { e.preventDefault(); add.mutate({ code: form.code, name: form.name, defaultExpectedLifeMonths: form.life ? Number(form.life) : null }); }}>
          <Field label="Code" hint="lowercase, e.g. hoist-motor"><input value={form.code} maxLength={32} onChange={(e) => setForm({ ...form, code: e.target.value })} /></Field>
          <Field label="Name"><input value={form.name} maxLength={200} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Default life (months, optional)"><input value={form.life} inputMode="numeric" onChange={(e) => setForm({ ...form, life: e.target.value })} /></Field>
          <button type="submit" className="btn" disabled={add.isPending || !form.code || !form.name}>Add type</button>
          <ProblemText error={add.error} />
        </form>
      </div>
      {settings.data ? <SettingsForm s={settings.data} /> : settings.isError ? <ErrorState error={settings.error} /> : <LoadingState />}
    </section>
  );
}

function SpareTypeRow({ t }: { t: SparePartType }) {
  const [life, setLife] = useState(t.defaultExpectedLifeMonths?.toString() ?? '');
  const save = useCommand((a, body: object) => a.command('PUT', `/admin/spare-part-types/${t.id}`, body), [SPARE_KEY]);
  const toggle = useCommand((a, reason: string) => a.command('POST', `/admin/spare-part-types/${t.id}/${t.active ? 'deactivate' : 'activate'}`, { version: t.version, reason }), [SPARE_KEY]);
  return (
    <tr>
      <td><code>{t.code}</code></td><td>{t.name}</td>
      <td><span className="reason-inline"><input aria-label={`Default life of ${t.code}`} className="narrow" value={life} onChange={(e) => setLife(e.target.value)} /> months
        <button type="button" className="btn btn-small" onClick={() => save.mutate({ version: t.version, name: t.name, defaultExpectedLifeMonths: life ? Number(life) : null, sortOrder: t.sortOrder })}>Save</button></span></td>
      <td>{t.active ? <Pill tone="ok">active</Pill> : <Pill tone="muted">retired</Pill>}</td>
      <td><ReasonAction label={t.active ? 'Retire' : 'Activate'} onSubmit={(r) => toggle.mutate(r)} />{save.error || toggle.error ? <ProblemText error={save.error ?? toggle.error} /> : null}</td>
    </tr>
  );
}

function SettingsForm({ s }: { s: EqSettings }) {
  const [form, setForm] = useState({ due: s.sparePartDueSoonDays.toString(), refresh: s.fleetRefreshSeconds.toString() });
  const save = useCommand((a, body: object) => a.command('PUT', '/admin/settings/eq', body), [['admin', 'settings']]);
  return (
    <form className="admin-card" onSubmit={(e) => { e.preventDefault(); save.mutate({ version: s.version, sparePartDueSoonDays: Number(form.due), fleetRefreshSeconds: Number(form.refresh) }); }}>
      <h2>EQ settings</h2>
      <div className="admin-grid">
        <Field label="Spare part due-soon window (days, 1-365)"><input inputMode="numeric" value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} /></Field>
        <Field label="Fleet refresh (seconds, 15-3600)"><input inputMode="numeric" value={form.refresh} onChange={(e) => setForm({ ...form, refresh: e.target.value })} /></Field>
      </div>
      <ProblemText error={save.error} />
      <button type="submit" className="btn btn-primary" disabled={save.isPending}>Save settings</button>{!s.stored ? <span className="muted"> Defaults in use.</span> : null}
    </form>
  );
}

const ACCESS_KEY = ['admin', 'access'] as const;

/** Admin > Access: per-role tabs and optional rights inside the Portal role ceilings (S19; ACC02-ACC05). */
export function AccessPage() {
  const admin = useAdmin();
  const matrix = useQuery({ queryKey: ACCESS_KEY, queryFn: ({ signal }) => admin!.get<AccessMatrix>('/admin/access', signal), enabled: !!admin });
  const changes = useQuery({ queryKey: [...ACCESS_KEY, 'changes'], queryFn: ({ signal }) => admin!.get<{ items: AccessChange[] }>('/admin/access/changes?limit=20', signal), enabled: !!admin });
  const [edits, setEdits] = useState<Record<string, boolean>>({});
  const [reason, setReason] = useState('');
  const save = useCommand((a, body: object) => a.command('PUT', '/admin/access', body), [ACCESS_KEY, ['session']], () => { setEdits({}); setReason(''); });
  if (!admin) return <AdminUnavailable />;
  if (matrix.isPending) return <LoadingState label="Loading the Access matrix" />;
  if (matrix.isError) return <ErrorState error={matrix.error} onRetry={() => void matrix.refetch()} />;
  const m = matrix.data;
  const cell = (r: string, f: string) => m.cells.find((c) => c.roleCode === r && c.featureKey === f)!;
  const pending = Object.entries(edits).filter(([k, v]) => { const [r, f] = k.split('|'); return cell(r!, f!).isOn !== v; });
  return (
    <section className="admin-page admin-access-page" aria-labelledby="acc-title">
      <h1 id="acc-title">Access</h1>
      <HierarchyPanel />
      <p className="muted">The Portal role sets the ceiling. Only the switchable cells can change; Admin rights are fixed and no role can gain a right above its ceiling. Changes apply on the server within 15 seconds and in open browsers within 60 seconds. Matrix version {m.version}.</p>
      <form onSubmit={(e) => { e.preventDefault(); save.mutate({ version: m.version, changes: pending.map(([k, v]) => { const [roleCode, featureKey] = k.split('|'); return { roleCode, featureKey, isOn: v }; }), reason: reason || null }); }}>
        <table className="admin-table access-matrix" data-testid="access-matrix">
          <thead><tr><th>Feature</th>{m.roles.map((r) => <th key={r.code}>{r.label}</th>)}</tr></thead>
          <tbody>{m.features.map((f) => (
            <tr key={f.key}>
              <th scope="row">{f.label}<div className="muted small"><code>{f.key}</code></div></th>
              {m.roles.map((r) => {
                const c = cell(r.code, f.key);
                const k = `${r.code}|${f.key}`;
                if (c.state === 'fixedOn') return <td key={k}><span className="muted">Always</span></td>;
                if (c.state === 'notAllowed') return <td key={k}><span className="muted" title="Above the role ceiling">Not allowed</span></td>;
                const on = edits[k] ?? c.isOn;
                return (
                  <td key={k}>
                    <label className="admin-check"><input type="checkbox" checked={on} onChange={(e) => setEdits({ ...edits, [k]: e.target.checked })} aria-label={`${f.label} for ${r.label}`} /> {on ? 'On' : 'Off'}</label>
                    {!c.isDefault ? <div className="muted small">changed{c.updatedBy ? ` by ${c.updatedBy.displayName}` : ''}</div> : null}
                  </td>
                );
              })}
            </tr>
          ))}</tbody>
        </table>
        <div className="admin-toolbar">
          <Field label="Reason (optional)"><input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
          <button type="submit" className="btn btn-primary" disabled={pending.length === 0 || save.isPending}>Save {pending.length} change{pending.length === 1 ? '' : 's'}</button>
        </div>
        <ProblemText error={save.error} />
      </form>
      <div className="admin-card">
        <div className="row between"><h2>Change history</h2><Link to="/admin/eq/audit">Full Admin audit log</Link></div>
        {changes.data?.items.length ? (
          <table className="admin-table compact"><thead><tr><th>When</th><th>Who</th><th>Role</th><th>Feature</th><th>Change</th><th>Reason</th></tr></thead>
            <tbody>{changes.data.items.map((c) => (
              <tr key={c.id}><td>{colombo(c.occurredUtc)}</td><td>{c.actor.displayName}</td><td>{m.roles.find((r) => r.code === c.roleCode)?.label ?? c.roleCode}</td><td><code>{c.featureKey}</code></td><td>{c.oldIsOn ? 'On' : 'Off'} to {c.newIsOn ? 'On' : 'Off'}</td><td>{c.reason}</td></tr>
            ))}</tbody></table>
        ) : <p className="muted">No changes recorded; the compiled defaults apply.</p>}
      </div>
    </section>
  );
}

/** Admin > Audit: raw audit entries, newest first (API_CONTRACT s4.15). */
export function AuditPage() {
  const admin = useAdmin();
  const [params] = useSearchParams();
  const [action, setAction] = useState(() => params.get('action') ?? '');
  const audit = useQuery({ queryKey: ['admin', 'audit', action], queryFn: ({ signal }) => admin!.get<{ items: AuditItem[] }>(`/admin/audit?limit=100${action ? `&action=${encodeURIComponent(action)}` : ''}`, signal), enabled: !!admin });
  if (!admin) return <AdminUnavailable />;
  return (
    <section className="admin-page" aria-labelledby="audit-title">
      <h1 id="audit-title">Audit</h1>
      <div className="admin-toolbar"><Field label="Action starts with"><input value={action} maxLength={64} onChange={(e) => setAction(e.target.value.replace(/[^A-Za-z0-9._-]/g, ''))} /></Field></div>
      {audit.isPending ? <LoadingState /> : audit.isError ? <ErrorState error={audit.error} /> : (
        <table className="admin-table compact"><thead><tr><th>When</th><th>Action</th><th>Entity</th><th>Actor</th><th>Reason</th><th>After</th></tr></thead>
          <tbody>{audit.data.items.map((a) => (
            <tr key={a.id}><td>{colombo(a.occurredUtc)}</td><td><code>{a.action}</code></td><td className="small">{a.entityType}</td><td>{a.actor?.displayName ?? <span className="muted">import / fixture</span>}</td><td className="small">{a.reason}</td><td className="small mono-wrap">{a.after}</td></tr>
          ))}</tbody></table>
      )}
    </section>
  );
}
