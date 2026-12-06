import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '../api/errors';
import { documentContentUrl } from '../app/paths';
import { LoadingState, StateCard } from '../app/states';
import { colombo } from '../admin/common';
import { WORK_KEY, WorkUnavailable, useWork } from '../jobs/common';

/** Protected document metadata (API_CONTRACT s4.9). No storage key or path is ever part of it. */
export interface DocumentMeta {
  id: string; kind: string; title: string | null; drawingNumber: string | null; fileName: string; contentType: string; byteLength: number; sha256: string;
  pageCount: number | null; state: 'active' | 'removed'; createdUtc: string; contentAvailable: boolean; inline: boolean;
  job: { id: string; number: string } | null;
  links: { models: Array<{ modelId: string; code: string | null }>; templateLinks: number; sceneNodeLinks: number; observationLinks: number; pages: number[] };
}

export interface DrawingItem {
  id: string; kind: string; drawingNumber: string | null; title: string | null; fileName: string; contentType: string;
  byteLength?: number; pageCount?: number | null; referencedPages?: number[]; pages?: number[]; references?: number;
}

export const KIND_TEXT: Record<string, string> = {
  sourceDrawing: 'Drawing', sourceManual: 'Manual', referencePhoto: 'Reference image', workEvidence: 'Work evidence', modelAsset: 'Model asset',
};

export function bytes(n: number): string {
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MiB`;
  if (n >= 1024) return `${Math.round(n / 1024)} KiB`;
  return `${n} B`;
}

/** Explains a refused or failed file read without exposing anything the server did not say. */
export function fileProblem(error: unknown): { title: string; text: string } {
  const api = error instanceof ApiError ? error : null;
  if (api?.status === 401) return { title: 'Sign in required', text: 'Your session has ended. Sign in through the Portal and open the link again.' };
  if (api?.status === 403) return { title: 'No access', text: 'Your role or the Access settings do not allow this file.' };
  if (api?.status === 404 && api.code === 'file_unavailable') return { title: 'File unavailable', text: api.message };
  if (api?.status === 404) return { title: 'File not found', text: 'This file does not exist, was removed, or is not available to you.' };
  if (api?.status === 503) return { title: 'Storage unavailable', text: 'The protected file store is not reachable. Try again later.' };
  return { title: 'The file could not be loaded', text: api?.message ?? 'Check the connection and try again.' };
}

const citedPages = (d: DrawingItem) => { const pages = d.pages ?? d.referencedPages ?? []; return pages.length > 0 ? pages.slice(0, 12).join(', ') + (pages.length > 12 ? ' ...' : '') : null; };

/**
 * A list of technical files with View (protected preview page) and Download (protected content, attachment). U2-C78: layout="list" (the
 * narrow right card) shows each file as a stacked item - title, one line of type / number / pages, the file name, then the actions - instead
 * of a five-column table.
 */
export function DrawingList({ items, empty, caption, layout = 'table' }: { items: DrawingItem[]; empty: string; caption: string; layout?: 'table' | 'list' }) {
  if (items.length === 0) return <p className="muted">{empty}</p>;
  if (layout === 'list') return (
    <ul className="drawing-list" aria-label={caption} data-testid="drawing-list">
      {items.map((d) => {
        const name = d.title ?? d.fileName;
        const pages = citedPages(d);
        const facts = [KIND_TEXT[d.kind] ?? d.kind, d.drawingNumber, d.pageCount ? `${d.pageCount} p.` : null, pages ? `pages cited ${pages}` : null].filter(Boolean);
        return (
          <li key={d.id} className="drawing-item">
            <strong className="drawing-title">{name}</strong>
            <span className="drawing-meta small">{facts.join(' · ')}</span>
            {name !== d.fileName ? <span className="drawing-file small muted">{d.fileName}</span> : null}
            <span className="drawing-actions">
              <Link className="btn btn-small" to={`/eq/files/${d.id}`}>View</Link>
              <a className="btn btn-small" href={documentContentUrl(d.id, 'attachment')}>Download</a>
            </span>
          </li>
        );
      })}
    </ul>
  );
  return (
    <table className="admin-table compact" data-testid="drawing-list">
      <caption className="sr-only">{caption}</caption>
      <thead><tr><th>Number</th><th>Title</th><th>Type</th><th>Pages cited</th><th><span className="sr-only">Actions</span></th></tr></thead>
      <tbody>{items.map((d) => {
        return (
          <tr key={d.id}>
            <td>{d.drawingNumber ?? '-'}</td>
            <td>{d.title ?? d.fileName}<div className="muted small">{d.fileName}</div></td>
            <td>{KIND_TEXT[d.kind] ?? d.kind}{d.pageCount ? `, ${d.pageCount} p.` : ''}</td>
            <td className="small">{citedPages(d) ?? '-'}</td>
            <td className="nowrap">
              <Link className="btn btn-small" to={`/eq/files/${d.id}`}>View</Link>{' '}
              <a className="btn btn-small" href={documentContentUrl(d.id, 'attachment')}>Download</a>
            </td>
          </tr>
        );
      })}</tbody>
    </table>
  );
}

/**
 * Protected preview of one document (S14, FILE01, FILE05). The page itself is an authenticated app route; the PDF/image is loaded
 * from the authorized content endpoint (same origin, HttpOnly cookie), never from a static URL.
 */
export function DocumentPage() {
  const { documentId = '' } = useParams();
  const work = useWork();
  const valid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(documentId);
  const meta = useQuery({
    queryKey: [...WORK_KEY, 'document', documentId],
    queryFn: ({ signal }) => work!.get<DocumentMeta>(`/documents/${documentId}`, signal),
    enabled: !!work && valid,
    retry: false,
  });
  if (!work) return <section className="page"><h1>File</h1><WorkUnavailable /></section>;
  if (!valid) return <section className="page"><StateCard title="File not found" tone="warn"><p>This link does not name a file.</p></StateCard></section>;
  if (meta.isPending) return <LoadingState label="Loading the file" />;
  if (meta.isError) {
    const p = fileProblem(meta.error);
    return <section className="page"><StateCard title={p.title} tone="warn" actions={<button type="button" className="btn" onClick={() => void meta.refetch()}>Try again</button>}><p role="alert">{p.text}</p></StateCard></section>;
  }
  const d = meta.data;
  const inlineUrl = documentContentUrl(d.id, 'inline');
  return (
    <section className="page file-page" aria-labelledby="page-title">
      {d.job ? <p><Link to={`/eq/jobs/special/${d.job.id}`}>Back to {d.job.number}</Link></p> : null}
      <h1 id="page-title">{d.drawingNumber ? `${d.drawingNumber}: ` : ''}{d.title ?? d.fileName}</h1>
      <dl className="work-facts">
        <dt>Type</dt><dd>{KIND_TEXT[d.kind] ?? d.kind}{d.state === 'removed' ? ' (removed, retained for audit)' : ''}</dd>
        <dt>File</dt><dd>{d.fileName} · {bytes(d.byteLength)}{d.pageCount ? ` · ${d.pageCount} pages` : ''}</dd>
        <dt>Checksum</dt><dd><code className="small mono-wrap">sha256 {d.sha256}</code></dd>
        {d.links.models.length > 0 ? <><dt>Model family</dt><dd>{d.links.models.map((m) => m.code).join(', ')} (reference, not an installed-component assignment)</dd></> : null}
        {d.links.pages.length > 0 ? <><dt>Pages cited</dt><dd>{d.links.pages.join(', ')}</dd></> : null}
        <dt>Registered</dt><dd>{colombo(d.createdUtc)}</dd>
      </dl>
      {!d.contentAvailable ? (
        <StateCard title="File unavailable" tone="warn">
          <p role="alert">The record exists but its file is not in protected storage. Ask the EQ &amp; FAC Asset Management Admin to restore it from the source set. Other records are not affected.</p>
        </StateCard>
      ) : (
        <>
          <p><a className="btn" href={documentContentUrl(d.id, 'attachment')}>Download</a> <a className="btn" href={inlineUrl} target="_blank" rel="noopener">Open in a new tab</a></p>
          {d.contentType === 'application/pdf'
            ? <iframe className="file-preview" title={`Preview of ${d.fileName}`} src={inlineUrl} />
            : d.contentType.startsWith('image/')
              ? <img className="file-preview-image" src={inlineUrl} alt={d.title ?? d.fileName} />
              : <p className="muted">No preview for this file type; use Download.</p>}
        </>
      )}
    </section>
  );
}
