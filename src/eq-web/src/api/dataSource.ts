import type { Session } from './types';
import { createApiClient, type ApiClient } from './client';
import type { PortalSession } from './portalSession';

/** Admin configuration API (API_CONTRACT s4.12-s4.21). Every call is re-authorized by the server; hidden buttons are not authorization. */
export interface AdminClient {
  get<T>(path: string, signal?: AbortSignal): Promise<T>;
  /** P10: protected model files through the same client (Portal 401 recovery, ETag revalidation). */
  getBytes?(path: string, signal?: AbortSignal): Promise<ArrayBuffer>;
  /**
   * POST commands carry an Idempotency-Key (fresh unless the caller passes the key of a dialog, so a resubmission replays the
   * stored response); PUT updates carry the record version in the body.
   */
  command<T>(method: 'POST' | 'PUT', path: string, body: unknown, idempotencyKey?: string, approvalReason?: string): Promise<T>;
  /** P08: multipart upload (work evidence) with an Idempotency-Key (the dialog's key, so a resubmission replays). */
  upload?<T>(path: string, form: FormData, idempotencyKey: string): Promise<T>;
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
  /** EQ work: special jobs, manual status, spare-part register (P07). Same shape; absent in the prototype build. */
  work?: AdminClient;
}

/** v4 UUID. crypto.randomUUID exists only in secure contexts (https or localhost); the Portal LAN preview is plain http
 *  (Repair-U2q review), so fall back to getRandomValues, which works everywhere. */
export function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === 'function' && globalThis.isSecureContext !== false) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40; b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function createAdminClient(client: ApiClient): AdminClient {
  return {
    get: (path, signal) => client.get(path, signal),
    getBytes: (path, signal) => client.getBytes(path, signal),
    command: (method, path, body, idempotencyKey, approvalReason) =>
      client.send(method, path, body, undefined, {
        idempotencyKey: method === 'POST' || path === '/admin/access' ? idempotencyKey ?? newIdempotencyKey() : undefined, approvalReason,
      }),
    upload: (path, form, idempotencyKey) => client.upload(path, form, undefined, { idempotencyKey }),
  };
}

export function createHttpDataSource(client: ApiClient = createApiClient(), portal?: PortalSession): EqDataSource {
  return {
    getSession: (signal) => client.get<Session>('/session', signal),
    admin: createAdminClient(client),
    work: createAdminClient(client),
    ...(portal ? { portal } : {}),
  };
}
