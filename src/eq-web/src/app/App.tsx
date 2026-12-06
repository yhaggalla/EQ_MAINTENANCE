import { useMemo, type ReactNode } from 'react';
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { ApiError } from '../api/errors';
import type { EqDataSource } from '../api/dataSource';
import { ApprovalProvider } from '../approvals/ApprovalProvider';
import { BASE_PATH } from './paths';
import { SESSION_KEY } from './session';
import { buildRoutes } from './routes';

export function createEqQueryClient(): QueryClient {
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        // A 403 feature_disabled means the Access matrix changed: re-read the session so tabs update (DATA_CONTRACT s14.5).
        if (error instanceof ApiError && error.code === 'feature_disabled') void client.invalidateQueries({ queryKey: SESSION_KEY });
      },
    }),
    // UI-15 (D-586): a 4xx answer (not found, refused) is final, so it is shown at once instead of after three retries.
    defaultOptions: { queries: { refetchOnWindowFocus: false, retry: (failures, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && failures < 3 } },
  });
  return client;
}

export function createEqRouter(routes: RouteObject[]) {
  return createBrowserRouter(routes, { basename: BASE_PATH });
}

export interface AppProps {
  dataSource: EqDataSource;
  /** Optional strip rendered above the shell (used only by the prototype build). */
  banner?: ReactNode;
}

export function App({ dataSource, banner }: AppProps) {
  const queryClient = useMemo(() => createEqQueryClient(), []);
  const router = useMemo(() => createEqRouter(buildRoutes(banner)), [banner]);
  return (
    <QueryClientProvider client={queryClient}>
      <ApprovalProvider dataSource={dataSource}>
        <RouterProvider router={router} />
      </ApprovalProvider>
    </QueryClientProvider>
  );
}
