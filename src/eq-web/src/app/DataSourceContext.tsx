import { createContext, useContext } from 'react';
import type { EqDataSource } from '../api/dataSource';

export const DataSourceContext = createContext<EqDataSource | null>(null);

export function useDataSource(): EqDataSource {
  const ds = useContext(DataSourceContext);
  if (!ds) throw new Error('DataSourceContext is missing');
  return ds;
}
