import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { ApiError } from '../api/errors';
import { newIdempotencyKey } from '../api/dataSource';
import { Field, ProblemText } from '../admin/common';
import { useWork } from '../jobs/common';
import { photoSrc, useFacCommand, useFacRights } from './common';
import type { FacJob } from './types';

interface Staged { uploadId: string; name: string; width: number; height: number }

const MAX_PHOTOS = 5;
const MAX_BYTES = 10 * 1024 * 1024;

/**
 * Phone-first photo picker (S26): opens the camera directly on phones (capture=environment), JPG/PNG only, up to five per update.
 * Each photo is staged at once (validated and re-encoded on the server) so a weak network only retries one photo.
 */
export function PhotoPicker({ photos, onChange, max = MAX_PHOTOS, label = 'Add photo', onBusyChange }: { photos: Staged[]; onChange: (p: Staged[]) => void; max?: number; label?: string; onBusyChange?: (busy: boolean) => void }) {
  const work = useWork();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])];
    e.target.value = '';
    setError(null);
    if (!work?.upload) return;
    let next = [...photos];
    for (const file of files) {
      if (next.length >= max) { setError(new ApiError(422, 'too_many_photos', `At most ${max} photos per update.`)); break; }
      if (file.size > MAX_BYTES) { setError(new ApiError(413, 'file_too_large', `${file.name} is larger than 10 MB.`)); continue; }
      if (!/\.(jpe?g|png)$/i.test(file.name)) { setError(new ApiError(415, 'unsupported_media_type', `${file.name}: only JPG or PNG photos.`)); continue; }
      const form = new FormData();
      form.append('file', file, file.name);
      setBusy(true);
      onBusyChange?.(true);
      try {
        const r = await work.upload<{ uploadId: string; width: number; height: number }>('/fac/photo-uploads', form, newIdempotencyKey());
        next = [...next, { uploadId: r.uploadId, name: file.name, width: r.width, height: r.height }];
        onChange(next);
      } catch (err) {
        setError(err);
      } finally {
        setBusy(false);
        onBusyChange?.(false);
      }
    }
  };
  return (
    <div className="fac-photos">
      <label className={`btn${photos.length >= max || busy ? ' disabled' : ''}`}>
        <span aria-hidden="true">📷 </span>{busy ? 'Uploading…' : label}
        <input className="sr-only" type="file" accept="image/jpeg,image/png" capture="environment" multiple={max > 1} disabled={photos.length >= max || busy} onChange={(e) => void pick(e)} aria-label={label} />
      </label>
      <span className="muted small">{photos.length}/{max} · JPG or PNG, up to 10 MB each</span>
      {photos.length > 0 ? (
        <ul className="fac-staged">
          {photos.map((p) => (
            <li key={p.uploadId}>{p.name} <span className="muted small">({p.width}×{p.height})</span>{' '}
              <button type="button" className="btn btn-small" disabled={busy} onClick={() => onChange(photos.filter((x) => x.uploadId !== p.uploadId))}>Remove</button></li>
          ))}
        </ul>
      ) : null}
      <ProblemText error={error} />
    </div>
  );
}

/** Update progress (SOW V2 5.3): quantity done now or All done, date (default today), note, photos; completing asks to confirm. */
export function UpdateForm({ job, onDone, onCancel }: { job: FacJob; onDone: () => void; onCancel: () => void }) {
  const rights = useFacRights();
  const c = job.currentCycle;
  const completedQuantity = c.progressQuantity;
  const targetQuantity = c.progressTargetQuantity;
  const remaining = targetQuantity - completedQuantity;
  const [allDone, setAllDone] = useState(remaining <= 1);
  const [quantity, setQuantity] = useState(remaining > 0 ? '1' : '0');
  const [workDate, setWorkDate] = useState(rights.today);
  const [note, setNote] = useState('');
  const [nextDueOn, setNextDueOn] = useState('');
  const [photos, setPhotos] = useState<Staged[]>([]);
  const [uploading, setUploading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const attempt = useRef<{ payload: string; key: string } | null>(null);
  const qty = allDone ? remaining : Number(quantity);
  const completes = completedQuantity + (Number.isFinite(qty) ? qty : 0) >= targetQuantity;
  const save = useFacCommand((w, body: object) => {
    const payload = JSON.stringify(body);
    if (attempt.current?.payload !== payload) attempt.current = { payload, key: newIdempotencyKey() };
    return w.command('POST', `/fac/jobs/${job.id}/progress`, body, attempt.current.key);
  }, () => onDone());
  const send = (confirm: boolean) => {
    save.mutate({
      cycleId: c.id, cycleVersion: c.version, periodStart: c.periodStart, quantity: allDone ? null : Number(quantity), allDone, workDate, note: note.trim() || null,
      photoUploadIds: photos.map((p) => p.uploadId), confirmCompletion: confirm, nextDueOn: confirm && job.nextDueRequired ? nextDueOn || null : null,
    }, {
      onError: (err) => {
        // A refused request stores nothing on the server: the next attempt is a new request with a new key.
        if (err instanceof ApiError && err.status >= 400 && err.status < 500) attempt.current = null;
        if (err instanceof ApiError && err.code === 'completion_confirmation_required') setConfirming(true);
      },
    });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (completes && !confirming) { setConfirming(true); return; }
    send(completes);
  };
  return (
    <form className="fac-update admin-card" onSubmit={submit} aria-label={`Update progress of ${job.name}`}>
      <h2>Update progress</h2>
      <p className="small muted">{job.name} · {completedQuantity}/{targetQuantity} done this cycle · {remaining} remaining</p>
      {c.awaitingConfirmation ? <p className="admin-note">The full quantity is already recorded. Confirm to complete the cycle.</p> : null}
      <div className="fac-update-grid">
        <label className="admin-check"><input type="checkbox" checked={allDone} onChange={(e) => { setAllDone(e.target.checked); setConfirming(false); }} /> All done ({remaining})</label>
        {!allDone ? (
          <Field label="Quantity done now">
            <input type="number" inputMode="numeric" min={1} max={remaining} value={quantity} onChange={(e) => { setQuantity(e.target.value); setConfirming(false); }} required />
          </Field>
        ) : null}
        <Field label="Date" hint="Today by default; not in the future (Asia/Colombo)">
          <input type="date" value={workDate} max={rights.today} onChange={(e) => setWorkDate(e.target.value)} required />
        </Field>
        <Field label="Note (optional)"><textarea value={note} maxLength={2000} rows={2} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      <PhotoPicker photos={photos} onChange={setPhotos} onBusyChange={setUploading} />
      {confirming && completes ? (
        <div className="admin-note" role="alert">
          <strong>This completes the cycle ({targetQuantity}/{targetQuantity}).</strong>{' '}
          {job.kind === 'recurring' ? 'The next cycle opens as Pending.' : 'The job closes.'}
          {job.nextDueRequired ? (
            <Field label="Next due date (running hours)" hint="Required: when the next service falls due">
              <input type="date" value={nextDueOn} min={workDate} onChange={(e) => setNextDueOn(e.target.value)} required />
            </Field>
          ) : null}
        </div>
      ) : null}
      <div className="admin-actions">
        <button type="submit" className="btn btn-primary" disabled={save.isPending || uploading || (!allDone && !(Number(quantity) >= 1))}>
          {save.isPending ? 'Saving…' : confirming && completes ? 'Confirm completion' : 'Save update'}
        </button>
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
      </div>
      <ProblemText error={save.error} />
    </form>
  );
}

export function Thumb({ url, alt }: { url: string | null | undefined; alt: string }) {
  const src = photoSrc(url);
  return src ? <img className="fac-thumb" src={src} alt={alt} loading="lazy" width={64} height={48} /> : <span className="fac-thumb fac-thumb-empty" aria-hidden="true" />;
}
