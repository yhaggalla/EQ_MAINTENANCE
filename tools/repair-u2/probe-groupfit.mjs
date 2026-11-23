// Repair-U2 probe (task-owned env only): camera framing for a workbook group selection and label hit-testing.
import fs from 'node:fs';
import { launch } from '../p03/cdp.mjs';
const [origin, out] = process.argv.slice(2);
const env = JSON.parse(fs.readFileSync('tmp/repair-u2/state/u2-env.json', 'utf8'));
const qc = env.byCode['SYN-QC01'];
const b = await launch({ port: 9397, gpu: 'swiftshader' });
await b.viewport(1920, 1080);
const ready = async () => { for (let i = 0; i < 120; i++) { if (await b.eval("document.querySelector('.unified-qc')?.dataset.qcPhase === 'ready'")) return true; await b.wait(250); } return false; };
const cam = () => b.eval("(()=>{const p=globalThis.__EQ_QC_DIAG__?.probe;return p?{camera:p.camera(),selected:p.selected().length}:null})()");
await b.goto(`${origin}/harness/sign-in?user=eq&to=${encodeURIComponent('/eq-maintenance/eq/equipment/' + qc + '?mode=technical')}`);
const r = { ready1: await ready() }; await b.wait(1200);
r.techFresh = await cam();
const h = await b.eval(`fetch('/eq-maintenance/api/v1/equipment/${qc}/hierarchy').then(r=>r.json())`);
const g = (h.workbook ?? []).find((x) => /^M House/.test(x.name));
r.group = g ? { id: g.id, name: g.name } : null;
if (g) {
  await b.goto(`${origin}/eq-maintenance/eq/equipment/${qc}?mode=technical&grp=${g.id}`); r.ready2 = await ready(); await b.wait(1500);
  r.techGroup = await cam(); await b.screenshot(out.replace(/\.json$/, '-tech-group.png'));
  await b.goto(`${origin}/eq-maintenance/eq/equipment/${qc}?grp=${g.id}`); r.ready3 = await ready(); await b.wait(1500);
  r.overallGroup = await cam(); await b.screenshot(out.replace(/\.json$/, '-overall-group.png'));
}
r.labelPointer = await b.eval("(()=>{const l=document.querySelector('.qc-label');const c=document.querySelector('.qc-labels');return {label:l?getComputedStyle(l).pointerEvents:null,layer:c?getComputedStyle(c).pointerEvents:null,cls:l?.className}})()");
fs.writeFileSync(out, JSON.stringify(r, null, 1));
await b.close();
