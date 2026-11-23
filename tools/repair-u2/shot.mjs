// Repair-U2: one screenshot from a running capture-app --keep environment. Usage:
// node tools/repair-u2/shot.mjs <origin> <user> <route> <file> [width] [height] [waitMs] [evalBeforeShot]
import { launch } from '../p03/cdp.mjs';
const [origin, user, route, file, w = '1440', h = '900', waitMs = '2500', pre = ''] = process.argv.slice(2);
const b = await launch({ port: 9380 + Math.floor(Math.random() * 15), gpu: 'swiftshader' });
try {
  await b.viewport(Number(w), Number(h));
  await b.goto(`${origin}/harness/sign-in?user=${user}&to=${encodeURIComponent('/eq-maintenance' + route)}`);
  await b.wait(Number(waitMs));
  if (pre) { console.log('pre:', JSON.stringify(await b.eval(pre))); await b.wait(800); }
  await b.screenshot(file);
  const errs = b.errors(); if (errs.length) console.log('console errors:', errs.slice(0, 5).join(' | '));
  console.log('shot', file);
} finally { await b.close(); }
