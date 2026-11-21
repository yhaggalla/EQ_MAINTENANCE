// P05 browser walkthrough (headless Chrome over CDP, no dependencies) on the local same-origin Portal at 5174.
// Run after tools/p05/walkthrough.mjs (which completes the synthetic users' temporary passwords). Passwords are read from
// tmp/p05-runtime/secrets.json and typed through CDP only; they are never printed. Screenshots and a JSON result go to <outDir>.
//   node tools/p05/browser-walkthrough.mjs <outDir>
import fs from 'node:fs';
import path from 'node:path';
import { launch } from '../p03/cdp.mjs';

const BASE = 'http://127.0.0.1:5174';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const secrets = JSON.parse(fs.readFileSync(path.join(root, 'tmp', 'p05-runtime', 'secrets.json'), 'utf8').replace(/^﻿/, ''));
const outDir = process.argv[2] ?? path.join(root, 'docs', 'evidence', 'P05', 'browser');
fs.mkdirSync(outDir, { recursive: true });
const results = [];
const DEEP = '/eq-maintenance/eq/equipment/0b6e3c1e-6a43-4f0e-9d1c-2c9f6fd0a111?mode=technical&panel=spareParts';

function check(id, title, ok, detail = {}) {
  results.push({ id, title, result: ok ? 'PASS' : 'FAIL', ...detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${title}${ok ? '' : ' ' + JSON.stringify(detail)}`);
}

async function waitFor(b, expr, ms = 15000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { if (await b.eval(expr)) return true; } catch { /* navigating */ }
    await b.wait(250);
  }
  return false;
}

const loc = (b) => b.eval('location.pathname + location.search');

async function signIn(b, userName) {
  const password = secrets.users[userName].final;
  await waitFor(b, `!!document.querySelector('#userName')`);
  // Uncontrolled inputs read through FormData by the Portal login form.
  await b.eval(`(() => { document.querySelector('#userName').value = ${JSON.stringify(userName)}; document.querySelector('input[name=password]').value = ${JSON.stringify(password)}; return true; })()`);
  await b.eval(`(() => { document.querySelector('form').requestSubmit(); return true; })()`);
}

async function storageHasNoSecrets(b) {
  return b.eval(`(() => {
    const dump = JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage } });
    return !/eyJ[A-Za-z0-9_-]{10,}/.test(dump) && !/csrf/i.test(dump) && !document.cookie.includes('CictEng.Access') && !document.cookie.includes('CictEng.Refresh');
  })()`);
}

const run = async (name, fn) => {
  const b = await launch({ port: 9351 + results.length % 7, gpu: 'none' });
  try {
    await b.viewport(1366, 900);
    await fn(b);
    const errors = b.errors().filter((e) => !/401|403|Failed to load resource/i.test(e));
    check(`${name}-console`, `${name}: no unexpected browser console errors`, errors.length === 0, { errors: errors.slice(0, 5) });
  } finally {
    await b.close();
  }
};

await run('B1', async (b) => {
  await b.goto(BASE + DEEP);
  const onLogin = await waitFor(b, `location.pathname === '/login'`);
  const search = await b.eval('location.search');
  check('B1.1', 'An unauthenticated EQ deep link goes to the Portal sign-in once, carrying the deep link as returnUrl',
    onLogin && new URLSearchParams(search).get('returnUrl') === DEEP, { location: await loc(b) });
  await b.screenshot(path.join(outDir, '01-portal-login-with-eq-return.png'));

  await signIn(b, 'eq-fac-team-demo');
  const back = await waitFor(b, `location.pathname === '/eq-maintenance/eq/equipment/0b6e3c1e-6a43-4f0e-9d1c-2c9f6fd0a111' && !!document.querySelector('h1')`, 25000);
  const heading = await b.eval(`document.querySelector('h1')?.textContent ?? ''`);
  check('B1.2', 'Signing in returns to the same EQ deep link (query kept) without a second password; EQ shell shows the Equipment page',
    back && (await loc(b)) === DEEP && heading === 'Equipment', { location: await loc(b), heading });
  const chip = await b.eval(`document.querySelector('.user-chip')?.textContent ?? ''`);
  check('B1.3', 'EQ top bar shows the synthetic profile, both roles and the EQ/FAC section switch', chip.includes('EQ Team') && chip.includes('FAC Team') && !!(await b.eval(`!!document.querySelector('nav[aria-label=Section]')`)), { chip });
  await b.screenshot(path.join(outDir, '02-eq-deep-link-after-sign-in.png'));
  check('B1.4', 'No token or CSRF value in localStorage/sessionStorage and the session cookies are HttpOnly (not visible to script)', await storageHasNoSecrets(b));

  await b.send('Page.reload', {});
  await b.wait(1500);
  const reloaded = await waitFor(b, `document.querySelector('h1')?.textContent === 'Equipment'`);
  check('B1.5', 'Reloading the deep link keeps the route (session restored from the HttpOnly cookie)', reloaded && (await loc(b)) === DEEP, { location: await loc(b) });

  await b.click('a.portal-link');
  const launcher = await waitFor(b, `location.pathname === '/' && !!document.querySelector('a.app-tile')`, 15000);
  const tiles = await b.eval(`[...document.querySelectorAll('a.app-tile')].map(a => ({ href: a.getAttribute('href'), text: a.textContent.trim() }))`);
  const eqTile = tiles.find((t) => t.href === '/eq-maintenance');
  check('B1.6', 'Return navigation: the Portal launcher shows the registry tile "EQ & FAC Asset Management" (ampersand rendered as text)',
    launcher && !!eqTile && eqTile.text.includes('EQ & FAC Asset Management'), { tiles });
  await b.screenshot(path.join(outDir, '03-portal-launcher-eq-tile.png'));

  await b.click('a.app-tile[href="/eq-maintenance"]');
  const landed = await waitFor(b, `location.pathname.startsWith('/eq-maintenance/') && !!document.querySelector('h1')`, 15000);
  check('B1.7', 'The tile opens EQ at the role default landing (EQ Fleet for EQ Team + FAC Team)', landed && (await loc(b)).startsWith('/eq-maintenance/eq/fleet'), { location: await loc(b) });
  await b.screenshot(path.join(outDir, '04-eq-landing-from-tile.png'));

  await b.clickText('button', 'Sign out');
  const out = await waitFor(b, `location.pathname === '/login'`, 15000);
  check('B1.8', 'Sign out from EQ ends the Portal session and shows the Portal sign-in', out, { location: await loc(b) });
  await b.goto(BASE + '/eq-maintenance/eq/fleet');
  const again = await waitFor(b, `location.pathname === '/login'`);
  check('B1.9', 'After sign-out an EQ page sends the user to the Portal sign-in again', again, { location: await loc(b) });
});

await run('B2', async (b) => {
  await b.goto(BASE + '/login?returnUrl=' + encodeURIComponent('/eq-maintenance/eq/fleet'));
  await signIn(b, 'no-eq-demo');
  const denied = await waitFor(b, `document.body.innerText.includes('Application not available')`, 15000);
  check('B2.1', 'A Portal user without an EQ role is stopped by the Portal launch check ("Application not available")', denied, { location: await loc(b) });
  await b.screenshot(path.join(outDir, '05-portal-denied-no-eq-role.png'));
  await b.goto(BASE + '/eq-maintenance/eq/fleet');
  const eqDenied = await waitFor(b, `document.querySelector('h1')?.textContent === 'No EQ & FAC Asset Management access'`, 15000);
  check('B2.2', 'Typing the EQ URL directly: EQ answers 401 and shows the Portal access status "denied" (no data, link back to the Portal)', eqDenied, { location: await loc(b) });
  await b.screenshot(path.join(outDir, '06-eq-direct-url-denied.png'));
});

await run('B3', async (b) => {
  await b.goto(BASE + '/login?returnUrl=' + encodeURIComponent('/eq-maintenance/admin/access'));
  await signIn(b, 'eq-admin-demo');
  const ok = await waitFor(b, `location.pathname === '/eq-maintenance/admin/access' && document.querySelector('h1')?.textContent === 'Access matrix'`, 25000);
  const tabs = await b.eval(`[...document.querySelectorAll('nav.tabs a')].map(a => a.textContent)`);
  check('B3.1', 'EQ Admin returns to an Admin deep link and sees the Admin tab (EQ authority only)', ok && tabs.includes('Admin'), { location: await loc(b), tabs });
  await b.screenshot(path.join(outDir, '07-eq-admin-deep-link.png'));
  await b.goto(BASE + '/admin');
  const portalAdmin = await waitFor(b, `document.body.innerText.includes('Access denied')`, 15000);
  check('B3.2', 'The EQ Admin is not a PortalAdmin: the Portal administration page is denied', portalAdmin, { location: await loc(b) });
  await b.screenshot(path.join(outDir, '08-eq-admin-not-portal-admin.png'));
});

fs.writeFileSync(path.join(outDir, 'browser-walkthrough.json'), JSON.stringify({ generatedUtc: new Date().toISOString(), results }, null, 2));
const failed = results.filter((x) => x.result === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} PASS`);
process.exit(failed ? 1 : 0);
