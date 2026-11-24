// U2 parity review follow-up probes on the U1 prototype (read-only, task port 5391): phone Details drawer Escape with focus on the
// opener, ticker behaviour on Pause, ticker link accessible name. Output: <outDir>/proto-probes2.json
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { launch } from '../../tools/p03/cdp.mjs';

const [outDir = 'docs/evidence/U2-parity-review/screens'] = process.argv.slice(2);
const server = spawn(process.execPath, ['artifacts/prototypes/p02-ui/serve.mjs', '5391'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(800);
const base = 'http://127.0.0.1:5391/index.html';
const P = {};
const b = await launch({ port: 9391, gpu: 'swiftshader' });
try {
  await b.viewport(390, 844, true); await b.goto(base + '?role=eqTeam#/eq/equipment/eq-qc-demo-01'); await sleep(5000);
  await b.eval("document.querySelector('[data-fk=open-panel]').focus()"); await b.key('Enter'); await sleep(500);
  P.drawerAfterOpen = await b.eval("({open:!!document.querySelector('.side-panel.open'),focus:(document.activeElement.getAttribute('data-fk')||document.activeElement.tagName)})");
  await b.key('Escape'); await sleep(400);
  P.drawerAfterEscapeFromOpener = await b.eval("({open:!!document.querySelector('.side-panel.open'),focus:(document.activeElement.getAttribute('data-fk')||document.activeElement.tagName)})");
  await b.viewport(1440, 900); await b.goto(base + '?role=management#/fac/dashboard'); await sleep(3000);
  const before = await b.eval("getComputedStyle(document.querySelector('.tick-track')).transform");
  await b.clickText('button', 'Pause'); await sleep(400);
  P.tickerOnPause = { before, after: await b.eval("getComputedStyle(document.querySelector('.tick-track')).transform") };
  await b.send('Accessibility.enable');
  const doc = await b.send('DOM.getDocument', { depth: 0 });
  const n = await b.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '.tick-link' });
  const ax = await b.send('Accessibility.getPartialAXTree', { nodeId: n.nodeId, fetchRelatives: false });
  P.tickerLinkName = ax.nodes?.[0]?.name?.value ?? null;
} catch (e) { P.error = String(e.message).slice(0, 300); }
fs.writeFileSync(path.join(outDir, 'proto-probes2.json'), JSON.stringify(P, null, 2));
await b.close(); server.kill();
console.log(JSON.stringify(P, null, 2));
