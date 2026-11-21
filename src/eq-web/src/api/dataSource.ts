import type { Session } from './types';
import { createApiClient, type ApiClient } from './client';
import type { PortalSession } from './portalSession';

/**
 * Data-client boundary. Screens depend on this interface only. The production entry wires the HTTP implementation below;
 * the prototype build (separate entry) wires a labelled synthetic implementation. Later phases add methods per feature.
 */
export interface EqDataSource {
  getSession(signal?: AbortSignal): Promise<Session>;
  /** Portal session state, sign-out and access status (P05). Absent in the prototype build. */
  portal?: Pick<PortalSession, 'accessStatus' | 'logout'>;
}

export function createHttpDataSource(client: ApiClient = createApiClient(), portal?: PortalSession): EqDataSource {
  return {
    getSession: (signal) => client.get<Session>('/session', signal),
    ...(portal ? { portal } : {}),
  };
}
