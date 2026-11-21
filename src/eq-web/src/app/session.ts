import { useQuery } from '@tanstack/react-query';
import { ApiError } from '../api/errors';
import { useDataSource } from './DataSourceContext';

export const SESSION_KEY = ['session'] as const;
const SESSION_REFRESH_MS = 60_000; // DATA_CONTRACT s14.5: Access-matrix changes reach the UI within 60 seconds

/** GET /session, re-read every 60 seconds and after any 403 feature_disabled (invalidated by the query-client error hook). */
export function useSession() {
  const ds = useDataSource();
  return useQuery({
    queryKey: SESSION_KEY,
    queryFn: ({ signal }) => ds.getSession(signal),
    refetchInterval: SESSION_REFRESH_MS,
    staleTime: 30_000,
    retry: (count, error) => !(error instanceof ApiError && (error.status === 401 || error.status === 403)) && count < 1,
  });
}
