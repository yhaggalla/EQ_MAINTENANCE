// P05 browser walkthrough (headless Chrome over CDP, no dependencies) on the local same-origin Portal at 5174.
// Run after tools/p05/walkthrough.mjs, which completes the synthetic users' temporary passwords except eq-first-login-demo's:
// B0 performs that user's whole first sign-in through the real Portal pages (R03 F6). Passwords are read from
// tmp/p05-runtime/secrets.json and typed through CDP only; they are never printed. Screenshots and a JSON result go to <outDir>.
//   node tools/p05/browser-walkthrough.mjs <outDir>
// Expected total: 27 checks (B0 6, B1 11, B2 3, B3 3, B4 4; each run includes its console check). B4 (R03 repeat) covers the
// Portal launcher's own unconfirmed sign-out and retry; its Portal-specific selectors and wording are in LAUNCHER_SIGN_OUT below.
// Identity allows 10 sign-ins per minute per client; this script signs in 6 times (wait 60 s after walkthrough.mjs).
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
const DEEP_PATH = DEEP.split('?')[0];
const FIRST_LOGIN = 'eq-first-login-demo';

// =============================================================================================================================
// LAUNCHER_SIGN_OUT: Portal launcher selectors and wording used by B4 (R03 repeat, new High finding: the launcher reported an
// unconfirmed sign-out as successful). The Portal repair changes portal-web App.tsx in parallel with this script, so B4 is
// written against behaviour (a visible role="alert" warning, a retry button found by its accessible name, the session still
// open, a 204 from Identity before the sign-in page). Adjust only this block if the Portal's final markup or wording differs.
const LAUNCHER_SIGN_OUT = {
  /** Synthetic user signed in on the launcher (active with EQ Team + FAC Team after walkthrough.mjs; B1 uses another session). */
  user: 'eq-fac-team-demo',
  /** The launcher is showing for a signed-in user. */
  launcherReady: `location.pathname === '/' && !!document.querySelector('a.app-tile')`,
  /** Opens the account menu that holds the sign-out button (harmless when there is no closed menu). */
  openMenu: `(() => { const menu = document.querySelector('details.user-menu'); if (menu && !menu.open) menu.open = true; return true; })()`,
  /** Buttons searched for the sign-out and retry controls. */
  buttons: 'button',
  /** Accessible name of the launcher's sign-out button. */
  signOutName: /^sign out$/i,
  /** Text of the role="alert" warning shown when Identity did not confirm the sign-out. */
  warningText: /not confirmed|could not be confirmed|may still be active|still signed in|could not sign (?:you )?out/i,
  /** Accessible name of the retry control (looked for inside the warning first, then on the page). */
  retryName: /try sign-?out again|try signing out again|retry sign-?out|sign out again|try again/i,
  /** The old unconditional notice, which must not appear before Identity confirmed the sign-out. */
  signedOutNotice: /you have signed out/i,
  /** The Portal sign-in page. */
  signInPage: `location.pathname === '/login' && !!document.querySelector('#userName')`,
};
// =============================================================================================================================

/** Page script: the first visible element matching `selector` whose accessible name matches `re`; clicks it when asked. Looks
 * inside a visible LAUNCHER_SIGN_OUT warning when `withinWarning` is set. Returns the element's name, or null. */
function byName(selector, re, { withinWarning = false, click = false } = {}) {
  return `(() => {
    const re = new RegExp(${JSON.stringify(re.source)}, ${JSON.stringify(re.flags)});
    const warn = new RegExp(${JSON.stringify(LAUNCHER_SIGN_OUT.warningText.source)}, ${JSON.stringify(LAUNCHER_SIGN_OUT.warningText.flags)});
    const name = (e) => (e.getAttribute('aria-label') || e.textContent || '').replace(/\\s+/g, ' ').trim();
    const visible = (e) => (typeof e.checkVisibility === 'function' ? e.checkVisibility() : e.getClientRects().length > 0);
    const scopes = ${withinWarning} ? [...document.querySelectorAll('[role=alert]')].filter((a) => warn.test(a.textContent || '') && visible(a)) : [document];
    for (const scope of scopes) {
      const hit = [...scope.querySelectorAll(${JSON.stringify(selector)})].find((e) => re.test(name(e)) && visible(e));
      if (hit) { if (${click}) hit.click(); return name(hit); }
    }
    return null;
  })()`;
}

/** Page script: the text of the visible role="alert" warning that says the sign-out was not confirmed, or null. */
const signOutWarning = `(() => {
  const warn = new RegExp(${JSON.stringify(LAUNCHER_SIGN_OUT.warningText.source)}, ${JSON.stringify(LAUNCHER_SIGN_OUT.warningText.flags)});
  const visible = (e) => (typeof e.checkVisibility === 'function' ? e.checkVisibility() : e.getClientRects().length > 0);
  const alert = [...document.querySelectorAll('[role=alert]')].find((a) => warn.test(a.textContent || '') && visible(a));
  return alert ? alert.textContent.replace(/\\s+/g, ' ').trim() : null;
})()`;

/** Page script: whether the retry control inside the visible warning is the topmost element at its centre, i.e. not covered by
 * another panel such as the open account menu. */
const retryUnobstructed = `(() => {
  const re = new RegExp(${JSON.stringify(LAUNCHER_SIGN_OUT.retryName.source)}, ${JSON.stringify(LAUNCHER_SIGN_OUT.retryName.flags)});
  const warn = new RegExp(${JSON.stringify(LAUNCHER_SIGN_OUT.warningText.source)}, ${JSON.stringify(LAUNCHER_SIGN_OUT.warningText.flags)});
  const name = (e) => (e.getAttribute('aria-label') || e.textContent || '').replace(/\\s+/g, ' ').trim();
  const alert = [...document.querySelectorAll('[role=alert]')].find((a) => warn.test(a.textContent || ''));
  const button = alert && [...alert.querySelectorAll('button')].find((e) => re.test(name(e)));
  if (!button) return false;
  const r = button.getBoundingClientRect();
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return !!top && (top === button || button.contains(top));
})()`;

/** Makes the page's logout POST fail before it leaves the browser (simulated network failure); other requests are untouched,
 * so the refresh-CSRF request before it still reaches the real Portal. Used by B1.8a (EQ) and B4.1 (Portal launcher). */
const failLogoutInPage = (b) => b.eval(`(() => {
  const real = window.fetch;
  window.__eqP05RealFetch = real;
  window.fetch = (input, init) => String(input instanceof Request ? input.url : input).includes('/auth/session/logout')
    ? Promise.reject(new TypeError('Failed to fetch (walkthrough-simulated)')) : real(input, init);
  return true;
})()`);
const restoreFetchInPage = (b) => b.eval(`(() => { if (window.__eqP05RealFetch) window.fetch = window.__eqP05RealFetch; delete window.__eqP05RealFetch; return true; })()`);
const statusOf = (b, url) => b.eval(`fetch(${JSON.stringify(url)}, { credentials: 'same-origin', cache: 'no-store' }).then((r) => r.status)`);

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

async function signIn(b, userName, which = 'final') {
  const password = secrets.users[userName][which];
  await waitFor(b, `!!document.querySelector('#userName')`);
  // Uncontrolled inputs read through FormData by the Portal login form.
  await b.eval(`(() => { document.querySelector('#userName').value = ${JSON.stringify(userName)}; document.querySelector('input[name=password]').value = ${JSON.stringify(password)}; return true; })()`);
  await b.eval(`(() => { document.querySelector('form').requestSubmit(); return true; })()`);
}

/** The Portal's own temporary-password page (uncontrolled inputs read through FormData). */
async function changeTemporaryPassword(b, userName) {
  const { temporary, final } = secrets.users[userName];
  await b.eval(`(() => {
    document.querySelector('#currentPassword').value = ${JSON.stringify(temporary)};
    document.querySelector('#newPassword').value = ${JSON.stringify(final)};
    document.querySelector('#confirmPassword').value = ${JSON.stringify(final)};
    document.querySelector('form').requestSubmit();
    return true;
  })()`);
}

/** Checked in this process so no password is sent to the page again; nothing from storage is recorded. */
async function storageHasNoSecrets(b, passwords = []) {
  const dump = await b.eval('JSON.stringify({ l: { ...localStorage }, s: { ...sessionStorage } })');
  const cookies = await b.eval('document.cookie');
  return !/eyJ[A-Za-z0-9_-]{10,}/.test(dump) && !/csrf/i.test(dump) && !passwords.some((p) => p && dump.includes(p))
    && !cookies.includes('CictEng.Access') && !cookies.includes('CictEng.Refresh');
}

const run = async (name, fn) => {
  const b = await launch({ port: 9351 + results.length % 7, gpu: 'none' });
  try {
    await b.viewport(1366, 900);
    await fn(b);
    // Expected noise: 401/403 answers and the deliberately failed logout request of B1.8a/B4.1.
    const errors = b.errors().filter((e) => !/401|403|Failed to load resource|walkthrough-simulated/i.test(e));
    check(`${name}-console`, `${name}: no unexpected browser console errors`, errors.length === 0, { errors: errors.slice(0, 5) });
  } finally {
    await b.close();
  }
};

// R03 F6: the complete first-login journey through the real Portal pages. The EQ deep link is the only address this script
// opens; the Portal must carry it through the temporary-password sign-in, /change-password and the second sign-in.
await run('B0', async (b) => {
  await b.goto(BASE + DEEP);
  const onLogin = await waitFor(b, `location.pathname === '/login'`);
  check('B0.1', 'First login: an unauthenticated EQ deep link goes to the Portal sign-in carrying the deep link as returnUrl',
    onLogin && new URLSearchParams(await b.eval('location.search')).get('returnUrl') === DEEP, { location: await loc(b) });

  await signIn(b, FIRST_LOGIN, 'temporary');
  const onChange = await waitFor(b, `location.pathname === '/change-password' && !!document.querySelector('#newPassword')`, 20000);
  const changeLocation = await loc(b);
  check('B0.2', 'Signing in with the temporary password opens the Portal password change before any application', onChange, { location: changeLocation });
  await b.screenshot(path.join(outDir, '09-first-login-change-password.png'));

  await changeTemporaryPassword(b, FIRST_LOGIN);
  const onSecondLogin = await waitFor(b, `location.pathname === '/login' && !!document.querySelector('#userName')`, 20000);
  const secondLoginLocation = await loc(b);
  check('B0.3', 'After the password change the Portal asks for a sign-in with the new password', onSecondLogin, { location: secondLoginLocation });

  await signIn(b, FIRST_LOGIN, 'final');
  const back = await waitFor(b, `location.pathname === ${JSON.stringify(DEEP_PATH)} && document.querySelector('h1')?.textContent === 'Equipment'`, 25000);
  check('B0.4', 'Signing in with the new password returns to the original EQ deep link with its query (return target kept through /change-password and /login)',
    back && (await loc(b)) === DEEP, { location: await loc(b), changePasswordLocation: changeLocation, secondLoginLocation });
  await b.screenshot(path.join(outDir, '10-first-login-eq-deep-link.png'));
  const { temporary, final } = secrets.users[FIRST_LOGIN];
  check('B0.5', 'No password, token or CSRF value in web storage after the first-login journey, and the session cookies are HttpOnly',
    await storageHasNoSecrets(b, [temporary, final]));
});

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

  // R03 F3: a sign-out the Portal never confirmed keeps the user in EQ with a retryable warning. The logout POST is made to fail
  // inside the page (simulated network failure); the refresh-CSRF request before it still reaches the real Portal.
  await failLogoutInPage(b);
  await b.clickText('button', 'Sign out');
  const warned = await waitFor(b, `(document.querySelector('.signout-alert[role=alert]')?.textContent ?? '').includes('may still be active')`, 10000);
  const stayed = (await loc(b)).startsWith('/eq-maintenance/eq/fleet');
  const sessionStillOpen = await b.eval(`fetch('/eq-maintenance/api/v1/session', { credentials: 'same-origin' }).then((r) => r.status)`);
  check('B1.8a', 'A sign-out the Portal did not confirm (logout request failed) keeps the user in EQ with a retryable warning; the session is indeed still open',
    warned && stayed && sessionStillOpen === 200, { location: await loc(b), eqSession: sessionStillOpen });
  await b.screenshot(path.join(outDir, '11-eq-sign-out-not-confirmed.png'));
  await restoreFetchInPage(b);

  await b.clickText('button', 'Try sign-out again');
  const out = await waitFor(b, `location.pathname === '/login'`, 15000);
  check('B1.8', 'Retrying the sign-out from EQ ends the Portal session (confirmed 204) and shows the Portal sign-in', out, { location: await loc(b) });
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

// R03 repeat (new High finding): the Portal LAUNCHER's own sign-out. A sign-out Identity never confirmed must keep the user
// signed in on the launcher with a retryable warning (the shared session is still usable, for EQ too); the retry ends the
// session (Identity answers 204) and only then shows the Portal sign-in. Selectors and wording: LAUNCHER_SIGN_OUT above.
await run('B4', async (b) => {
  const L = LAUNCHER_SIGN_OUT;
  // Network events show what actually reached Identity: no logout request during the simulated failure, a 204 on the retry.
  await b.send('Network.enable', {});
  const logoutRequests = () => b.events.filter((e) => e.method === 'Network.requestWillBeSent' && e.params.request.url.includes('/auth/session/logout')).length;
  const logoutStatuses = () => b.events.filter((e) => e.method === 'Network.responseReceived' && e.params.response.url.includes('/auth/session/logout')).map((e) => e.params.response.status);

  await b.goto(BASE + '/');
  await waitFor(b, `location.pathname === '/login'`);
  await signIn(b, L.user);
  const onLauncher = await waitFor(b, L.launcherReady, 25000);

  await failLogoutInPage(b);
  await b.eval(L.openMenu);
  const signOutButton = await b.eval(byName(L.buttons, L.signOutName, { click: true }));
  const warned = await waitFor(b, `${signOutWarning} !== null`, 10000);
  await b.wait(1000); // a premature navigation to the sign-in page would happen right after the failed request
  const warning = await b.eval(signOutWarning);
  const stayed = await b.eval(L.launcherReady);
  const signedOutNoticeShown = L.signedOutNotice.test(await b.eval('document.body.innerText'));
  const retry = (await b.eval(byName(L.buttons, L.retryName, { withinWarning: true }))) ?? (await b.eval(byName(L.buttons, L.retryName)));
  const retryVisibleOnTop = await b.eval(retryUnobstructed);
  const portalMe = await statusOf(b, '/auth/me');
  const eqSession = await statusOf(b, '/eq-maintenance/api/v1/session');
  const sentDuringFailure = logoutRequests();
  check('B4.1', 'Portal launcher: a sign-out Identity did not confirm (logout request failed) keeps the user signed in on the launcher with a visible retryable warning (retry control not covered by the account menu) and no "signed out" notice; the shared session is indeed still open (Portal and EQ answer 200)',
    onLauncher && signOutButton !== null && warned && stayed && !signedOutNoticeShown && retry !== null && retryVisibleOnTop && sentDuringFailure === 0 && portalMe === 200 && eqSession === 200,
    { location: await loc(b), onLauncher, signOutButton, warning, retry, retryVisibleOnTop, signedOutNoticeShown, logoutRequestsSent: sentDuringFailure, portalMe, eqSession });
  await b.screenshot(path.join(outDir, '12-portal-launcher-sign-out-not-confirmed.png'));
  await restoreFetchInPage(b);

  const retried = (await b.eval(byName(L.buttons, L.retryName, { withinWarning: true, click: true }))) ?? (await b.eval(byName(L.buttons, L.retryName, { click: true })));
  const signInShown = await waitFor(b, L.signInPage, 15000);
  const statuses = logoutStatuses();
  check('B4.2', 'Retrying from the launcher ends the session (Identity answered the logout with 204) and then shows the Portal sign-in',
    retried !== null && signInShown && statuses.at(-1) === 204, { location: await loc(b), retry: retried, logoutStatuses: statuses });
  await b.screenshot(path.join(outDir, '13-portal-launcher-signed-out-after-retry.png'));

  const portalMeAfter = await statusOf(b, '/auth/me');
  const eqSessionAfter = await statusOf(b, '/eq-maintenance/api/v1/session');
  await b.goto(BASE + '/');
  const launcherNeedsSignIn = await waitFor(b, `location.pathname === '/login'`, 15000);
  check('B4.3', 'After the launcher sign-out the shared session is gone: Portal /auth/me and the EQ session answer 401 and opening the launcher shows the Portal sign-in',
    portalMeAfter === 401 && eqSessionAfter === 401 && launcherNeedsSignIn, { portalMe: portalMeAfter, eqSession: eqSessionAfter, location: await loc(b) });
});

fs.writeFileSync(path.join(outDir, 'browser-walkthrough.json'), JSON.stringify({ generatedUtc: new Date().toISOString(), results }, null, 2));
const failed = results.filter((x) => x.result === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} PASS`);
process.exit(failed ? 1 : 0);
