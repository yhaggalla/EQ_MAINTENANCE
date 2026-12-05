import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { newIdempotencyKey } from '../api/dataSource';
import { ErrorState, LoadingState } from '../app/states';
import { AdminUnavailable, Field, Pill, ProblemText, ReasonAction, colombo, useAdmin, useCommand } from '../admin/common';
import { FAC_KEY } from './common';
import { AddFacJob } from './FacJobsPage';

const ADMIN_FAC = [...FAC_KEY, 'admin'] as const;

/** Admin > FAC setup > Manage FAC jobs (SOW V2 5.7; the former Master job list): add, edit, deactivate, reactivate; jobs are never deleted. */
export function FacMasterListPage() {
  const [adding, setAdding] = useState(false);
  return (
    <section className="admin-page" aria-labelledby="fac-master-title">
      <h1 id="fac-master-title">Manage FAC jobs</h1>
      <p className="muted">Recurring, one-time and continuous jobs. Edit, deactivate or reactivate a job from its record; the FAC Jobs list shows every state.</p>
      <div className="admin-actions">
        <button type="button" className="btn btn-primary" onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add job'}</button>
        <Link className="btn" to="/fac/jobs?view=all&state=all&layout=list">Open the full list</Link>
        <Link className="btn" to="/fac/jobs?view=all&state=deactivated&layout=list">Deactivated jobs</Link>
      </div>
      {adding ? <AddFacJob onClose={() => setAdding(false)} /> : null}
    </section>
  );
}

interface PreviewRow {
  sourceRow: number; splitIndex: number | null; action: string; jobId: string | null; number: string | null;
  savedForm: { discipline: string; type: string; name: string; frequency: string | null; sheetFrequency: string | null; quantity: number; sheetQuantity: number | null; kind: string; picName: string | null; mode: string | null; lastDoneOn: string | null; remarks: string | null };
  openingState: { status: string; dueOn: string | null; completedQuantity: number; targetQuantity: number; onHold: boolean; holdReason: string | null; periodCycles: boolean };
  sheet: { status: string | null; completedQuantity: number | null; nextDate: string | null };
  issues: string[];
}
interface Preview {
  previewHash: string; sourceSha256: string; sheetSha256: string | null; sourceKind: string; locked: boolean; counts: Record<string, number | Record<string, number>>;
  knownSourceIssues: Array<{ rows: number[]; issue: string }>; rows: PreviewRow[]; missingFromSource: Array<{ sourceRow: number; number: string; name: string }>;
}

/** Admin > FAC setup > Advanced import and history (S23, FAC01/FAC02; the former Import preview, with the Confirmed imports history): preview every row's saved form and issues; nothing is saved until Admin confirms. */
export function FacImportPage() {
  const admin = useAdmin();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [source, setSource] = useState<'bundled' | { uploadId: string }>('bundled');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<unknown>(null);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [resolutions, setResolutions] = useState<Record<string, 'keepAdmin' | 'takeSource'>>({});
  const batches = useQuery({ queryKey: [...ADMIN_FAC, 'batches'], queryFn: ({ signal }) => admin!.get<{ locked: boolean; items: Array<{ id: string; sourceKind: string; sourceSha256: string; sheetSha256: string; counts: Record<string, number>; confirmedBy: { displayName: string }; confirmedUtc: string }> }>('/admin/fac/import/batches', signal), enabled: !!admin });
  const run = useCommand<void, Preview>((a) => a.command<Preview>('POST', '/admin/fac/import/preview', { source }), [], (p) => { setPreview(p); setResolutions({}); });
  const confirm = useCommand((a, p: Preview) => a.command<{ counts: Record<string, number> }>('POST', '/admin/fac/import/confirm', {
    source, previewHash: p.previewHash,
    resolutions: Object.entries(resolutions).map(([k, resolution]) => { const [row, split] = k.split('/'); return { sourceRow: Number(row), splitIndex: split === '' ? null : Number(split), resolution }; }),
  }), [FAC_KEY], () => setPreview(null));
  const rows = useMemo(() => (preview?.rows ?? []).filter((r) => !onlyIssues || r.issues.length > 0 || r.action === 'conflict'), [preview, onlyIssues]);
  if (!admin) return <AdminUnavailable />;
  return (
    <section className="admin-page" aria-labelledby="fac-import-title">
      <h1 id="fac-import-title">Advanced import and history</h1>
      <p className="muted">Source: the bundled normalised facility job list (<code>fac-job-list.json</code> from <code>Facility- Dashboard.xlsx</code>). The preview writes nothing. The import can be repeated over the imported set until the first progress is recorded.</p>
      {batches.data ? (
        <div className="admin-card">
          <h2>Confirmed imports</h2>
          {batches.data.locked ? <p className="admin-note">Progress has been recorded on imported jobs: the import is locked. Use the master list for changes.</p> : null}
          {batches.data.items.length === 0 ? <p className="muted">No import confirmed yet.</p> : (
            <table className="admin-table compact"><thead><tr><th>Confirmed</th><th>By</th><th>Source</th><th>Sheet checksum</th><th>Result</th></tr></thead>
              <tbody>{batches.data.items.map((b) => <tr key={b.id}><td>{colombo(b.confirmedUtc)}</td><td>{b.confirmedBy.displayName}</td><td>{b.sourceKind}</td><td className="mono-wrap">{b.sheetSha256.slice(0, 16)}…</td><td className="small">{Object.entries(b.counts).map(([k, v]) => `${k} ${v}`).join(', ')}</td></tr>)}</tbody>
            </table>
          )}
        </div>
      ) : null}
      <div className="admin-actions">
        <button type="button" className="btn" onClick={() => { setSource('bundled'); setPreview(null); }}>Use bundled reference</button>
        <Field label="Upload revised FAC JSON" hint="Same schema as the reference, at most 2 MB">
          <input type="file" accept=".json,application/json" disabled={uploading || confirm.isPending} onChange={async (e) => {
            const file = e.target.files?.[0]; e.target.value = '';
            if (!file || !admin.upload) return;
            setUploadError(null); setPreview(null); setUploading(true);
            try {
              const form = new FormData(); form.append('file', file, file.name);
              const result = await admin.upload<{ uploadId: string }>('/admin/fac/import/uploads', form, newIdempotencyKey());
              setSource({ uploadId: result.uploadId });
            } catch (error) { setUploadError(error); } finally { setUploading(false); }
          }} />
        </Field>
        <span className="small">{uploading ? 'Uploading…' : source === 'bundled' ? 'Bundled reference selected' : 'Uploaded revision selected'}</span>
        <button type="button" className="btn btn-primary" disabled={run.isPending || uploading} onClick={() => run.mutate()}>{run.isPending ? 'Building preview…' : 'Preview import'}</button>
      </div>
      <ProblemText error={uploadError} />
      <ProblemText error={run.error} />
      {preview ? (
        <div className="admin-card" data-testid="fac-import-preview">
          <h2>Preview</h2>
          <p>
            {String(preview.counts.jobs)} jobs from {String(preview.counts.sheetRows)} sheet rows: {String(preview.counts.create)} to create, {String(preview.counts.update)} to update,
            {' '}{String(preview.counts.unchanged)} unchanged, {String(preview.counts.conflict)} conflicts, {String(preview.counts.missingFromSource)} missing from the source; {String(preview.counts.rowsWithIssues)} rows with issues.
          </p>
          <p className="small muted">Sheet checksum <code>{preview.sheetSha256}</code> · file checksum <code>{preview.sourceSha256}</code></p>
          <h3>Known source issues</h3>
          <ul className="small">{preview.knownSourceIssues.map((k, i) => <li key={i}>Rows {k.rows.join(', ')}: {k.issue}</li>)}</ul>
          <label className="admin-check"><input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} /> Show only rows with issues or conflicts</label>
          <div className="fac-table-wrap">
            <table className="admin-table compact">
              <thead><tr><th>Row</th><th>Action</th><th>Discipline / type</th><th>Job</th><th>Frequency</th><th>Qty</th><th>Kind</th><th>PIC / mode</th><th>Last done</th><th>Opening state</th><th>Issues</th></tr></thead>
              <tbody>{rows.map((r) => {
                const key = `${r.sourceRow}/${r.splitIndex ?? ''}`;
                return (
                  <tr key={key} className={r.action === 'conflict' ? 'row-conflict' : undefined}>
                    <td>{r.sourceRow}{r.splitIndex !== null ? `.${r.splitIndex + 1}` : ''}</td>
                    <td>{r.action}{r.number ? <div className="small muted">{r.number}</div> : null}
                      {r.action === 'conflict' ? (
                        <select aria-label={`Resolution for row ${r.sourceRow}`} value={resolutions[key] ?? ''} onChange={(e) => setResolutions({ ...resolutions, [key]: e.target.value as 'keepAdmin' | 'takeSource' })}>
                          <option value="">Skip</option><option value="keepAdmin">Keep Admin values</option><option value="takeSource">Take source values</option>
                        </select>) : null}
                    </td>
                    <td>{r.savedForm.discipline} · {r.savedForm.type}</td>
                    <td>{r.savedForm.name}{r.savedForm.remarks ? <div className="small muted">{r.savedForm.remarks}</div> : null}</td>
                    <td>{r.savedForm.frequency ?? <Pill tone="warn">Not set</Pill>}{r.savedForm.sheetFrequency && r.savedForm.sheetFrequency !== r.savedForm.frequency ? <div className="small muted">sheet: {r.savedForm.sheetFrequency}</div> : null}</td>
                    <td>{r.savedForm.quantity}{r.savedForm.sheetQuantity === null ? <div className="small muted">blank in sheet</div> : null}</td>
                    <td>{r.savedForm.kind}</td>
                    <td className="small">{r.savedForm.picName ?? '-'} · {r.savedForm.mode ?? '-'}</td>
                    <td>{r.savedForm.lastDoneOn ?? '-'}</td>
                    <td className="small">{r.openingState.status}{r.openingState.completedQuantity > 0 ? ` ${r.openingState.completedQuantity}/${r.openingState.targetQuantity}` : ''}{r.openingState.dueOn ? `, due ${r.openingState.dueOn}` : r.openingState.periodCycles ? ', daily/weekly periods' : ', no due date'}{r.openingState.onHold ? `, on hold: ${r.openingState.holdReason}` : ''}</td>
                    <td className="small">{r.issues.length === 0 ? '-' : <ul>{r.issues.map((i) => <li key={i}>{i}</li>)}</ul>}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
          {preview.locked ? <p className="admin-note">The import is locked by recorded progress; confirm is refused.</p> : (
            <div className="admin-actions">
              <button type="button" className="btn btn-primary" disabled={confirm.isPending} onClick={() => confirm.mutate(preview)}>Confirm import</button>
              <button type="button" className="btn" onClick={() => setPreview(null)}>Discard preview</button>
            </div>
          )}
          <ProblemText error={confirm.error} />
        </div>
      ) : null}
      {confirm.data ? <p className="admin-note" role="status">Import confirmed: {Object.entries(confirm.data.counts).map(([k, v]) => `${k} ${v}`).join(', ')}.</p> : null}
    </section>
  );
}

interface AdminLists {
  disciplines: Array<{ id: string; code: string; name: string; sortOrder: number; isActive: boolean; version: string }>;
  types: Array<{ id: string; code: string; name: string; icon: string; sortOrder: number; isActive: boolean; version: string }>;
  frequencies: Array<{ id: string; code: string; label: string; kind: string; intervalMonths: number | null; intervalDays: number | null; cycleBasis: string; sortOrder: number; isActive: boolean; version: string }>;
}

/** FAC lists (S24): disciplines, types and the frequency list with intervals (changes apply to cycles opened afterwards). */
function FacLists() {
  const admin = useAdmin();
  const lists = useQuery({ queryKey: [...ADMIN_FAC, 'lists'], queryFn: ({ signal }) => admin!.get<AdminLists>('/admin/fac/frequencies', signal), enabled: !!admin });
  if (!admin) return <AdminUnavailable />;
  if (lists.isPending) return <LoadingState label="Loading FAC lists" />;
  if (lists.isError) return <ErrorState error={lists.error} onRetry={() => void lists.refetch()} />;
  const l = lists.data;
  return (
    <>
      <ListCard title="Disciplines" list="disciplines" rows={l.disciplines.map((d) => ({ ...d, label: d.name, detail: '' }))} />
      <ListCard title="Types" list="types" rows={l.types.map((t) => ({ ...t, label: t.name, detail: `icon ${t.icon}` }))} />
      <ListCard title="Frequencies" list="frequencies" frequency rows={l.frequencies.map((f) => ({ ...f, label: f.label, detail: f.kind === 'interval' ? `${f.intervalMonths ? `${f.intervalMonths} month(s)` : `${f.intervalDays} day(s)`}${f.cycleBasis === 'period' ? ', period cycles' : ''}` : f.kind === 'runningHours' ? 'next due entered at completion' : 'no due date' }))} />
    </>
  );
}

function ListCard({ title, list, rows, frequency = false }: { title: string; list: string; rows: Array<{ id: string; code: string; label: string; detail: string; isActive: boolean; version: string; sortOrder: number; intervalMonths?: number | null; intervalDays?: number | null }>; frequency?: boolean }) {
  const [form, setForm] = useState({ code: '', name: '', kind: 'interval', months: '', days: '', basis: 'rolling' });
  const add = useCommand((a, body: object) => a.command('POST', `/admin/fac/${list}`, body), [ADMIN_FAC, FAC_KEY], () => setForm({ code: '', name: '', kind: 'interval', months: '', days: '', basis: 'rolling' }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate(frequency
      ? { code: form.code, name: form.name, kind: form.kind, intervalMonths: form.months ? Number(form.months) : null, intervalDays: form.days ? Number(form.days) : null, cycleBasis: form.basis }
      : { code: form.code, name: form.name });
  };
  return (
    <div className="admin-card">
      <h2>{title}</h2>
      <table className="admin-table compact"><thead><tr><th>Code</th><th>Name</th><th>Detail</th><th>State</th><th>Actions</th></tr></thead>
        <tbody>{rows.map((r) => <ListRow key={r.id} list={list} row={r} frequency={frequency} />)}</tbody></table>
      <form className="admin-inline-form" onSubmit={submit} aria-label={`Add to ${title}`}>
        <Field label="Code" hint="lowercase, digits, '-'"><input value={form.code} maxLength={32} onChange={(e) => setForm({ ...form, code: e.target.value })} required /></Field>
        <Field label="Name"><input value={form.name} maxLength={100} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
        {frequency ? <>
          <Field label="Kind"><select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}><option value="interval">Interval</option><option value="runningHours">Running hours</option><option value="asRequired">As required</option></select></Field>
          {form.kind === 'interval' ? <>
            <Field label="Months"><input className="narrow" type="number" min={1} value={form.months} onChange={(e) => setForm({ ...form, months: e.target.value, days: '' })} /></Field>
            <Field label="Days"><input className="narrow" type="number" min={1} value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value, months: '' })} /></Field>
            <Field label="Cycles"><select value={form.basis} onChange={(e) => setForm({ ...form, basis: e.target.value })}><option value="rolling">From completion date</option><option value="period">Daily / weekly period</option></select></Field>
          </> : null}
        </> : null}
        <button type="submit" className="btn btn-primary" disabled={add.isPending}>Add</button>
      </form>
      <ProblemText error={add.error} />
    </div>
  );
}

function ListRow({ list, row, frequency }: { list: string; row: { id: string; code: string; label: string; detail: string; isActive: boolean; version: string; sortOrder: number; intervalMonths?: number | null; intervalDays?: number | null }; frequency: boolean }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(row.label);
  const [months, setMonths] = useState(String(row.intervalMonths ?? ''));
  const [days, setDays] = useState(String(row.intervalDays ?? ''));
  const save = useCommand((a, body: object) => a.command('PUT', `/admin/fac/${list}/${row.id}`, body), [ADMIN_FAC, FAC_KEY], () => setEditing(false));
  const toggle = useCommand((a, reason: string) => a.command('POST', `/admin/fac/${list}/${row.id}/${row.isActive ? 'deactivate' : 'activate'}`, { version: row.version, reason }), [ADMIN_FAC, FAC_KEY]);
  return (
    <tr>
      <td><code>{row.code}</code></td>
      <td>{editing ? <input aria-label={`Name of ${row.code}`} value={name} maxLength={100} onChange={(e) => setName(e.target.value)} /> : row.label}</td>
      <td className="small">{editing && frequency && (row.intervalMonths || row.intervalDays) ? <>
        <input aria-label="Months" className="narrow" type="number" min={1} value={months} onChange={(e) => { setMonths(e.target.value); setDays(''); }} /> months or{' '}
        <input aria-label="Days" className="narrow" type="number" min={1} value={days} onChange={(e) => { setDays(e.target.value); setMonths(''); }} /> days
      </> : row.detail}</td>
      <td>{row.isActive ? <Pill tone="ok">active</Pill> : <Pill tone="muted">inactive</Pill>}</td>
      <td className="admin-row-actions">
        {editing ? <>
          <button type="button" className="btn btn-small btn-primary" onClick={() => save.mutate({ version: row.version, name, sortOrder: row.sortOrder, icon: null, intervalMonths: months ? Number(months) : null, intervalDays: days ? Number(days) : null })}>Save</button>
          <button type="button" className="btn btn-small" onClick={() => setEditing(false)}>Cancel</button>
        </> : <button type="button" className="btn btn-small" onClick={() => setEditing(true)}>Edit</button>}
        <ReasonAction label={row.isActive ? 'Deactivate' : 'Activate'} onSubmit={(r) => toggle.mutate(r)} />
        <ProblemText error={save.error ?? toggle.error} />
      </td>
    </tr>
  );
}

/**
 * Admin > FAC settings > Lists and settings (U1 prototype views-admin2.js facSettings; Repair-U2c F6): the dashboard and due-date settings
 * (s17.12: due-soon window, dashboard refresh and scroll speed; reduced-motion page flip fixed at 8 s) followed by the FAC lists. The
 * earlier /admin/fac/lists link opens this page.
 */
export function FacSettingsPage() {
  const admin = useAdmin();
  const settings = useQuery({ queryKey: [...ADMIN_FAC, 'settings'], queryFn: ({ signal }) => admin!.get<{ version: string | null; dueSoonDays: number; dashboardRefreshSeconds: number; dashboardScrollPixelsPerSecond: number }>('/admin/fac/settings', signal), enabled: !!admin });
  const [form, setForm] = useState<{ dueSoonDays: string; refresh: string; scroll: string } | null>(null);
  const save = useCommand((a, body: object) => a.command('PUT', '/admin/fac/settings', body), [ADMIN_FAC, FAC_KEY], () => setForm(null));
  if (!admin) return <AdminUnavailable />;
  if (settings.isPending) return <LoadingState label="Loading FAC settings" />;
  if (settings.isError) return <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />;
  const s = settings.data;
  const f = form ?? { dueSoonDays: String(s.dueSoonDays), refresh: String(s.dashboardRefreshSeconds), scroll: String(s.dashboardScrollPixelsPerSecond) };
  return (
    <section className="admin-page" aria-labelledby="fac-settings-title">
      <h1 id="fac-settings-title">FAC lists and settings</h1>
      <form className="admin-card" aria-labelledby="fac-settings-h" onSubmit={(e) => { e.preventDefault(); save.mutate({ version: s.version, dueSoonDays: Number(f.dueSoonDays), dashboardRefreshSeconds: Number(f.refresh), dashboardScrollPixelsPerSecond: Number(f.scroll) }); }}>
        <h2 id="fac-settings-h">Dashboard and due dates</h2>
        <div className="admin-grid">
          <Field label="Due soon window (days)" hint="1 to 60"><input type="number" min={1} max={60} value={f.dueSoonDays} onChange={(e) => setForm({ ...f, dueSoonDays: e.target.value })} /></Field>
          <Field label="Dashboard refresh (seconds)" hint="30 to 600"><input type="number" min={30} max={600} value={f.refresh} onChange={(e) => setForm({ ...f, refresh: e.target.value })} /></Field>
          <Field label="Dashboard scroll speed (px/s)" hint="5 to 80; reduced motion flips a page every 8 s"><input type="number" min={5} max={80} value={f.scroll} onChange={(e) => setForm({ ...f, scroll: e.target.value })} /></Field>
        </div>
        <div className="admin-actions"><button type="submit" className="btn btn-primary" disabled={save.isPending}>Save settings</button></div>
        <ProblemText error={save.error} />
      </form>
      <FacLists />
    </section>
  );
}
