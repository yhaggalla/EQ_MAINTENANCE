import type { Session } from './types';
import { createApiClient, type ApiClient } from './client';
import type { PortalSession } from './portalSession';

/** Admin configuration API (API_CONTRACT s4.12-s4.21). Every call is re-authorized by the server; hidden buttons are not authorization. */
export interface AdminClient {
  get<T>(path: string, signal?: AbortSignal): Promise<T>;
  /** POST commands carry a fresh Idempotency-Key; PUT updates carry the record version in the body. */
  command<T>(method: 'POST' | 'PUT', path: string, body: unknown): Promise<T>;
}

/**
 * Data-client boundary. Screens depend on this interface only. The production entry wires the HTTP implementation below;
 * the prototype build (separate entry) wires a labelled synthetic implementation. Later phases add methods per feature.
 */
export interface EqDataSource {
  getSession(signal?: AbortSignal): Promise<Session>;
  /** Portal session state, sign-out and access status (P05). Absent in the prototype build. */
  portal?: Pick<PortalSession, 'accessStatus' | 'logout'>;
  /** Admin configuration (P06). Absent in the prototype build. */
  admin?: AdminClient;
}

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

export function createAdminClient(client: ApiClient): AdminClient {
  return {
    get: (path, signal) => client.get(path, signal),
    command: (method, path, body) =>
      client.send(method, path, body, undefined, method === 'POST' || path === '/admin/access' ? { idempotencyKey: newIdempotencyKey() } : undefined),
  };
}

export function createHttpDataSource(client: ApiClient = createApiClient(), portal?: PortalSession): EqDataSource {
  return {
    getSession: (signal) => client.get<Session>('/session', signal),
    admin: createAdminClient(client),
    ...(portal ? { portal } : {}),
  };
}
