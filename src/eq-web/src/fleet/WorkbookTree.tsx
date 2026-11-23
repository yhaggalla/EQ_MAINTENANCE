import type { ReactElement } from 'react';
import { Pill } from '../admin/common';
import type { Selection, WorkbookGroup, WorkbookItem } from './types';
import { matchesSearch, workbookItems } from './workbook';

export function WorkbookTree({ groups, path, selection, excelOnly, search, onSelect }: {
  groups: WorkbookGroup[];
  path: WorkbookGroup[];
  selection: Selection;
  excelOnly: boolean;
  search: string;
  onSelect: (scope: 'group' | 'part', id: string) => void;
}) {
  const active = new Set(path.map(group => group.id));
  function branch(group: WorkbookGroup, parentName = ''): ReactElement | null {
    const name = `${parentName} ${group.name}`;
    const visible = (item: WorkbookItem) => (!excelOnly || item.excel)
      && matchesSearch(search, name, item.name, item.key, item.tag, item.workbookRow);
    const children = group.groups.map(child => branch(child, name));
    const items = group.items.filter(visible);
    if (children.every(child => child === null) && !items.length) return null;
    return (
      <details key={group.id} data-workbook-group={group.id} open={!!search.trim() || active.has(group.id)}>
        <summary>
          <button type="button" className="tree-choice" onClick={() => onSelect('group', group.id)}
            aria-current={selection.scope === 'group' && selection.targetId === group.id ? 'true' : undefined}>
            {group.name}
          </button>
        </summary>
        {children}
        {items.length ? (
          <ul>{items.map(item => {
            const { positionId } = item;
            return (
              <li key={item.key} data-workbook-item={item.key} data-excel={item.excel}>
                {positionId ? (
                  <button type="button" className="tree-choice" data-position-id={positionId}
                    aria-current={selection.scope === 'part' && selection.targetId === positionId ? 'true' : undefined}
                    onClick={() => onSelect('part', positionId)}>
                    {item.name}
                  </button>
                ) : (
                  <span className="tree-workbook-reference">{item.name} <small className="muted">· Workbook reference</small></span>
                )}
                {item.major ? <Pill tone="neutral">Major</Pill> : null}
                {item.tag ? <Pill tone="neutral">{item.tag}</Pill> : null}
              </li>
            );
          })}</ul>
        ) : null}
      </details>
    );
  }
  const visible = groups.map(group => branch(group));
  return visible.some(Boolean) ? visible : <p className="small muted">No matching components.</p>;
}

export function WorkbookFilter({ groups, excelOnly, onChange }: {
  groups: WorkbookGroup[];
  excelOnly: boolean;
  onChange: (checked: boolean) => void;
}) {
  const items = groups.flatMap(workbookItems);
  return (
    <label className="check workbook-filter">
      <input type="checkbox" checked={excelOnly} onChange={event => onChange(event.target.checked)} />
      Excel items only <small className="muted">({items.filter(item => item.excel).length} of {items.length})</small>
    </label>
  );
}
