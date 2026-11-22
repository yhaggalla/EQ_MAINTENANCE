import { useEffect, useState } from 'react';
import { colombo } from '../admin/common';

export function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  useEffect(() => { const media = window.matchMedia?.('(prefers-reduced-motion: reduce)'); if (!media) return; const change = () => setReduced(media.matches); media.addEventListener('change', change); return () => media.removeEventListener('change', change); }, []);
  return reduced;
}
export function Freshness({ updated, stale, fetching, refresh }: { updated: number; stale: boolean; fetching: boolean; refresh: () => void }) {
  return <div className={`freshness ${stale ? 'is-stale' : ''}`} role="status"><span>{updated ? `Updated ${colombo(new Date(updated).toISOString())}` : 'Awaiting first refresh'}{stale ? ' · Stale — refresh failed. Last good values are shown.' : fetching ? ' · Refreshing…' : ''}</span><button className="btn btn-small" onClick={refresh}>Refresh</button></div>;
}
export function TypeThumbnail({ type }: { type: string }) {
  return <svg className="type-thumbnail" viewBox="0 0 160 90" role="img" aria-label={`${type} type silhouette`}><g fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round">{type === 'QC' ? <><path d="M16 80h126M45 78V25h38v53M12 25h135M50 25L65 4l70 21M65 4v22M110 25v37M106 62h8"/><path d="M40 80h12m26 0h13" strokeWidth="8"/></> : type === 'RTG' ? <><path d="M28 75V14h104v61M24 14h112M28 27h104M80 28v25M66 53h28"/><path d="M20 79h20m82 0h20" strokeWidth="9"/></> : type === 'ES' ? <><path d="M31 69h70V40H74l-4 29M85 40l29-26h24M113 14l15 47h13M18 69h89"/><circle cx="39" cy="74" r="10"/><circle cx="91" cy="74" r="10"/></> : <path d="M25 70V24h110v46zM17 78h126"/>}</g></svg>;
}
