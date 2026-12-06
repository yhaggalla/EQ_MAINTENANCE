// Fails when a production host build contains prototype code (D-21) or anything that points outside the base path.
// Usage: node scripts/check-bundle.mjs [distDir]   (default: ../Cict.EqMaintenance.Api/wwwroot)
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const dist = resolve(process.argv[2] ?? '../Cict.EqMaintenance.Api/wwwroot');
const forbidden = [
  { re: /Prototype - synthetic data/, why: 'prototype banner text' },
  { re: /prototype\.user/, why: 'prototype fixture user' },
  // Demo-U2 (D-581): the static demo's banner, read-only message and snapshot folder belong to the prototype build only.
  { re: /Demo - data as of|Demo: changes are not saved|demo-data\//, why: 'demo build code' },
  { re: /zmms\.lk/i, why: 'withdrawn CMMS host' },
  { re: /src=["']https?:\/\//i, why: 'external script or image source' },
  { re: /href=["']https?:\/\/(?!www\.w3\.org)/i, why: 'external link/stylesheet in the shell' },
];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

let failures = 0;
let files = 0;
for (const file of walk(dist)) {
  if (!/\.(js|css|html|svg)$/.test(file)) continue;
  files++;
  const text = readFileSync(file, 'utf8');
  for (const { re, why } of forbidden) {
    if (re.test(text)) {
      failures++;
      console.error(`FAIL ${file}: ${why}`);
    }
  }
}
const index = readFileSync(join(dist, 'index.html'), 'utf8');
if (!index.includes('/eq-maintenance/assets/')) {
  failures++;
  console.error('FAIL index.html does not reference /eq-maintenance/assets/');
}
if (/<script(?![^>]*\bsrc=)[^>]*>[^<]/i.test(index)) {
  failures++;
  console.error('FAIL index.html contains an inline script (blocked by the CSP)');
}
console.log(`check-bundle: ${files} files scanned in ${dist}, ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
