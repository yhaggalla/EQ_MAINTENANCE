import { apiUrl } from '../app/paths';
import { ApiError, networkError, readProblem } from './errors';
import type { PortalSession } from './portalSession';

export interface ApiClientOptions {
  fetchImpl?: typeof fetch;
  /**
   * Portal session recovery (P05). Supplies the in-memory CSRF value for unsafe methods, one shared refresh after a 401 and a
   * fresh CSRF value after 403 csrf_invalid. Absent in the prototype build.
   */
  portal?: Pick<PortalSession, 'getCsrf' | 'forgetCsrf' | 'refresh'>;
  /** Called for every ApiError, for example to re-read the session after 403 feature_disabled. */
  onError?: (error: ApiError) => void;
}

export interface SendOptions {
  /** Idempotency-Key (API_CONTRACT s1.5). The same key is reused by the client's single recovery retry. */
  idempotencyKey?: string;
  approvalReason?: string;
}

export interface ApiClient {
  get<T>(path: string, signal?: AbortSignal): Promise<T>;
  /** P10: protected binary (model asset/manifest) with the same Portal recovery; revalidated through the HTTP cache by ETag (D-39). */
  getBytes(path: string, signal?: AbortSignal): Promise<ArrayBuffer>;
  send<T>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown, signal?: AbortSignal, options?: SendOptions): Promise<T>;
  /** P08: multipart POST (work evidence). The browser sets the boundary; CSRF, Idempotency-Key and recovery as for send. */
  upload<T>(path: string, form: FormData, signal?: AbortSignal, options?: SendOptions): Promise<T>;
}

/**
 * The only place that performs HTTP to the EQ API. Same-origin cookies, AbortSignal on every request, problem-details mapping.
 * It never sends credentials in a URL or header of its own: authentication is the HttpOnly Portal cookie, and the CSRF value
 * lives in memory only. A request is retried at most once: after one shared Portal refresh (401), or with a fresh CSRF value
 * (403 with X-CICT-CSRF-Invalid). Both rejections happen before any endpoint runs, so a retry cannot duplicate a write.
 */
export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  const doFetch = options.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const portal = options.portal;
  // Bounded per-client cache for explicit conditional dashboard reads. Never bypasses server authorization.
  const conditional = new Map<string, { etag: string; value: unknown }>();

  async function request<T>(method: string, path: string, body: unknown, signal: AbortSignal | undefined, allowRecovery: boolean, sendOptions?: SendOptions, bytes = false): Promise<T> {
    const headers: Record<string, string> = { Accept: bytes ? '*/*' : 'application/json' };
    const cached = method === 'GET' && /^\/fac\/dashboard(?:\?|$)/.test(path) ? conditional.get(path) : undefined;
    if (cached) headers['If-None-Match'] = cached.etag;
    if (sendOptions?.idempotencyKey) headers['Idempotency-Key'] = sendOptions.idempotencyKey;
    if (sendOptions?.approvalReason) headers['X-Eq-Approval-Reason'] = encodeURIComponent(sendOptions.approvalReason);
    const unsafe = method !== 'GET';
    let csrf: string | null = null;
    const multipart = body instanceof FormData;
    if (unsafe) {
      if (!multipart) headers['Content-Type'] = 'application/json';
      if (portal) {
        try {
          csrf = await portal.getCsrf();
        } catch {
          csrf = null; // no Portal session: the server answers 401 and the shell shows the sign-in state
        }
        if (csrf) headers['X-CICT-CSRF'] = csrf;
      }
    }
    let response: Response;
    try {
      response = await doFetch(apiUrl(path), {
        method,
        headers,
        credentials: 'same-origin',
        cache: bytes ? 'no-cache' : 'no-store',
        signal: signal ?? null,
        body: unsafe && body !== undefined ? (multipart ? body : JSON.stringify(body)) : null,
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') throw e;
      const err = networkError();
      options.onError?.(err);
      throw err;
    }

    if (allowRecovery && portal && response.status === 401) {
      let recovered = true;
      try {
        await portal.refresh();
      } catch {
        recovered = false; // the refresh session has ended too: keep the EQ 401
      }
      if (recovered) return request<T>(method, path, body, signal, false, sendOptions, bytes);
    }
    if (allowRecovery && portal && response.status === 403 && response.headers.get('X-CICT-CSRF-Invalid') === 'true') {
      portal.forgetCsrf(csrf);
      return request<T>(method, path, body, signal, false, sendOptions, bytes);
    }

    if (response.status === 304 && cached) return cached.value as T;
    if (!response.ok) {
      const err = await readProblem(response);
      options.onError?.(err);
      throw err;
    }
    if (response.status === 204) return undefined as T;
    if (bytes) return (await response.arrayBuffer()) as T;
    if (!(response.headers.get('content-type') ?? '').includes('json')) {
      const err = new ApiError(response.status, 'unexpected_response', 'The server returned an unexpected response.');
      options.onError?.(err);
      throw err;
    }
    const value = (await response.json()) as T;
    if (unsafe) conditional.clear();
    const etag = response.headers.get('ETag');
    if (!unsafe && /^\/fac\/dashboard(?:\?|$)/.test(path) && etag && !signal?.aborted) {
      if (conditional.size >= 8) conditional.delete(conditional.keys().next().value!);
      conditional.set(path, { etag, value });
    }
    return value;
  }

  return {
    get: (path, signal) => request('GET', path, undefined, signal, true),
    getBytes: (path, signal) => request<ArrayBuffer>('GET', path, undefined, signal, true, undefined, true),
    send: (method, path, body, signal, sendOpts) => request(method, path, body, signal, true, sendOpts),
    upload: (path, form, signal, sendOpts) => request('POST', path, form, signal, true, sendOpts),
  };
}
