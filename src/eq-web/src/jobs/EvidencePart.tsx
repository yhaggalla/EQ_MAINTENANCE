import { SearchableSelect } from '../ui/SearchableSelect';
import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../api/errors';
import { newIdempotencyKey } from '../api/dataSource';
import { documentContentUrl } from '../app/paths';
import { Field, Pill, ProblemText, ReasonAction, colombo } from '../admin/common';
import { bytes } from '../files/FileViews';
import { useWorkCommand, useWorkRights, useWorkSession } from './common';
import type { JobDetail } from './types';

const ACCEPT = '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf';
const ALLOWED = ['.jpg', '.jpeg', '.png', '.pdf'];

/**
 * Work evidence of one special job (S09, S11, FILE02, FILE03). EQ Team and Admin attach JPEG, PNG or PDF files; Management sees and
 * downloads them read-only. Files open through the protected content endpoint only. The server rechecks every rule (type by
 * signature, size, job state, uploader/Admin removal), so the checks here are only early hints.
 */
export function EvidencePart({ job }: { job: JobDetail }) {
  const rights = useWorkRights();
  const session = useWorkSession();
  const max = session.settings.maxEvidenceBytes ?? 20 * 1024 * 1024;
  const open = !job.isCancelled && job.workStatus !== 'completed';
  const canAttach = rights.write && !job.isCancelled;
  const remove = useWorkCommand((w, x: { id: string; reason: string }) => w.command('POST', `/jobs/${job.id}/attachments/${x.id}/remove`, { reason: x.reason }));
  const items = job.attachments ?? [];

  return (
    <section aria-labelledby="evidence-title">
      <h2 id="evidence-title">Work evidence</h2>
      {items.length === 0 ? <p className="muted">No evidence attached.</p> : (
        <table className="admin-table compact" data-testid="job-evidence">
          <thead><tr><th>File</th><th>Caption</th><th>Line</th><th>Uploaded</th><th>State</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{items.map((a) => {
            const mayRemove = a.state === 'active' && rights.write && (rights.admin || (open && a.uploadedBy.profileId === rights.profileId));
            const line = a.replacementLineId ? job.lines.find((l) => l.id === a.replacementLineId) : null;
            return (
              <tr key={a.id}>
                <td>{a.fileName}<div className="muted small">{a.contentType} · {bytes(a.byteLength)}</div></td>
                <td>{a.caption ?? '-'}</td>
                <td className="small">{line ? `${line.position.equipment.code} · ${line.position.displayName}` : '-'}</td>
                <td className="small">{a.uploadedBy.displayName}<br />{colombo(a.uploadedUtc)}</td>
                <td>{a.state === 'removed' ? <><Pill tone="muted">Removed</Pill><div className="small muted">{a.removal?.by.displayName}, {colombo(a.removal?.utc)}: {a.removal?.reason}</div></> : 'Active'}</td>
                <td className="nowrap">
                  {a.state === 'active' || rights.admin ? <><Link className="btn btn-small" to={`/eq/files/${a.documentId}`}>View</Link>{' '}<a className="btn btn-small" href={documentContentUrl(a.documentId, 'attachment')}>Download</a></> : null}
                  {mayRemove ? <> <ReasonAction label="Remove" danger busy={remove.isPending} onSubmit={(reason) => remove.mutate({ id: a.id, reason })} /></> : null}
                </td>
              </tr>
            );
          })}</tbody>
        </table>
      )}
      <ProblemText error={remove.error} />
      {canAttach ? <UploadForm job={job} max={max} /> : rights.write ? null : <p className="muted small">Read-only: evidence can be viewed and downloaded.</p>}
    </section>
  );
}

function UploadForm({ job, max }: { job: JobDetail; max: number }) {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [lineId, setLineId] = useState('');
  const [hint, setHint] = useState<string | null>(null);
  // One key per prepared upload: a resubmission after a lost response replays instead of attaching twice.
  const [key, setKey] = useState(newIdempotencyKey);
  const reset = () => { setFile(null); setCaption(''); setLineId(''); setKey(newIdempotencyKey()); if (input.current) input.current.value = ''; };
  const upload = useWorkCommand((w, form: FormData) => {
    if (!w.upload) throw new ApiError(0, 'upload_unavailable', 'Uploads need the EQ host.');
    return w.upload('/jobs/' + job.id + '/attachments', form, key);
  }, reset);
  const lines = job.lines.filter((l) => l.state === 'committed');

  const choose = (f: File | null) => {
    setKey(newIdempotencyKey());
    setFile(f);
    if (!f) { setHint(null); return; }
    const ext = f.name.slice(f.name.lastIndexOf('.')).toLowerCase();
    if (!ALLOWED.includes(ext)) setHint('Only JPG, PNG or PDF files can be attached.');
    else if (f.size > max) setHint(`The file is larger than ${Math.floor(max / (1024 * 1024))} MiB.`);
    else setHint(null);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!file || hint) return;
    const form = new FormData();
    form.append('file', file, file.name);
    if (caption.trim()) form.append('caption', caption.trim());
    if (lineId) form.append('replacementLineId', lineId);
    upload.mutate(form);
  };

  return (
    <form className="admin-form" onSubmit={submit} aria-label="Attach work evidence">
      <Field label="File (JPG, PNG or PDF)" hint={`Up to ${Math.floor(max / (1024 * 1024))} MiB. Photos from a phone camera can be chosen directly.`}>
        <input ref={input} type="file" accept={ACCEPT} onChange={(e) => choose(e.target.files?.[0] ?? null)} />
      </Field>
      <Field label="Caption (optional)"><input value={caption} maxLength={500} onChange={(e) => { setCaption(e.target.value); setKey(newIdempotencyKey()); }} /></Field>
      {lines.length > 0 ? (
        <Field label="Replacement line (optional)">
          <SearchableSelect value={lineId} onChange={(e) => { setLineId(e.target.value); setKey(newIdempotencyKey()); }}>
            <option value="">Whole job</option>
            {lines.map((l) => <option key={l.id} value={l.id}>{l.position.equipment.code} · {l.position.displayName}</option>)}
          </SearchableSelect>
        </Field>
      ) : null}
      {hint ? <p className="admin-problem" role="alert">{hint}</p> : null}
      <button type="submit" className="btn btn-primary" disabled={!file || !!hint || upload.isPending}>{upload.isPending ? 'Uploading...' : 'Attach'}</button>
      <ProblemText error={upload.error} />
    </form>
  );
}

