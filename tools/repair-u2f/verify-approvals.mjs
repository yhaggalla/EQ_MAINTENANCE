import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { startEnv, writeJson } from '../p11/harness.mjs';

const evidence = path.resolve(process.argv[2] ?? 'tmp/repair-u2f-2/browser');
const portalPort = 5471, hostPort = 5472, chromePort = 9471;
assert(process.env.EQ_ARTIFACTS && process.env.EQ_WEBROOT && process.env.EQ_LOCALDB_INSTANCE === 'EqU2f2Repair', 'Set the task-owned environment explicitly.');
for (const port of [portalPort, hostPort, chromePort]) {
  const listener = net.createServer();
  await new Promise((resolve, reject) => listener.once('error', reject).listen(port, '127.0.0.1', resolve));
  await new Promise((resolve) => listener.close(resolve));
}
fs.mkdirSync(path.join(evidence, 'screens'), { recursive: true });
const results = { checks: [], cleanup: null };
const check = (name, pass, details) => {
  results.checks.push({ name, pass: !!pass, details });
  console.log(pass ? 'PASS' : 'FAIL', name);
  assert(pass, name);
};
let env;
try {
  env = await startEnv({ tag: 'U2F2Approvals', portalPort, hostPort, displaySuffix: '' });
  env.cli('seed-fixtures');
  const fleet = await env.need('eq', 'GET', '/fleet');
  const asset = fleet.groups.flatMap(group => group.items).find(item => item.code === 'QC01');
  const statusPath = `/equipment/${asset.id}/status`;
  if (asset.status.current === 'readyForOps') await env.need('eq', 'POST', statusPath, {
    status: 'isolated', reason: 'Walkthrough isolation', expectedCurrentStatusChangeId: asset.status.currentChangeId,
  }, 201);
  const b = await env.browser({ port: chromePort, width: 1440, height: 900 });
  const { signIn, waitFor, go } = env.helpers(b);
  const board = '/eq/jobs/status?q=QC01';
  const bodyHas = (text) => `document.body.innerText.includes(${JSON.stringify(text)})`;
  const screen = async (name) => {
    await b.screenshot(path.join(evidence, 'screens', `${name}.png`));
    const maxWidth = name.endsWith('-phone') ? 391 : 1441;
    const widths = await b.eval('({ layout: document.documentElement.clientWidth, content: document.documentElement.scrollWidth })');
    check(`${name} fits and has no console errors`, widths.layout <= maxWidth && widths.content <= widths.layout + 1 && b.errors().length === 0, { widths, errors: b.errors() });
  };
  const field = async (selector, value) => b.eval(`(()=>{
    const node = document.querySelector(${JSON.stringify(selector)});
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value').set.call(node, ${JSON.stringify(value)});
    node.dispatchEvent(new Event(node.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
  })()`);
  await signIn('admin', '/admin/access');
  check('Engineering assignment panel loads', await waitFor(bodyHas('Engineering hierarchy')));
  await b.eval(`document.querySelector('button[aria-label="Edit hierarchy for eqfac"]').click()`);
  check('Assignment dialog has a programmatic name', await waitFor(`document.querySelector('dialog[open][aria-labelledby]')`));
  await field('#hierarchy-assignment label:nth-of-type(1) select', 'EQ');
  await field('#hierarchy-assignment label:nth-of-type(2) select', 'sectionHead');
  await field('#hierarchy-assignment textarea', 'Assign EQ walkthrough approver');
  await b.clickText('dialog[open] button', 'Save assignment');
  check('Assignment persists via Admin UI', await waitFor(`!document.querySelector('dialog[open]') && ${bodyHas('Section Head')}`));
  await screen('hierarchy-desktop');
  await b.viewport(390, 844, true);
  await screen('hierarchy-phone');
  await b.viewport(1440, 900);

  const raise = async (reason) => {
    await signIn('eq', board);
    check(`Status board loads for ${reason}`, await waitFor(`document.querySelector('tr th a[href$="${asset.id}"]')`));
    await b.clickIn('tr', 'QC01', 'Update status');
    await b.eval(`document.querySelector('dialog[open] input[value="readyForOps"]').click()`);
    await field('dialog[open] textarea', reason);
    await b.clickText('dialog[open] button', 'Save status');
    check('Live status stays isolated and receives pending marker', await waitFor(`!document.querySelector('dialog[open]') && [...document.querySelectorAll('[data-testid="status-board"] tbody tr')].some(row => row.innerText.includes('QC01') && row.innerText.includes('Isolated') && row.innerText.includes('Awaiting approval'))`));
  };
  await raise('Desktop handover review');
  await screen('pending-status-desktop');
  await go('/approvals');
  check('Requester sees only withdraw for their own request', await waitFor(bodyHas('Desktop handover review')) &&
    await b.eval(`[...document.querySelectorAll('.approval-card button')].map(button=>button.textContent.trim()).join('|') === 'Withdraw'`));
  await signIn('fac', '/approvals');
  check('FAC user cannot see the EQ item', await waitFor(bodyHas('No requests for your decision.')) && !await b.eval(bodyHas('Desktop handover review')));
  await signIn('eqfac', '/approvals');
  check('EQ Section Head sees the pending action and count', await waitFor(bodyHas('Desktop handover review')) &&
    await b.eval(`document.querySelector('.approval-page h2 .tag')?.textContent === '1'`));
  await b.clickText('summary', 'Compare current and requested values');
  await screen('inbox-desktop');
  await b.viewport(390, 844, true);
  await screen('inbox-phone');
  await b.clickText('.approval-card button', 'Reject');
  check('Reject cannot be sent without a reason', await b.eval(`document.querySelector('dialog[open] button[type=submit]').disabled`));
  await field('#approval-decision textarea', 'Repeat inspection');
  await b.clickText('dialog[open] button', 'Reject');
  check('Rejected item leaves the inbox', await waitFor(`!document.querySelector('dialog[open]') && ${bodyHas('No requests for your decision.')}`));
  await raise('Phone handover approval');
  await signIn('eqfac', '/approvals');
  assert(await waitFor(bodyHas('Phone handover approval')));
  await b.clickText('.approval-card button', 'Approve');
  await screen('decision-phone');
  await b.clickText('dialog[open] button', 'Approve');
  assert(await waitFor(`!document.querySelector('dialog[open]') && ${bodyHas('No requests for your decision.')}`));
  await signIn('mgmt', board);
  check('Management sees committed Ready for OPS without a pending badge or write/inbox control', await waitFor(`[...document.querySelectorAll('[data-testid="status-board"] tbody tr')].some(row => row.innerText.includes('QC01') && row.innerText.includes('Ready for OPS') && !row.innerText.includes('Awaiting approval') && !row.querySelector('button'))`) &&
    await b.eval(`!document.querySelector('a[href$="/approvals"]')`));
  await screen('approved-status-phone');
} catch (error) {
  results.failure = String(error);
  throw error;
} finally {
  if (env) results.cleanup = await env.stop();
  writeJson(path.join(evidence, 'browser-checks.json'), results);
}
assert(results.cleanup?.dropped && results.cleanup?.storageRemoved, 'Dispose the task-owned database and protected store.');
