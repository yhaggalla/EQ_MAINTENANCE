import { SearchableSelect } from '../ui/SearchableSelect';
import type { ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { EQ_JOBS_PARTS } from '../app/features';
import { Icon, Seg } from '../ui/u1';
import { useEquipmentList } from './common';

const SHARED = ['equipment', 'type', 'from', 'to'];

/**
 * EQ Jobs page frame in the U1-approved layout (U1-C69/C79; U2-C01): the four tabs Spare parts condition | Special/Projects |
 * EQ status | Technical data above the tab content. The shared filters (equipment, type, date range) travel between tabs in the URL.
 * The visually hidden h1 names the open tab.
 */
export function JobsFrame({ part, children }: { part: string; children: ReactNode }) {
  const [params] = useSearchParams();
  const shared = new URLSearchParams();
  for (const k of SHARED) { const v = params.get(k); if (v) shared.set(k, v); }
  const qs = shared.toString() ? `?${shared}` : '';
  const current = EQ_JOBS_PARTS.find((p) => p.to.endsWith(`/${part}`)) ?? EQ_JOBS_PARTS[0];
  return (
    <div className="page eqjobs-page pa work-page">
      <h1 id="page-title" className="sr-only">{current.label}</h1>
      <nav className="subtabs" aria-label="EQ Jobs parts">
        {EQ_JOBS_PARTS.map((p) => <Link key={p.to} to={p.to + qs} aria-current={p === current ? 'page' : undefined} title={p.tip}>{p.label}</Link>)}
      </nav>
      {children}
    </div>
  );
}

/**
 * The one filter bar of every Jobs tab (U1-C79): Type segments, Equipment, tab fields, Search, Clear, then the tab actions on the right.
 * Values are URL state owned by the caller.
 */
export function JobsFilterBar({ type, equipmentId, q, placeholder, onChange, onClear, fields, actions, active }: {
  type: string; equipmentId: string; q: string; placeholder: string;
  onChange: (patch: { type?: string; equipmentId?: string; q?: string }) => void; onClear: () => void;
  fields?: ReactNode; actions?: ReactNode; active: boolean;
}) {
  const equipment = useEquipmentList(type);
  return (
    <form className="panel filters jobs-filters" role="search" aria-label="EQ Jobs filters" onSubmit={(e) => e.preventDefault()}>
      <Seg id="jobs-type-label" label="Type" value={type} options={[['', 'All'], ['QC', 'QC'], ['RTG', 'RTG'], ['ES', 'ES']]} onChange={(v) => onChange({ type: v, equipmentId: '' })} />
      <div className="field"><label htmlFor="flt-eq">Equipment</label>
        <SearchableSelect id="flt-eq" value={equipmentId} onChange={(e) => onChange({ equipmentId: e.target.value })}>
          <option value="">All equipment</option>
          {(equipment.data?.items ?? []).map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}
        </SearchableSelect>
      </div>
      {fields}
      <div className="field grow"><label htmlFor="jq">Search</label><input id="jq" type="search" value={q} maxLength={100} placeholder={placeholder} autoComplete="off" onChange={(e) => onChange({ q: e.target.value })} /></div>
      {active ? <button type="button" className="btn-sm" title="Clear all filters on this tab" onClick={onClear}><Icon name="x" />Clear</button> : null}
      {actions ? <div className="jobs-toolbar-actions">{actions}</div> : null}
    </form>
  );
}
