import type { Selection, WorkbookGroup, WorkbookItem } from './types';

export function workbookItems(group: WorkbookGroup): WorkbookItem[] {
  return group.items.concat(group.groups.flatMap(workbookItems));
}

export function workbookPath(groups: WorkbookGroup[], selection: Selection): WorkbookGroup[] {
  for (const group of groups) {
    if ((selection.scope === 'group' && group.id === selection.targetId)
      || group.items.some(item => isWorkbookSelection(item, selection))) {
      return [group];
    }
    const children = workbookPath(group.groups, selection);
    if (children.length) return [group, ...children];
  }
  return [];
}

export function isWorkbookSelection(item: WorkbookItem, selection: Selection): boolean {
  return selection.scope === 'item' ? item.key === selection.targetId
    : selection.scope === 'part' && item.positionId !== null && item.positionId === selection.targetId;
}

export function matchesSearch(term: string, ...fields: Array<string | number | null | undefined>): boolean {
  const value = fields.join(' ').toLowerCase();
  return term.toLowerCase().trim().split(/\s+/).every(word => value.includes(word));
}
