import type { Selection, WorkbookGroup, WorkbookItem } from '../fleet/types';
import { isWorkbookSelection, workbookItems, workbookPath } from '../fleet/workbook';
import { areaLabelAnchor, representation, type Candidate, type LabelMode, type SceneIndex } from './sceneIndex';
import type { SpareTag } from './spareTags';
import type { SpareTintFlag } from './viewerCore';
import type { SparePartRow } from '../jobs/types';

/** Area-only RTG trolley wheels share the existing visual anchor. */
export function spareHighlights(index: SceneIndex | null,
  rows: readonly { position: Pick<SparePartRow['position'], 'id' | 'displayName'>; flag?: SparePartRow['flag'] }[],
  rtgWorkbook?: WorkbookGroup[] | null) {
  const flags = new Map<string, SpareTintFlag>();
  const tags: SpareTag[] = [];
  if (!index) return { spareFlags: flags, spareTags: tags };
  const scene = index;
  const anchors = new Map<string, string>();
  function collect(groups: WorkbookGroup[]) {
    for (const group of groups) {
      for (const item of group.items) {
        if (!/^Trolley wheel 0[1-4]\b/i.test(item.name)) continue;
        const key = item.positionId && workbookItemNode(scene, item, group);
        if (key && item.positionId) anchors.set(item.positionId, key);
      }
      collect(group.groups);
    }
  }
  if (rtgWorkbook) collect(rtgWorkbook);
  for (const row of rows) {
    const flag = row.flag;
    if (flag !== 'overdue' && flag !== 'dueSoon') continue;
    const key = index.positionToNode.get(row.position.id) ?? anchors.get(row.position.id);
    if (!key) continue;
    if (flags.get(key) !== 'overdue') flags.set(key, flag);
    tags.push({ key, positionId: row.position.id, name: row.position.displayName, flag });
  }
  return { spareFlags: flags, spareTags: tags };
}

/** An approved visual anchor can focus a unit. Picks from that unit still resolve through its active binding. */
export function workbookItemNode(index: SceneIndex, item: WorkbookItem, subgroup?: WorkbookGroup): string | undefined {
  const direct = item.positionId ? index.positionToNode.get(item.positionId) : undefined;
  const registerItem = item.workbookRow != null && !!subgroup?.id.match(/^[\da-f-]{36}$/i) || item.key.startsWith('major-component.');
  const anchored = item.anchorKey && index.nodes.has(item.anchorKey) && (registerItem || !item.positionId || index.nodeToPosition.has(item.anchorKey)) ? item.anchorKey : undefined;
  return registerItem ? anchored ?? direct ?? (subgroup ? workbookGroupAnchor(index, subgroup) : undefined) : direct ?? anchored;
}

function workbookGroupAnchor(index: SceneIndex, group: WorkbookGroup): string | undefined {
  return (group.anchorKey && index.nodes.has(group.anchorKey) ? group.anchorKey : undefined)
    ?? areaLabelAnchor(index, `group:${group.anchorKey ?? group.id}`)
    ?? areaLabelAnchor(index, `group:${group.name}`)
    ?? (group.legacySubCode ? areaLabelAnchor(index, `main:${group.legacySubCode.slice(0, 2)}`) : undefined)
    ?? workbookItems(group).map(item => workbookItemNode(index, item)).find(Boolean);
}

export function workbookGroupKeys(index: SceneIndex, group: WorkbookGroup): string[] {
  const keyed = workbookItems(group).flatMap(item => workbookItemNode(index, item) ?? []);
  return [...new Set(keyed.length ? keyed : [workbookGroupAnchor(index, group)].filter((key): key is string => !!key))];
}

export function workbookLabels(index: SceneIndex, groups: WorkbookGroup[], selection: Selection,
  mode: LabelMode, work: Map<string, number>): Candidate[] {
  const branch = workbookPath(groups, selection).at(-1);
  const selectedItem = branch?.items.find(item => isWorkbookSelection(item, selection));
  const groupLabel = (group: WorkbookGroup): Candidate => ({
    id: group.id, text: group.name, keys: workbookGroupKeys(index, group), next: { grp: group.id },
    anchorKey: workbookGroupAnchor(index, group), tier: 1, allowHidden: true, priority: 50, selected: group.id === selection.targetId, work: 0,
  });
  const partLabel = (item: WorkbookItem): Candidate | null => {
    const selected = item === selectedItem;
    if (!item.positionId && !selected) return null;
    const boundKey = item.positionId ? index.positionToNode.get(item.positionId) : undefined;
    const key = selected ? workbookItemNode(index, item, branch) : boundKey;
    if (!key) return null;
    return {
      id: item.positionId ?? item.key, text: item.name, keys: [key], next: item.positionId ? { part: item.positionId } : { item: item.key },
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
