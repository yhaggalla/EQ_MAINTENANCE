import type { Selection, WorkbookGroup, WorkbookItem } from '../fleet/types';
import { workbookItems, workbookPath } from '../fleet/workbook';
import { areaLabelAnchor, representation, type Candidate, type LabelMode, type SceneIndex } from './sceneIndex';

/** An approved visual anchor can focus a unit. Picks from that unit still resolve through its active binding. */
export function workbookItemNode(index: SceneIndex, item: WorkbookItem): string | undefined {
  const direct = item.positionId ? index.positionToNode.get(item.positionId) : undefined;
  return direct ?? (item.anchorKey && index.nodeToPosition.has(item.anchorKey) ? item.anchorKey : undefined);
}

export function workbookGroupKeys(index: SceneIndex, group: WorkbookGroup, excelOnly: boolean): string[] {
  return [...new Set(workbookItems(group)
    .filter(item => !excelOnly || item.excel)
    .flatMap(item => workbookItemNode(index, item) ?? []))];
}

export function workbookLabels(index: SceneIndex, groups: WorkbookGroup[], selection: Selection, excelOnly: boolean,
  mode: LabelMode, work: Map<string, number>): Candidate[] {
  const branch = workbookPath(groups, selection).at(-1);
  const selectedItem = selection.scope === 'part' ? branch?.items.find(item => item.positionId === selection.targetId) : undefined;
  const groupLabel = (group: WorkbookGroup): Candidate => ({
    id: group.id, text: group.name, keys: workbookGroupKeys(index, group, excelOnly), next: { grp: group.id },
    anchorKey: areaLabelAnchor(index, `group:${group.id}`), tier: 1, allowHidden: true, priority: 50, selected: group.id === selection.targetId, work: 0,
  });
  const partLabel = (item: WorkbookItem): Candidate | null => {
    if (!item.positionId) return null;
    const boundKey = index.positionToNode.get(item.positionId);
    const selected = item === selectedItem;
    const key = boundKey ?? (selected ? workbookItemNode(index, item) : undefined);
    if (!key || (!selected && excelOnly && !item.excel)) return null;
    return {
      id: item.positionId, text: item.name, keys: [key], next: { part: item.positionId },
      tier: 3, allowHidden: true, priority: selected ? 100 : 50, selected, work: boundKey ? work.get(boundKey) ?? 0 : 0,
      badge: boundKey ? representation(index.nodes.get(key)).badge : 'At unit',
    };
  };
  const own = selectedItem ? partLabel(selectedItem) : branch && selection.scope === 'group' ? groupLabel(branch) : null;
  const related = branch ? [...branch.groups.map(groupLabel), ...branch.items.map(partLabel)] : groups.map(groupLabel);
  const labels = mode === 'selected' ? [own] : mode === 'selection' ? [own, ...related] : [own, ...groups.map(groupLabel)];
  const seen = new Set<string>();
  return labels.filter((label): label is Candidate => {
    if (!label?.keys.length || seen.has(label.id)) return false;
    seen.add(label.id);
    return true;
  });
}
