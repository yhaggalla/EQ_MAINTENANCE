import { describe, expect, it, vi } from 'vitest';
import { createPortalSession, PORTAL } from './portalSession';

function ok(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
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

  it('reads the access status and maps an unknown value to denied', async () => {
    const portal = createPortalSession((async () => ok({ applicationCode: 'eq-maintenance', status: 'pending', correlationId: 'c-1', revision: 2 })) as unknown as typeof fetch);
    expect(await portal.accessStatus()).toEqual({ status: 'pending', correlationId: 'c-1', errorCode: null });
    const odd = createPortalSession((async () => ok({ status: 'something-new' })) as unknown as typeof fetch);
    expect((await odd.accessStatus()).status).toBe('denied');
  });

  it('logs out with the refresh CSRF value and forgets the in-memory value', async () => {
    const calls: Array<[string, RequestInit | undefined]> = [];
    const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      if (url === PORTAL.csrf) return ok({ csrfToken: TOKEN_A });
      if (url === PORTAL.refreshCsrf) return ok({ csrfToken: TOKEN_B });
      return new Response(null, { status: 204 });
    });
    const portal = createPortalSession(fetchImpl as unknown as typeof fetch);
    await portal.getCsrf();
    await portal.logout();
    const logout = calls.find(([url]) => url === PORTAL.logout)!;
    expect(logout[1]?.method).toBe('POST');
    expect((logout[1]?.headers as Record<string, string>)['X-CICT-CSRF']).toBe(TOKEN_B);
    await portal.getCsrf();
    expect(calls.filter(([url]) => url === PORTAL.csrf)).toHaveLength(2);
  });
});
