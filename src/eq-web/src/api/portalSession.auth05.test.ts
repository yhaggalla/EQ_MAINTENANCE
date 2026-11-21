import { describe, expect, it, vi } from 'vitest';
import { createPortalSession, PORTAL } from './portalSession';

const reply = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });

describe('AUTH05 cookie absence evidence', () => {
  it('does not infer cookie absence from Identity signed-out at absolute session expiry', async () => {
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => url === PORTAL.refreshCsrf
      ? reply(401) : reply(200, { status: 'signed-out' }));
    await expect(createPortalSession(fetchImpl).logout()).rejects.toMatchObject({ reason: 'unconfirmed' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('stays unconfirmed while the access cookie outlives the absolute deadline, then confirms once Identity observes no cookies', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(reply(401, { cookiesAbsent: false }))
      .mockResolvedValueOnce(reply(401, { cookiesAbsent: true }));
    const portal = createPortalSession(fetchImpl);
    await expect(portal.logout()).rejects.toMatchObject({ name: 'PortalSignOutError', reason: 'unconfirmed', status: 401 });
    await expect(portal.logout()).resolves.toBe('no-session');
    expect(fetchImpl.mock.calls.map(([url]) => url)).toEqual([PORTAL.refreshCsrf, PORTAL.refreshCsrf]);
  });

  it('accepts explicit server evidence that both browser cookies are absent', async () => {
    const fetchImpl = vi.fn(async () => reply(401, { cookiesAbsent: true }));
    await expect(createPortalSession(fetchImpl).logout()).resolves.toBe('no-session');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it.each([false, 'true', null, 1])('rejects non-true cookie absence evidence (%s)', async (cookiesAbsent) => {
    const fetchImpl = vi.fn(async () => reply(401, { cookiesAbsent }));
    await expect(createPortalSession(fetchImpl).logout()).rejects.toMatchObject({ reason: 'unconfirmed' });
  });

  it.each(['redirect', 'malformed', 'wrong-status'])('rejects %s cookie absence evidence', async (kind) => {
    const fetchImpl = vi.fn(async () => {
      const response = kind === 'malformed' ? new Response('<html>not JSON</html>', { status: 401 })
        : reply(kind === 'wrong-status' ? 201 : 401, { cookiesAbsent: true });
      if (kind === 'redirect') Object.defineProperty(response, 'redirected', { value: true });
      return response;
    });
    await expect(createPortalSession(fetchImpl).logout()).rejects.toMatchObject({ name: 'PortalSignOutError' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
