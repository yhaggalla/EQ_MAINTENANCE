import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../src/app/App';
import '../src/styles/app.css';
import { createFixtureDataSource } from './fixtureDataSource';

// PROTOTYPE BUILD ONLY (vite --mode prototype). Synthetic session fixtures; not a production workflow and never part of the
// host build. Choose a role with ?role=admin|management|eq-team|fac-team|none|unauth|notready.
const container = document.getElementById('root');
if (!container) throw new Error('Root element missing');
const banner = <div className="prototype-banner" role="note">Prototype - synthetic data. Not the working application.</div>;
createRoot(container).render(
  <StrictMode>
    <App dataSource={createFixtureDataSource()} banner={banner} />
  </StrictMode>,
);
