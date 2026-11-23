import type { Selection, WorkbookGroup, WorkbookItem } from './types';

export function workbookItems(group: WorkbookGroup): WorkbookItem[] {
  return group.items.concat(group.groups.flatMap(workbookItems));
}

export function workbookPath(groups: WorkbookGroup[], selection: Selection): WorkbookGroup[] {
  for (const group of groups) {
    if ((selection.scope === 'group' && group.id === selection.targetId)
      || (selection.scope === 'part' && group.items.some(item => item.positionId === selection.targetId))) {
      return [group];
    }
    const children = workbookPath(group.groups, selection);
    if (children.length) return [group, ...children];
  }
  return [];
}

export function matchesSearch(term: string, ...fields: Array<string | number | null | undefined>): boolean {
  const value = fields.join(' ').toLowerCase();
  return term.toLowerCase().trim().split(/\s+/).every(word => value.includes(word));
}
