import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { createApiClient } from './api/client';
import { createHttpDataSource } from './api/dataSource';
import { createPortalSession } from './api/portalSession';
// U2-C01: the U1-approved prototype stylesheets, in the prototype's own order, then the working-app additions.
import './styles/u1/app.css';
import './styles/u1/v2.css';
import './styles/u1/jobs.css';
import './styles/u1/eq-fleet.css';
import './styles/u1/fac-dashboard-controls.css';
import './styles/u1/fac-dashboard.css';
import './styles/u1/qc-viewer.css';
import './styles/u1/equipment-dashboard.css';
import './styles/app.css';
import './styles/compat.css';

// Production entry: real HTTP data source only. It imports nothing from /prototype (D-21; enforced by lint and check:bundle).
// The Portal session (cookies HttpOnly, CSRF in memory) is shared by the API client and the shell.
const container = document.getElementById('root');
if (!container) throw new Error('Root element missing');
const portal = createPortalSession();
createRoot(container).render(
  <StrictMode>
    <App dataSource={createHttpDataSource(createApiClient({ portal }), portal)} />
  </StrictMode>,
);
