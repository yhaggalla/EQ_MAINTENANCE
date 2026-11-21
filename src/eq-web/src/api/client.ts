import { apiUrl } from '../app/paths';
import { ApiError, networkError, readProblem } from './errors';

export interface ApiClientOptions {
  fetchImpl?: typeof fetch;
  /** Returns the in-memory CSRF token for unsafe methods (wired in P05; never stored in web storage). */
  getCsrfToken?: () => string | null;
  /** Called for every ApiError, for example to re-read the session after 403 feature_disabled. */
  onError?: (error: ApiError) => void;
}

export interface ApiClient {
  get<T>(path: string, signal?: AbortSignal): Promise<T>;
  send<T>(method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown, signal?: AbortSignal): Promise<T>;
}

/**
 * The only place that performs HTTP to the EQ API. Same-origin cookies, AbortSignal on every request, problem-details mapping.
 * It never sends credentials in a URL or header of its own: authentication is the HttpOnly Portal cookie.
 */
export function createApiClient(options: ApiClientOptions = {}): ApiClient {
  const doFetch = options.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));

  async function request<T>(method: string, path: string, body: unknown, signal?: AbortSignal): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const unsafe = method !== 'GET';
    if (unsafe) {
      headers['Content-Type'] = 'application/json';
      const csrf = options.getCsrfToken?.();
      if (csrf) headers['X-CICT-CSRF'] = csrf;
    }
    let response: Response;
    try {
      response = await doFetch(apiUrl(path), {
        method,
        headers,
        credentials: 'same-origin',
        signal: signal ?? null,
        body: unsafe && body !== undefined ? JSON.stringify(body) : null,
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') throw e;
      const err = networkError();
      options.onError?.(err);
      throw err;
    }
    if (!response.ok) {
      const err = await readProblem(response);
      options.onError?.(err);
      throw err;
    }
    if (response.status === 204) return undefined as T;
    if (!(response.headers.get('content-type') ?? '').includes('json')) {
      const err = new ApiError(response.status, 'unexpected_response', 'The server returned an unexpected response.');
      options.onError?.(err);
      throw err;
    }
    return (await response.json()) as T;
  }

  return {
    get: (path, signal) => request('GET', path, undefined, signal),
    send: (method, path, body, signal) => request(method, path, body, signal),
  };
}
