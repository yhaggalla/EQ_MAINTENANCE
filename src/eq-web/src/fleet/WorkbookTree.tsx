import { useState, type KeyboardEvent } from 'react';
import { Icon } from '../ui/u1';
import type { Hierarchy, Selection, WorkbookGroup, WorkbookItem } from './types';
import { matchesSearch, workbookItems } from './workbook';

type Node = {
  id: string;
  name: string;
  scope: Selection['scope'];
  targetId: string | null;
  children?: Node[];
  code?: string;
  jobs?: number;
  workbook?: WorkbookItem;
};

function workbookNodes(groups: WorkbookGroup[], search: string, excelOnly: boolean, parent = ''): Node[] {
  return groups.flatMap(group => {
    const name = `${parent} ${group.name}`;
    const parts = group.items
      .filter(item => (!excelOnly || item.excel) && matchesSearch(search, name, item.name, item.key, item.tag, item.workbookRow))
      .map((item): Node => ({ id: item.key, name: item.name, scope: 'part', targetId: item.positionId, workbook: item }));
    const children = [...workbookNodes(group.groups, search, excelOnly, name), ...parts];
    return children.length ? [{ id: group.id, name: group.name, scope: 'group', targetId: group.id, children }] : [];
  });
}

function catalogueNodes(mains: Hierarchy['mains'], search: string): Node[] {
  return mains.flatMap(main => {
    const children = main.subs.flatMap(sub => {
      const parts = sub.positions
        .filter(part => matchesSearch(search, main.name, main.code, sub.name, sub.code, part.displayName, part.semanticKey))
        .map((part): Node => ({ id: part.id, name: part.displayName, scope: 'part', targetId: part.id, jobs: part.openJobCount }));
      if (!parts.length && !matchesSearch(search, main.name, main.code, sub.name, sub.code)) return [];
      return [{ id: sub.instanceId, name: sub.name, scope: 'sub' as const, targetId: sub.instanceId, code: sub.code, jobs: sub.openJobCount, children: parts }];
    });
    if (!children.length && !matchesSearch(search, main.name, main.code)) return [];
    return [{ id: main.instanceId, name: main.name, scope: 'main', targetId: main.instanceId, code: main.code, jobs: main.openJobCount, children }];
  });
}

export function MechanismTree({ equipmentCode, hierarchy, selection, excelOnly, search, onSelect }: {
  equipmentCode: string;
  hierarchy?: Hierarchy;
  selection: Selection;
  excelOnly: boolean;
  search: string;
  onSelect: (scope: Selection['scope'], id: string | null) => void;
}) {
  const [focused, setFocused] = useState('equipment');
  const [disclosure, setDisclosure] = useState<Record<string, { open: boolean; query: string }>>({});
  const children = hierarchy?.workbook
    ? workbookNodes(hierarchy.workbook, search, excelOnly)
    : catalogueNodes(hierarchy?.mains ?? [], search);
  const root: Node = { id: 'equipment', name: `${equipmentCode} · whole equipment`, scope: 'equipment', targetId: null, children };
  const current = (node: Node) => node.scope === selection.scope && node.targetId === selection.targetId;
  const containsSelection = (node: Node): boolean => current(node) || !!node.children?.some(containsSelection);
  const isOpen = (node: Node) => node === root || (disclosure[node.id]?.query === search
    ? disclosure[node.id]!.open
    : !!search.trim() || containsSelection(node));
  const visible: Array<{ node: Node; parent?: string }> = [];
  function flatten(node: Node, parent?: string) {
    visible.push({ node, parent });
    if (isOpen(node)) node.children?.forEach(child => flatten(child, node.id));
  }
  flatten(root);
  const tabStop = visible.some(item => item.node.id === focused) ? focused : root.id;

  function select(node: Node) {
    if (node.scope === 'part' && !node.targetId) return;
    if (node !== root && node.children?.length && !isOpen(node)) setBranch(node, true);
    onSelect(node.scope, node.targetId);
  }
  function setBranch(node: Node, open: boolean) {
    setDisclosure(previous => ({ ...previous, [node.id]: { open, query: search } }));
  }
  function onKey(event: KeyboardEvent<HTMLUListElement>) {
    const item = (event.target as HTMLElement).closest<HTMLElement>('[role="treeitem"]');
    const index = visible.findIndex(entry => entry.node.id === item?.dataset.nodeId);
    const entry = visible[index];
    if (!entry || !item) return;
    const { node, parent } = entry;
    let next: string | undefined;
    switch (event.key) {
      case 'ArrowDown': next = visible[index + 1]?.node.id; break;
      case 'ArrowUp': next = visible[index - 1]?.node.id; break;
      case 'Home': next = root.id; break;
      case 'End': next = visible.at(-1)?.node.id; break;
      case 'ArrowRight':
        if (node.children?.length) {
          if (isOpen(node)) next = node.children[0]?.id;
          else setBranch(node, true);
        }
        break;
      case 'ArrowLeft':
        if (node !== root && node.children?.length && isOpen(node)) setBranch(node, false);
        else next = parent;
        break;
      case 'Enter':
      case ' ': select(node); break;
      default: return;
    }
    event.preventDefault();
    if (next) event.currentTarget.querySelector<HTMLElement>(`[data-node-id="${CSS.escape(next)}"]`)?.focus();
  }
  function render(node: Node, level: number) {
    const branch = !!node.children?.length;
    const open = branch && isOpen(node);
    const reference = node.scope === 'part' && !node.targetId;
    const label = [node.code, node.name, reference ? 'Workbook reference' : null, node.workbook?.major ? 'Major' : null, node.workbook?.tag, node.jobs ? `${node.jobs} open jobs` : null].filter(Boolean).join(', ');
    return (
      <li key={node.id} role="treeitem" tabIndex={tabStop === node.id ? 0 : -1} aria-level={level} aria-label={label}
        aria-expanded={branch ? open : undefined} aria-selected={reference ? undefined : current(node)}
        aria-disabled={reference || undefined} data-node-id={node.id}
        data-workbook-group={node.scope === 'group' ? node.id : undefined}
        data-workbook-item={node.workbook?.key} data-excel={node.workbook?.excel}
        data-position-id={node.scope === 'part' ? node.targetId ?? undefined : undefined}
        onFocus={event => { if (event.target === event.currentTarget) setFocused(node.id); }}>
        <div className="ti" onClick={event => { event.currentTarget.parentElement?.focus(); select(node); }}>
          <span className="twist" aria-hidden="true" onClick={branch && node !== root ? event => {
            event.stopPropagation();
            event.currentTarget.closest<HTMLElement>('[role="treeitem"]')?.focus();
            setBranch(node, !open);
          } : undefined}>{branch ? <Icon name={open ? 'chevron-d' : 'chevron-r'} /> : null}</span>
          {node.code ? <span className="code">{node.code}</span> : null}
          <span className="grow">{node.name}{reference ? <small className="ti-extra"> · Workbook reference</small> : null}</span>
          {node.workbook?.major ? <span className="ti-badge major">Major</span> : null}
          {node.workbook?.tag ? <span className="ti-badge oil">{node.workbook.tag}</span> : null}
          {node.jobs ? <span className="jobs">{node.jobs}</span> : null}
        </div>
        {open ? <ul role="group">{node.children?.map(child => render(child, level + 1))}</ul> : null}
      </li>
    );
  }
  return (
    <>
      <ul className="mech-tree" role="tree" aria-label="Equipment mechanism tree" onKeyDown={onKey}>{render(root, 1)}</ul>
      {search.trim() && !children.length ? <p className="small muted">No matching components.</p> : null}
    </>
  );
}

export function WorkbookFilter({ groups, excelOnly, onChange }: {
  groups: WorkbookGroup[];
  excelOnly: boolean;
  onChange: (checked: boolean) => void;
}) {
  const items = groups.flatMap(workbookItems);
  return (
    <label className="tree-excel-only">
      <input type="checkbox" checked={excelOnly} onChange={event => onChange(event.target.checked)} />
      Excel items only <small className="tree-count">({items.filter(item => item.excel).length} of {items.length})</small>
    </label>
  );
}
