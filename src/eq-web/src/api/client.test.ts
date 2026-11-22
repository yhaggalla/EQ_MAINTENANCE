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

  it('sends the in-memory CSRF value on unsafe methods only', async () => {
    const fetchImpl = vi.fn(async () => new Response(null, { status: 204 }));
    const portal = { getCsrf: vi.fn(async () => 'tok'), forgetCsrf: vi.fn(), refresh: vi.fn(async () => undefined) };
    const client = createApiClient({ fetchImpl: fetchImpl as unknown as typeof fetch, portal });
    await client.send('POST', '/x', { a: 1 });
    const headers = (fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].headers as Record<string, string>;
    expect(headers['X-CICT-CSRF']).toBe('tok');
    await client.get('/session').catch(() => undefined);
    const getHeaders = (fetchImpl.mock.calls[1] as unknown as [string, RequestInit])[1].headers as Record<string, string>;
    expect(getHeaders['X-CICT-CSRF']).toBeUndefined();
    expect(portal.getCsrf).toHaveBeenCalledTimes(1);
  });

  it('refreshes the Portal session once after a 401 and retries the request once', async () => {
    const responses = [json(401, { code: 'unauthenticated' }), json(200, { ok: 1 }, 'application/json')];
    const fetchImpl = vi.fn(async () => responses.shift()!);
    const portal = { getCsrf: vi.fn(async () => 'tok'), forgetCsrf: vi.fn(), refresh: vi.fn(async () => undefined) };
    const client = createApiClient({ fetchImpl: fetchImpl as unknown as typeof fetch, portal });
    await expect(client.get('/session')).resolves.toEqual({ ok: 1 });
    expect(portal.refresh).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('keeps the EQ 401 when the Portal refresh session has ended, and never loops', async () => {
    const fetchImpl = vi.fn(async () => json(401, { code: 'unauthenticated', correlationId: 'c-401' }));
    const portal = { getCsrf: vi.fn(async () => 'tok'), forgetCsrf: vi.fn(), refresh: vi.fn(async () => { throw new Error('refresh refused'); }) };
    const client = createApiClient({ fetchImpl: fetchImpl as unknown as typeof fetch, portal });
    const error = (await client.get('/session').catch((e: unknown) => e)) as ApiError;
    expect([error.status, error.code, error.correlationId]).toEqual([401, 'unauthenticated', 'c-401']);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(portal.refresh).toHaveBeenCalledTimes(1);
  });

  it('a second 401 after a successful refresh is final (one retry only)', async () => {
    const fetchImpl = vi.fn(async () => json(401, { code: 'unauthenticated' }));
    const portal = { getCsrf: vi.fn(async () => 'tok'), forgetCsrf: vi.fn(), refresh: vi.fn(async () => undefined) };
    const client = createApiClient({ fetchImpl: fetchImpl as unknown as typeof fetch, portal });
    const error = (await client.get('/session').catch((e: unknown) => e)) as ApiError;
    expect(error.status).toBe(401);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(portal.refresh).toHaveBeenCalledTimes(1);
  });

  it('fetches a fresh CSRF value after 403 csrf_invalid and retries once, but not after other 403 answers', async () => {
    const csrfInvalid = () => new Response(JSON.stringify({ code: 'csrf_invalid' }), { status: 403, headers: { 'content-type': 'application/problem+json', 'X-CICT-CSRF-Invalid': 'true' } });
    const responses = [csrfInvalid(), new Response(null, { status: 204 })];
    const fetchImpl = vi.fn(async () => responses.shift()!);
    let value = 'old';
    const portal = { getCsrf: vi.fn(async () => value), forgetCsrf: vi.fn(() => { value = 'new'; }), refresh: vi.fn(async () => undefined) };
    const client = createApiClient({ fetchImpl: fetchImpl as unknown as typeof fetch, portal });
    await client.send('POST', '/x', {});
    expect(portal.forgetCsrf).toHaveBeenCalledWith('old');
    const second = (fetchImpl.mock.calls[1] as unknown as [string, RequestInit])[1].headers as Record<string, string>;
    expect(second['X-CICT-CSRF']).toBe('new');

    const forbidden = vi.fn(async () => json(403, { code: 'forbidden_role' }));
    const strict = createApiClient({ fetchImpl: forbidden as unknown as typeof fetch, portal });
    const error = (await strict.send('POST', '/x', {}).catch((e: unknown) => e)) as ApiError;
    expect(error.code).toBe('forbidden_role');
    expect(forbidden).toHaveBeenCalledTimes(1);
  });
  it('P10: reads protected model bytes with HTTP-cache revalidation and one Portal refresh after 401', async () => {
    const glb = new Uint8Array([0x67, 0x6c, 0x54, 0x46]);
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json(401, { code: 'unauthenticated' }))
      .mockResolvedValueOnce(new Response(glb, { status: 200, headers: { 'content-type': 'model/gltf-binary' } }));
    const portal = { getCsrf: vi.fn(async () => 'csrf'), forgetCsrf: vi.fn(), refresh: vi.fn(async () => undefined) };
    const client = createApiClient({ fetchImpl: fetchImpl as unknown as typeof fetch, portal });
    const bytes = await client.getBytes('/scene-model-versions/v1/asset');
    expect(new Uint8Array(bytes)).toEqual(glb);
    expect(portal.refresh).toHaveBeenCalledOnce();
    const init = fetchImpl.mock.calls[1]![1] as RequestInit;
    expect(init.cache).toBe('no-cache');
    expect(init.credentials).toBe('same-origin');
    expect((init.headers as Record<string, string>).Accept).toBe('*/*');
  });
});
