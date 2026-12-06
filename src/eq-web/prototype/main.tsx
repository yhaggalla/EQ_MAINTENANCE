import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../src/app/App';
// Demo-U2: the same stylesheets, in the same order, as the production entry (src/main.tsx), so the demo looks like the working app.
import '../src/styles/u1/app.css';
import '../src/styles/u1/v2.css';
import '../src/styles/u1/jobs.css';
import '../src/styles/u1/eq-fleet.css';
import '../src/styles/u1/fac-dashboard-controls.css';
import '../src/styles/u1/fac-dashboard.css';
import '../src/styles/u1/qc-viewer.css';
import '../src/styles/u1/equipment-dashboard.css';
import '../src/styles/app.css';
import '../src/styles/compat.css';
import { createFixtureDataSource } from './fixtureDataSource';
import { DEMO_ROLES, NOT_AVAILABLE, createDemoDataSource, demoRole, type DemoRole } from './demo/demoDataSource';
import { Snapshot } from './demo/snapshot';
import './demo/demo.css';

// PROTOTYPE BUILD ONLY (vite --mode prototype); never part of the host build (D-21, check:bundle).
// Demo-U2 (D-578): with a recorded snapshot next to the site (demo-data/manifest.json) this is the static management demo of the current
// app: recorded data, no backend, no login, nothing saved. Without a snapshot it falls back to the synthetic prototype sessions
// (?role=admin|management|eq-team|fac-team|none|unauth|notready).
const container = document.getElementById('root');
if (!container) throw new Error('Root element missing');

const ROLE_LABEL: Record<DemoRole, string> = { admin: 'Admin', management: 'Management', 'eq-team': 'EQ team', 'fac-team': 'FAC team' };

function formatDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** Excel exports and file View / Download are plain links to the API; the demo has no API, so they say so instead of opening a 404. */
function interceptApiLinks() {
  let toast: HTMLDivElement | null = null;
  let timer = 0;
  document.addEventListener('click', (event) => {
    const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!link || !new URL(link.href, window.location.href).pathname.includes('/api/v1/')) return;
    event.preventDefault();
    event.stopPropagation();
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'demo-toast';
      toast.setAttribute('role', 'status');
      document.body.appendChild(toast);
    }
    toast.textContent = `${NOT_AVAILABLE} Excel exports, photos and file downloads need the working application.`;
    toast.hidden = false;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => { if (toast) toast.hidden = true; }, 4000);
  }, true);
}

async function start() {
  const snapshot = await Snapshot.load(`${import.meta.env.BASE_URL}demo-data/`);
  if (!snapshot) {
    const banner = <div className="prototype-banner" role="note">Prototype - synthetic data. Not the working application.</div>;
    createRoot(container!).render(<StrictMode><App dataSource={createFixtureDataSource()} banner={banner} /></StrictMode>);
    return;
  }
  const role = demoRole();
  interceptApiLinks();
  const here = (r: DemoRole) => { const u = new URL(window.location.href); u.searchParams.set('role', r); return `${u.pathname}${u.search}${u.hash}`; };
  const banner = (
    <div className="prototype-banner demo-banner" role="note">
      <span>Demo - data as of {formatDate(snapshot.manifest.businessDate)}. Changes are not saved.</span>
      <span className="demo-roles" aria-label="View the demo as">View as:{' '}
        {DEMO_ROLES.map((r) => r === role
          ? <strong key={r} aria-current="true">{ROLE_LABEL[r]}</strong>
          : <a key={r} href={here(r)}>{ROLE_LABEL[r]}</a>)}
      </span>
    </div>
  );
  createRoot(container!).render(<StrictMode><App dataSource={createDemoDataSource(snapshot, role)} banner={banner} /></StrictMode>);
}

void start();
