// Browser checks for value adjustments from EQ Jobs. Use a fresh prototype server.
import assert from 'node:assert/strict';
import { launch } from '../p03/cdp.mjs';

const base = process.argv[2] || 'http://127.0.0.1:5312/index.html';
const output = process.argv[3];
const b = await launch({ port: 9458 });
const ev = (expression) => b.eval(expression);
const fk = (key) => `[data-fk="${key}"]`;
const click = (key) => b.click(fk(key));
const fill = (key, value) => b.setValue(fk(key), value);
const go = (role, route) => b.goto(`${base}?role=${role}#${route}`);
const search = () => fill('tech-search', 'rail gauge');

try {
  await b.viewport(1500, 920);
  await go('eqTeam', '/eq/jobs/spare-parts');
  await click('jp-technical');
  assert.match(await ev('location.hash'), /\/eq\/jobs\/technical/);
  const fullCount = await ev(`document.querySelectorAll('.eqjobs-page tr[data-param]').length`);
  await search();
  assert.ok(await ev(`document.querySelectorAll('.eqjobs-page tr[data-param]').length`) < fullCount);

  await click('spec-val-rail-gauge');
  assert.equal(await ev(`document.querySelector('#pv-value').value`), '30');
  await fill('pv-value', 'unknown');
  await click('submit');
  assert.equal(await ev(`!!document.querySelector('#pv-value-err') && !!document.querySelector('#pv-reason-err')`), true);
  await fill('pv-value', '30.1');
  await fill('pv-source', 'Synthetic survey A');
  await fill('pv-reason', 'Record surveyed value');
  await click('submit');
  assert.equal(await ev(`EQ.state.D.resolved['rail-gauge'].by === EQ.user().id && EQ.state.D.audit[0].action === 'parameter.value'`), true);
  assert.match(await ev(`document.querySelector('tr[data-param="rail-gauge"]').textContent`), /Recorded value: 30.1 m/);
  assert.equal(await ev(`EQ.paramDef('rail-gauge').observations[0].value`), 30);
  assert.equal(await ev(`EQ.api.updateTechnicalValue('rail-gauge', { value: '32', reason: 'Stale form', previous: null }).code`), 'version_conflict');
  assert.equal(await ev(`EQ.api.updateTechnicalValue('gantry-speed', { value: '46', reason: 'Test' }).code`), 'source_conflict');
  console.log('PASS EQ Team update, validation, source preservation, stale form and conflict guard');

  await ev(`EQ.setPersona('admin'); EQ.nav('/eq/jobs/technical', {})`);
  await click('spec-val-rail-gauge');
  assert.equal(await ev(`document.querySelector('#pv-value').value`), '30.1');
  await fill('pv-value', '30.2');
  await fill('pv-reason', 'Review updated survey');
  await click('submit');
  assert.equal(await ev(`EQ.state.D.resolved['rail-gauge'].by === EQ.user().id && EQ.state.D.paramHistory['rail-gauge'][0].value === '30.1'`), true);
  if (output) await b.screenshot(output);
  await ev(`EQ.nav('/eq/equipment/eq-qc-demo-01', { panel: 'technical' })`);
  for (let i = 0; i < 60; i++) {
    if (await ev(`document.querySelector('#tabpanel')?.textContent.includes('Recorded value: 30.2 m')`)) break;
    await b.wait(200);
  }
  assert.match(await ev(`document.querySelector('#tabpanel').textContent`), /Recorded value: 30.2 m/);
  console.log('PASS Admin update, previous value history and shared crane Technical panel');

  await b.viewport(375, 812, true);
  for (const role of ['management', 'facTeam']) {
    await go(role, '/eq/jobs/technical');
    assert.equal(await ev(`!!document.querySelector('[data-fk=tech-search]')`), true);
    assert.equal(await ev(`!!document.querySelector('[data-fk=spec-val-rail-gauge]')`), false);
    assert.equal(await ev(`EQ.api.updateTechnicalValue('rail-gauge', { value: '32', reason: 'Read-only test', previous: null }).status`), 403);
    assert.equal(await ev(`document.documentElement.scrollWidth <= innerWidth`), true);
  }
  assert.deepEqual(b.errors(), []);
  console.log('PASS Management and FAC Team read-only, phone layout and clean browser console');
} finally {
  await b.close();
}
