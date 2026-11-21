import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { createApiClient } from './api/client';
import { createHttpDataSource } from './api/dataSource';
import { createPortalSession } from './api/portalSession';
import './styles/app.css';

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
