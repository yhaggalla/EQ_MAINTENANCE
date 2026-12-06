// Demo-U2: independent privacy scan of a built demo site (data files fully, app code for people's names). Usage: node tools/demo/privacy-scan.mjs <siteDir>
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
import { createPrivacy } from './privacy.mjs';
const site = process.argv[2] ?? 'tmp/demo-u2/site';
const p = createPrivacy(process.cwd());
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const res = { dataFiles: 0, codeFiles: 0, glbSkipped: 0, problems: [] };
for (const f of walk(site)) {
  if (f.endsWith('.glb')) { res.glbSkipped++; continue; }
  let t = fs.readFileSync(f); if (f.endsWith('.gz')) t = zlib.gunzipSync(t); t = t.toString('utf8');
  const code = /\.(js|css)$/.test(f);
  code ? res.codeFiles++ : res.dataFiles++;
  // App code legitimately contains URL builders and three.js data URIs; only people's names and the recorder marker are checked there.
  const probs = p.check(t).filter((x) => !code || x.startsWith('person name') || x.startsWith('recorder'));
  if (probs.length) res.problems.push([f, probs]);
}
console.log(`Demo-U2 privacy scan of ${site} (tools/demo/privacy.mjs check; source people: ${p.people.length})`);
console.log(JSON.stringify(res, null, 1));
// Review-Demo-U2 finding 1: a non-zero exit code so tools/demo/refresh.ps1 stops before anything is copied to the demo branch.
if (res.problems.length) process.exitCode = 1;
