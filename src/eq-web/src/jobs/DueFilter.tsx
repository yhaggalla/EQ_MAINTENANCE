import { SearchableSelect } from '../ui/SearchableSelect';

/**
 * Repair-U2ag (D-572): the "Due" filter shared by FAC Jobs (current cycle due date) and EQ Jobs > Spare parts condition (next predicted
 * replacement). URL / query keys: due=1m|3m|6m|12m|range, dueFrom, dueTo (yyyy-MM-dd, with range only) and dueOverdue=1. The server
 * computes "next N months" from the business date; the browser only sends the choice.
 */
export const DUE_KEYS = ['due', 'dueFrom', 'dueTo', 'dueOverdue'] as const;
export type DueValue = { due: string; dueFrom: string; dueTo: string; dueOverdue: string };
export const DUE_PERIODS = [['1m', 'Next 1 month'], ['3m', 'Next 3 months'], ['6m', 'Next 6 months'], ['12m', 'Next 12 months'], ['range', 'Between two dates']] as const;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A value read from the URL: only known periods, real-looking dates and "1" survive; anything else is no filter. */
export function dueFromParams(get: (key: string) => string | null): DueValue {
  const due = get('due') ?? '';
  const valid = DUE_PERIODS.some(([key]) => key === due);
  const date = (key: string) => (valid && due === 'range' && DATE.test(get(key) ?? '') ? get(key)! : '');
  return { due: valid ? due : '', dueFrom: date('dueFrom'), dueTo: date('dueTo'), dueOverdue: valid && get('dueOverdue') === '1' ? '1' : '' };
}

/** The From date is after the To date: the request is not sent. */
export function dueProblem(v: DueValue): string | null {
  return v.due === 'range' && v.dueFrom && v.dueTo && v.dueFrom > v.dueTo ? 'The From date is after the To date.' : null;
}

/** A "Between two dates" period still waiting for a date. */
export const dueIncomplete = (v: DueValue) => v.due === 'range' && !v.dueFrom && !v.dueTo;

/** Request parameters; empty while Due is Any, incomplete or invalid. */
export function dueParams(v: DueValue): Record<string, string> {
  if (!v.due || dueIncomplete(v) || dueProblem(v)) return {};
  return { due: v.due, ...(v.due === 'range' ? { dueFrom: v.dueFrom, dueTo: v.dueTo } : {}), ...(v.dueOverdue === '1' ? { dueOverdue: '1' } : {}) };
}

/** Due period, optional From / To dates and the Include overdue choice, as items of a filter bar. */
export function DueFilter({ id, value, onChange }: { id: string; value: DueValue; onChange: (patch: Partial<DueValue>) => void }) {
  const problem = dueProblem(value);
  const range = value.due === 'range';
  return (
    <>
      <div className="field due-field"><label htmlFor={`${id}-due`}>Due</label>
        <SearchableSelect id={`${id}-due`} value={value.due} onChange={(e) => {
          const due = e.target.value;
          onChange({ due, ...(due === 'range' ? {} : { dueFrom: '', dueTo: '' }), ...(due ? {} : { dueOverdue: '' }) });
        }}>
          <option value="">Any</option>
          {DUE_PERIODS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </SearchableSelect>
      </div>
      {range ? <>
        <div className="field"><label htmlFor={`${id}-from`}>Due from</label>
          <input id={`${id}-from`} type="date" value={value.dueFrom} max={value.dueTo || undefined} aria-invalid={problem ? true : undefined} aria-describedby={problem ? `${id}-due-problem` : undefined} onChange={(e) => onChange({ dueFrom: e.target.value })} /></div>
        <div className="field"><label htmlFor={`${id}-to`}>Due to</label>
          <input id={`${id}-to`} type="date" value={value.dueTo} min={value.dueFrom || undefined} aria-invalid={problem ? true : undefined} aria-describedby={problem ? `${id}-due-problem` : undefined} onChange={(e) => onChange({ dueTo: e.target.value })} /></div>
      </> : null}
      <label className="check due-include" title="Off: only items due from today to the end of the period. On: items already past due are added too.">
        <input type="checkbox" checked={value.dueOverdue === '1'} disabled={!value.due} onChange={(e) => onChange({ dueOverdue: e.target.checked ? '1' : '' })} />Include overdue</label>
      {problem ? <p id={`${id}-due-problem`} className="due-problem" role="alert">{problem}</p> : dueIncomplete(value) ? <p className="due-problem muted" role="status">Choose a From date, a To date or both.</p> : null}
    </>
  );
}
