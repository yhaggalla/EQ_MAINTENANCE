import { useMemo, type ReactNode } from 'react';
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createBrowserRouter, type RouteObject } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { ApiError } from '../api/errors';
import type { EqDataSource } from '../api/dataSource';
import { DataSourceContext } from './DataSourceContext';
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
    defaultOptions: { queries: { refetchOnWindowFocus: false } },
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
    <DataSourceContext.Provider value={dataSource}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </DataSourceContext.Provider>
  );
}
