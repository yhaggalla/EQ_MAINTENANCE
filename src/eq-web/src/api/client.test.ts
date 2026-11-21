import { describe, expect, it, vi } from 'vitest';
import { createApiClient } from './client';
import { ApiError } from './errors';

function json(status: number, body: unknown, type = 'application/problem+json'): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': type } });
}

describe('api client', () => {
  it('calls the versioned base path with same-origin credentials and no body on GET', async () => {
    const fetchImpl = vi.fn(async () => json(200, { ok: true }, 'application/json'));
    const client = createApiClient({ fetchImpl: fetchImpl as unknown as typeof fetch });
    await client.get('/session');
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/eq-maintenance/api/v1/session');
    expect(init.credentials).toBe('same-origin');
    expect(init.body).toBeNull();
  });

  it('maps problem details to ApiError with code and correlation ID only', async () => {
    const fetchImpl = vi.fn(async () => json(403, { code: 'feature_disabled', title: 'Switched off', correlationId: 'c-1', stack: 'SECRET' }));
    const onError = vi.fn();
    const client = createApiClient({ fetchImpl: fetchImpl as unknown as typeof fetch, onError });
    const error = await client.get('/fleet').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    const api = error as ApiError;
    expect([api.status, api.code, api.correlationId, api.message]).toEqual([403, 'feature_disabled', 'c-1', 'Switched off']);
    expect(JSON.stringify(api)).not.toContain('SECRET');
    expect(onError).toHaveBeenCalledOnce();
  });

  it('treats an HTML error page as a generic error, never as data', async () => {
    const fetchImpl = vi.fn(async () => new Response('<html>proxy</html>', { status: 502, headers: { 'content-type': 'text/html' } }));
    const client = createApiClient({ fetchImpl: fetchImpl as unknown as typeof fetch });
    const error = (await client.get('/session').catch((e: unknown) => e)) as ApiError;
    expect(error.code).toBe('server_error');
    expect(error.message).not.toContain('proxy');
  });

  it('reports a network failure without leaking the cause', async () => {
    const client = createApiClient({ fetchImpl: (async () => { throw new TypeError('connect ECONNREFUSED 10.0.0.1'); }) as typeof fetch });
    const error = (await client.get('/session').catch((e: unknown) => e)) as ApiError;
    expect(error.code).toBe('network_error');
    expect(error.message).not.toContain('10.0.0.1');
  });

  it('sends the CSRF header on unsafe methods only when a token is supplied', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
    const client = createApiClient({ fetchImpl: fetchImpl as unknown as typeof fetch, getCsrfToken: () => 'tok' });
    await client.send('POST', '/x', { a: 1 });
    const headers = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>;
    expect(headers['X-CICT-CSRF']).toBe('tok');
    await client.get('/session').catch(() => undefined);
    const getHeaders = (fetchImpl.mock.calls[1] as unknown as [string, RequestInit])[1].headers as Record<string, string>;
    expect(getHeaders['X-CICT-CSRF']).toBeUndefined();
  });
});
