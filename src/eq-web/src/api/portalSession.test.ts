import { describe, expect, it, vi } from 'vitest';
import { createPortalSession, PORTAL, PortalRequestError, PortalSignOutError } from './portalSession';

function ok(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}

/** A Response-shaped answer the Fetch API cannot construct directly (a 204 with a body, or one reached through a redirect). */
function answer(status: number, body: unknown, redirected = false): Response {
  return { status, ok: status >= 200 && status < 300, redirected, json: async () => body } as unknown as Response;
}

const TOKEN_A = 'a'.repeat(43);
const TOKEN_B = 'b'.repeat(43);

describe('Portal session (memory-only CSRF, one shared refresh)', () => {
  it('fetches the CSRF value once and keeps it in memory, never in web storage', async () => {
    const fetchImpl = vi.fn(async () => ok({ csrfToken: TOKEN_A }));
    const portal = createPortalSession(fetchImpl as unknown as typeof fetch);
    expect(await portal.getCsrf()).toBe(TOKEN_A);
    expect(await portal.getCsrf()).toBe(TOKEN_A);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect((fetchImpl.mock.calls[0] as unknown as [string])[0]).toBe(PORTAL.csrf);
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
  });

  it('refreshes through the refresh CSRF value when the access session expired, then uses that value', async () => {
    const calls: string[] = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url === PORTAL.csrf) return new Response(null, { status: 401 });
      if (url === PORTAL.refreshCsrf) return ok({ csrfToken: TOKEN_B });
      if (url === PORTAL.refresh) {
        expect((init?.headers as Record<string, string>)['X-CICT-CSRF']).toBe(TOKEN_B);
        return new Response(null, { status: 204 });
      }
      throw new Error('unexpected ' + url);
    });
    const portal = createPortalSession(fetchImpl as unknown as typeof fetch);
    expect(await portal.getCsrf()).toBe(TOKEN_B);
    expect(calls).toEqual([`GET ${PORTAL.csrf}`, `GET ${PORTAL.refreshCsrf}`, `POST ${PORTAL.refresh}`]);
  });

  it('shares one refresh between concurrent callers and rejects when the refresh session ended', async () => {
    let refreshes = 0;
    const fetchImpl = vi.fn(async (url: string) => {
      if (url === PORTAL.refreshCsrf) return ok({ csrfToken: TOKEN_B });
      if (url === PORTAL.refresh) {
        refreshes++;
        return new Response(null, { status: 401 });
      }
      return new Response(null, { status: 404 });
    });
    const portal = createPortalSession(fetchImpl as unknown as typeof fetch);
    const results = await Promise.allSettled([portal.refresh(), portal.refresh(), portal.refresh()]);
    expect(results.every((r) => r.status === 'rejected')).toBe(true);
    expect(refreshes).toBe(1);
  });

  it('forgets only the value that failed', async () => {
    const values = [TOKEN_A, TOKEN_B];
    const fetchImpl = vi.fn(async () => ok({ csrfToken: values.shift() }));
    const portal = createPortalSession(fetchImpl as unknown as typeof fetch);
    expect(await portal.getCsrf()).toBe(TOKEN_A);
    portal.forgetCsrf('some-other-value');
    expect(await portal.getCsrf()).toBe(TOKEN_A);
    portal.forgetCsrf(TOKEN_A);
    expect(await portal.getCsrf()).toBe(TOKEN_B);
  });

  it('rejects a short or missing CSRF response', async () => {
    const portal = createPortalSession((async () => ok({ csrfToken: 'short' })) as unknown as typeof fetch);
    await expect(portal.getCsrf()).rejects.toThrow();
  });

  it('reads the access status, including denied for an application the Portal does not know (404)', async () => {
    const portal = createPortalSession((async () => ok({ applicationCode: 'eq-maintenance', status: 'pending', correlationId: 'c-1', revision: 2 })) as unknown as typeof fetch);
    expect(await portal.accessStatus()).toEqual({ status: 'pending', correlationId: 'c-1', errorCode: null });
    const unknownApp = createPortalSession((async () => new Response(JSON.stringify({ status: 'denied', correlationId: 'c-2' }), { status: 404, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch);
    expect(await unknownApp.accessStatus()).toEqual({ status: 'denied', correlationId: 'c-2', errorCode: null });
  });

  // R03 F7: a Portal failure is an unknown, usually transient state. It must never be reported as "denied" (No access).
  it.each([
    ['a 5xx answer', async () => new Response(JSON.stringify({ title: 'Identity service is not ready.' }), { status: 503, headers: { 'content-type': 'application/problem+json' } }), 503],
    ['a 5xx answer that still carries a status', async () => new Response(JSON.stringify({ status: 'denied' }), { status: 500 }), 500],
    ['a malformed body', async () => new Response('<!doctype html><title>Proxy error</title>', { status: 200, headers: { 'content-type': 'text/html' } }), 502],
    ['an unknown status value', async () => ok({ status: 'something-new' }), 502],
    ['a missing status', async () => ok({ applicationCode: 'eq-maintenance' }), 502],
    ['another 4xx', async () => new Response(JSON.stringify({ status: 'denied' }), { status: 429 }), 429],
    ['a network failure', async () => { throw new TypeError('Failed to fetch'); }, 0],
  ] as const)('reports %s from the access-status check as a PortalRequestError, not as denied', async (_name, respond, status) => {
    const portal = createPortalSession(vi.fn(respond) as unknown as typeof fetch);
    const error = await portal.accessStatus().then(() => null, (e: unknown) => e);
    expect(error).toBeInstanceOf(PortalRequestError);
    expect((error as PortalRequestError).status).toBe(status);
  });

  // R03 repeat, F7 residual: the contract (API_CONTRACT s1.2) allows exactly 200, plus 404 for `denied`. Any other success-class
  // answer is not the contract's, even when its body names a known status, so it must not select a definitive access state.
  it.each([
    ['a 201 carrying denied', async () => new Response(JSON.stringify({ status: 'denied' }), { status: 201, headers: { 'content-type': 'application/json' } })],
    ['a 202 carrying ready', async () => new Response(JSON.stringify({ status: 'ready' }), { status: 202, headers: { 'content-type': 'application/json' } })],
    ['a 203 carrying signed-out', async () => new Response(JSON.stringify({ status: 'signed-out' }), { status: 203, headers: { 'content-type': 'application/json' } })],
    ['a 204 carrying denied', async () => answer(204, { status: 'denied' })],
    ['a 206 carrying pending', async () => new Response(JSON.stringify({ status: 'pending' }), { status: 206, headers: { 'content-type': 'application/json' } })],
    ['a redirected 200 carrying ready', async () => answer(200, { status: 'ready' }, true)],
  ] as const)('reports %s from the access-status check as a PortalRequestError (502), not as a status', async (_name, respond) => {
    const portal = createPortalSession(vi.fn(respond) as unknown as typeof fetch);
    const error = await portal.accessStatus().then(() => null, (e: unknown) => e);
    expect(error).toBeInstanceOf(PortalRequestError);
    expect((error as PortalRequestError).status).toBe(502);
  });

  it('reports a 404 carrying a status other than denied as a PortalRequestError (404)', async () => {
    const portal = createPortalSession((async () => new Response(JSON.stringify({ status: 'ready' }), { status: 404 })) as unknown as typeof fetch);
    const error = await portal.accessStatus().then(() => null, (e: unknown) => e);
    expect(error).toBeInstanceOf(PortalRequestError);
    expect((error as PortalRequestError).status).toBe(404);
  });

  it('passes an aborted access-status request through as an abort', async () => {
    const portal = createPortalSession((async () => { throw new DOMException('aborted', 'AbortError'); }) as unknown as typeof fetch);
    await expect(portal.accessStatus()).rejects.toMatchObject({ name: 'AbortError' });
  });
});

// R03 F3: sign-out may report success only after the Portal confirmed the revocation (204 from POST /auth/session/logout) or
// explicitly observed both shared cookies absent (401 with cookiesAbsent: true). Everything else rejects.
describe('Portal sign-out (confirmed revocation only)', () => {
  type Reply = Response | (() => Response) | Error;
  /** Scripted Portal: each URL answers its replies in order and then repeats the last one. */
  function portalWith(script: Partial<Record<string, readonly Reply[]>>) {
    const replies = new Map(Object.entries(script).map(([url, queue]) => [url, [...(queue ?? [])]]));
    const calls: Array<[string, RequestInit | undefined]> = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      const queue = replies.get(url);
      const next = queue && queue.length > 1 ? queue.shift()! : queue?.[0];
      if (!next) throw new Error('unexpected ' + url);
      if (next instanceof Error) throw next;
      return typeof next === 'function' ? next() : next.clone();
    });
    return { portal: createPortalSession(fetchImpl as unknown as typeof fetch), calls };
  }
  const csrf = (token: string) => () => ok({ csrfToken: token });
  const noContent = () => new Response(null, { status: 204 });
  const status = (code: number) => () => new Response(code === 401 ? JSON.stringify({ title: 'Authentication failed.' }) : null, { status: code });

  it('resolves signed-out after 204, sends the refresh CSRF value and forgets the in-memory value', async () => {
    const { portal, calls } = portalWith({ [PORTAL.csrf]: [csrf(TOKEN_A)], [PORTAL.refreshCsrf]: [csrf(TOKEN_B)], [PORTAL.logout]: [noContent] });
    await portal.getCsrf();
    await expect(portal.logout()).resolves.toBe('signed-out');
    const logout = calls.find(([url]) => url === PORTAL.logout)!;
    expect(logout[1]?.method).toBe('POST');
    expect((logout[1]?.headers as Record<string, string>)['X-CICT-CSRF']).toBe(TOKEN_B);
    await portal.getCsrf();
    expect(calls.filter(([url]) => url === PORTAL.csrf)).toHaveLength(2);
  });

  it('retries once with a fresh CSRF value after 403 and succeeds on 204', async () => {
    const { portal, calls } = portalWith({ [PORTAL.refreshCsrf]: [csrf(TOKEN_A), csrf(TOKEN_B)], [PORTAL.logout]: [status(403), noContent] });
    await expect(portal.logout()).resolves.toBe('signed-out');
    const posts = calls.filter(([url]) => url === PORTAL.logout).map(([, init]) => (init?.headers as Record<string, string>)['X-CICT-CSRF']);
    expect(posts).toEqual([TOKEN_A, TOKEN_B]);
  });

  it.each([
    ['403 twice (CSRF or Origin refused before anything is cleared)', { [PORTAL.refreshCsrf]: [csrf(TOKEN_A)], [PORTAL.logout]: [status(403)] }, 'rejected', 403],
    ['a 4xx other than 403', { [PORTAL.refreshCsrf]: [csrf(TOKEN_A)], [PORTAL.logout]: [status(400)] }, 'rejected', 400],
    ['a 5xx from logout', { [PORTAL.refreshCsrf]: [csrf(TOKEN_A)], [PORTAL.logout]: [status(500)] }, 'unavailable', 500],
    ['an unexpected 200 instead of 204', { [PORTAL.refreshCsrf]: [csrf(TOKEN_A)], [PORTAL.logout]: [() => ok({})] }, 'unavailable', 200],
    ['a network failure on logout', { [PORTAL.refreshCsrf]: [csrf(TOKEN_A)], [PORTAL.logout]: [new TypeError('Failed to fetch')] }, 'network', 0],
    ['a 5xx from the CSRF fetch', { [PORTAL.refreshCsrf]: [status(503)] }, 'unavailable', 503],
    ['a malformed CSRF answer', { [PORTAL.refreshCsrf]: [() => ok({ csrfToken: 'short' })] }, 'unavailable', 500],
    ['a network failure on the CSRF fetch', { [PORTAL.refreshCsrf]: [new TypeError('Failed to fetch')] }, 'network', 0],
    ['no refresh session while the access session is still accepted', { [PORTAL.refreshCsrf]: [status(401)], [PORTAL.accessStatus]: [() => ok({ status: 'ready' })] }, 'unconfirmed', 401],
    ['no refresh session and a failed access check', { [PORTAL.refreshCsrf]: [status(401)], [PORTAL.accessStatus]: [status(502)] }, 'unconfirmed', 401],
    // R03 repeat, F7 residual: a non-contract 2xx naming signed-out does not confirm that no session exists.
    ['no refresh session and a non-contract 2xx access answer (201 carrying signed-out)', { [PORTAL.refreshCsrf]: [status(401)], [PORTAL.accessStatus]: [() => new Response(JSON.stringify({ status: 'signed-out' }), { status: 201 })] }, 'unconfirmed', 401],
  ] as const)('rejects with PortalSignOutError after %s and forgets the in-memory value', async (_name, replies, reason, code) => {
    const { portal, calls } = portalWith({ [PORTAL.csrf]: [csrf(TOKEN_A), csrf(TOKEN_B)], ...replies });
    expect(await portal.getCsrf()).toBe(TOKEN_A);
    const error = await portal.logout().then(() => null, (e: unknown) => e);
    expect(error).toBeInstanceOf(PortalSignOutError);
    expect((error as PortalSignOutError).reason).toBe(reason);
    expect((error as PortalSignOutError).status).toBe(code);
    expect(calls.filter(([url]) => url === PORTAL.logout).length).toBeLessThanOrEqual(2);
    // Access-status is deliberately not sign-out evidence, whatever it would answer (including F7's invalid response).
    expect(calls.some(([url]) => url === PORTAL.accessStatus)).toBe(false);
    expect(await portal.getCsrf()).toBe(TOKEN_B);
  });

  it('resolves no-session only on explicit absence of both cookies, without posting logout', async () => {
    const { portal, calls } = portalWith({ [PORTAL.refreshCsrf]: [() => new Response(JSON.stringify({ cookiesAbsent: true }), { status: 401 })] });
    await expect(portal.logout()).resolves.toBe('no-session');
    expect(calls.some(([url]) => url === PORTAL.logout)).toBe(false);
  });
});
