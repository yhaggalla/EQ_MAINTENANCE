// Repair-U2: signs in to a running capture-app --keep environment as a synthetic user and sends one API request (debug aid).
// Usage: node tools/repair-u2/api-probe.mjs <origin> <user> <METHOD> <path> [jsonBody]
const [origin, user, method, p, body] = process.argv.slice(2);
const r1 = await fetch(`${origin}/harness/sign-in?user=${user}&to=/eq-maintenance/`, { redirect: 'manual' });
const cookies = r1.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const csrf = (await (await fetch(`${origin}/auth/csrf`, { headers: { cookie: cookies } })).json()).csrfToken;
const r = await fetch(`${origin}/eq-maintenance/api/v1${p}`, { method, headers: { cookie: cookies, origin, 'X-CICT-CSRF': csrf, 'Idempotency-Key': crypto.randomUUID(), ...(body ? { 'content-type': 'application/json' } : {}) }, body });
const text = await r.text();
console.log(r.status, text.slice(0, Number(process.env.PROBE_MAX ?? 1500)));
