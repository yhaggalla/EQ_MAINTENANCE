import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Icon, fmtTime } from '../ui/u1';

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

/**
 * U2-C15 (D-417): the model area's loading indicator, a small centred spinner with "Loading 3D model…" (U1 tokens). It covers the whole
 * 3D load (viewer code, scene/binding read, manifest and model download/parse until the viewer is ready) and replaces the Fleet type
 * illustration that was stretched over the view. Reduced motion and motion=off show the same indicator without rotation.
 */
export function ModelLoading() {
  const [params] = useSearchParams();
  const still = useReducedMotion() || params.get('motion') === 'off';
  return (
    <div className={`model-loading${still ? ' is-static' : ''}`} role="status" aria-live="polite" aria-busy="true" data-testid="model-loading">
      <span className="model-loading-box"><span className="spinner" aria-hidden="true" /><span>Loading 3D model…</span></span>
    </div>
  );
}

/** The model area while the viewer code or the scene binding is still loading: the viewer's stage size with the loading indicator. */
export function ModelAreaPending() {
  return <section className="panel model-area-pending" aria-label="Model area"><div className="unified-qc-stage"><ModelLoading /></div></section>;
}
