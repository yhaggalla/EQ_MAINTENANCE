// Repair-U2: runs seedShowcase against an already running capture-app --keep environment (debug aid; synthetic data only).
// Usage: node tools/repair-u2/live-seed.mjs <origin> <u2-env.json>
import fs from 'node:fs';
import { seedShowcase } from './showcase.mjs';
const [origin, stateFile] = process.argv.slice(2);
const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
const sessions = {};
async function session(user) {
  if (sessions[user]) return sessions[user];
  const r1 = await fetch(`${origin}/harness/sign-in?user=${user}&to=/eq-maintenance/`, { redirect: 'manual' });
  const cookie = r1.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const csrf = (await (await fetch(`${origin}/auth/csrf`, { headers: { cookie } })).json()).csrfToken;
  return (sessions[user] = { cookie, csrf });
}
const env = {
  async api(user, method, p, body) {
    const s = await session(user);
    const r = await fetch(`${origin}/eq-maintenance/api/v1${p}`, { method, headers: { cookie: s.cookie, origin, 'X-CICT-CSRF': s.csrf, 'Idempotency-Key': crypto.randomUUID(), ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text(); let parsed = null; try { parsed = JSON.parse(text); } catch { /* not json */ }
    return { status: r.status, body: parsed };
  },
  async need(user, method, p, body, status = 200) { const r = await env.api(user, method, p, body); if (r.status !== status) throw new Error(`${method} ${p} -> ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`); return r.body; },
};
const byCode = Object.fromEntries(Object.entries(state.byCode).map(([k, id]) => [k, { id, code: k }]));
const out = await seedShowcase(env, byCode);
console.log('spare parts', out.spareParts, 'jobs', out.jobs.length, out.firstError ?? '');
