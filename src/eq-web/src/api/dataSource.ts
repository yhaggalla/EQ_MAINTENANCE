import type { Session } from './types';
import { createApiClient, type ApiClient } from './client';

/**
 * Data-client boundary. Screens depend on this interface only. The production entry wires the HTTP implementation below;
 * the prototype build (separate entry) wires a labelled synthetic implementation. Later phases add methods per feature.
 */
export interface EqDataSource {
  getSession(signal?: AbortSignal): Promise<Session>;
}

export function createHttpDataSource(client: ApiClient = createApiClient()): EqDataSource {
  return {
    getSession: (signal) => client.get<Session>('/session', signal),
  };
}
