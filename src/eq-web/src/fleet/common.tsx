import { useEffect, useState } from 'react';
import { FleetArt, Icon, fleetArtName, fmtTime } from '../ui/u1';

export function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  useEffect(() => { const media = window.matchMedia?.('(prefers-reduced-motion: reduce)'); if (!media) return; const change = () => setReduced(media.matches); media.addEventListener('change', change); return () => media.removeEventListener('change', change); }, []);
  return reduced;
}

/** Freshness line in the approved layout: "Refreshed hh:mm:ss Asia/Colombo", stale and refreshing states as text. */
export function Freshness({ updated, stale, fetching, refresh, every }: { updated: number; stale: boolean; fetching: boolean; refresh?: () => void; every?: number }) {
  return (
    <div className={`freshness ${stale ? 'is-stale' : ''}`} role="status">
      <span title={`Auto-refresh every ${every ?? 60} s and after every change`}><Icon name="clock" /> {updated ? <>Refreshed <strong>{fmtTime(updated)}</strong> Asia/Colombo</> : 'Awaiting first refresh'}</span>
      {stale ? <span className="stale">Stale — refresh failed. Last good values are shown.</span> : fetching ? <span>Refreshing…</span> : null}
      {refresh ? <button type="button" className="btn-sm pa-btn" onClick={refresh}><Icon name="refresh" />Refresh</button> : null}
    </div>
  );
}

/** Equipment-type illustration in the approved card thumbnail (U1-C29); decorative. */
export function TypeThumbnail({ type }: { type: string }) {
  return <span className="thumb type-thumbnail" aria-hidden="true" title={`${fleetArtName(type)} (illustration, not a model)`}><FleetArt type={type} /></span>;
}
