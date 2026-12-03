import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startEnv } from './harness.mjs';

assert(process.env.EQ_ARTIFACTS && process.env.EQ_WEBROOT && /^EqU2x(?:2)?U[\w.-]+$/.test(process.env.EQ_LOCALDB_INSTANCE ?? ''), 'Use isolated outputs and a task-owned EqU2xU or EqU2x2U LocalDB instance.');
process.env.EQ_CHROME_LOCAL_ONLY = '1';
const output = process.argv[2];
if (output) fs.mkdirSync(output, { recursive: true });

const env = await startEnv({ tag: 'U2xApproval', portalPort: 6973, hostPort: 6974, displaySuffix: '' });
try {
  env.cli('seed-fixtures');
  env.cli('seed-demo');
  const fleet = await env.need('eq', 'GET', '/fleet');
  const equipment = fleet.groups.flatMap(group => group.items).find(item => item.code === 'QC01');
  const register = `/spare-parts?equipmentId=${equipment.id}`;
  const part = (await env.need('eq', 'GET', register)).rows.find(row => /rear catenary wheel bearing 1\b/i.test(row.position.displayName) && row.replacedOn);
  assert(part && !part.currentInstallationId, 'Use the QC01 workbook item without a physical installation.');
  const rowSelector = `tr[data-pos="${part.position.id}"]`;
  const route = `/eq/jobs/spare-parts?equipment=${equipment.id}&q=${encodeURIComponent(part.position.displayName)}`;
  const browser = await env.browser({ port: 9673, width: 1440, height: 960 });
  const { signIn, waitFor } = env.helpers(browser);
  const screenshot = async name => { if (output) await browser.screenshot(path.join(output, `${name}-1440.png`)); };
  const element = selector => `document.querySelector(${JSON.stringify(selector)})`;
  const click = selector => browser.eval(`${element(selector)}.click()`);
  const button = text => `[...document.querySelectorAll('dialog[open] button')].find(button => button.textContent.trim() === ${JSON.stringify(text)})`;
  const choose = label => browser.eval(`[...document.querySelectorAll('dialog[open] fieldset label')].find(option => option.textContent.trim() === ${JSON.stringify(label)}).querySelector('input').click()`);
  const fill = (selector, value) => browser.eval(`(() => {
    const input = ${element(selector)};
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  const openDialog = async user => {
    await signIn(user, route);
    const update = `${rowSelector} button[title^="Update condition"]`;
    assert(await waitFor(element(update), 45000));
    await click(update);
    assert(await waitFor(element('dialog[open] fieldset')));
  };

  await openDialog('admin');
  assert.deepEqual(await browser.eval("[...document.querySelectorAll('dialog[open] fieldset label')].map(label => label.textContent.trim())"),
    ['Record replacement', 'Change next replacement', 'Edit current data', 'Edit remarks only', 'Void latest entry (Admin)']);
  await choose('Edit current data');
  assert.equal(await browser.eval(`${element('dialog[open] input[type=date]')}.value`), part.replacedOn);
  await screenshot('condition-actions');

  await openDialog('eq');
  await choose('Change next replacement');
  await fill('dialog[open] input[type=date]', '2090-12-03');
  await fill('dialog[open] input[maxlength="500"]', 'Verified service window for this workbook item');
  assert(await waitFor(`${button('Send for approval')} && !${button('Send for approval')}.disabled`));
  await browser.eval(`${button('Send for approval')}.click()`);
  assert(await waitFor(`!document.querySelector('dialog[open]') && ${element(`${rowSelector} .approval-badge`)}?.textContent === 'Awaiting approval'`, 45000));
  const read = async () => (await env.need('eq', 'GET', `${register}&positionId=${part.position.id}`)).rows[0];
  assert.equal((await read()).nextPredictedReplacement, part.nextPredictedReplacement);
  await screenshot('awaiting-approval');

  await signIn('admin', '/approvals');
  const entry = `Array.from(document.querySelectorAll('article.approval-card')).find(card => card.textContent.includes('Verified service window for this workbook item'))`;
  assert(await waitFor(`${entry}?.querySelector('dd')?.textContent.includes('→')`, 45000));
  await browser.eval(`${entry}.scrollIntoView({ block: 'center' })`);
  await screenshot('approvals-inbox');
  await browser.eval(`Array.from(${entry}.querySelectorAll('button')).find(button => button.textContent.trim() === 'Approve').click()`);
  assert(await waitFor(button('Approve')));
  await browser.eval(`${button('Approve')}.click()`);
  assert(await waitFor(`!document.querySelector('dialog[open]') && !(${entry})`, 45000));
  const applied = await read();
  assert.equal(applied.nextPredictedReplacement, '2090-12-03');
  assert.equal(applied.predictionSource, 'manual');
  console.log('PASS: workbook dialog and current data; EQ request, badge and unchanged live date; Admin inbox comparison and approved fixed date.');
} finally {
  const removed = await env.stop();
  assert(removed.dropped && removed.storageRemoved);
}
