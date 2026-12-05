import type { Selection, WorkbookGroup, WorkbookItem } from '../fleet/types';
import { isWorkbookSelection, workbookItems, workbookPath } from '../fleet/workbook';
import { areaLabelAnchor, isDescendant, mainKeys, representation, type Candidate, type LabelMode, type SceneIndex } from './sceneIndex';
import type { SpareArea, SpareTag, SpareTagContext } from './spareTags';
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
    anchorKey: workbookGroupAnchor(index, group), tier: 1, allowHidden: true, priority: group.id === selection.targetId ? 100 : 50, selected: group.id === selection.targetId, work: 0, // D-554: the selected area label is placed before its tags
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

/** D-551: the focus and the areas for the Due soon summaries. The areas are the labels of the whole-equipment view: the workbook
 *  mechanisms (QC / RTG register) or, without a workbook, the main mechanisms. The focus is the isolated area or container, else the
 *  selected workbook group (the group of a selected item or part), else the selected main / sub / part's sub. Nothing selected: no
 *  focus, so every area with Due soon parts carries a summary. An isolated area summarises nothing (the rest is not drawn). */
export function spareTagContext(index: SceneIndex | null, groups: WorkbookGroup[] | null | undefined, selection: Selection,
  isoKey: string | null, containerKey: string | null): SpareTagContext | undefined {
  if (!index) return undefined;
  const scene = index;
  const focusKey = isoKey ?? containerKey;
  const inArea = focusKey ? (t: SpareTag) => t.key === focusKey || isDescendant(scene, t.key, focusKey) : null;
  if (groups?.length) {
    const top = new Map<string, WorkbookGroup>();
    const walk = (group: WorkbookGroup, root: WorkbookGroup) => {
      for (const item of group.items) if (item.positionId && !top.has(item.positionId)) top.set(item.positionId, root);
      for (const child of group.groups) walk(child, root);
    };
    for (const group of groups) walk(group, group);
    const areas = new Map<string, SpareArea>();
    const areaOf = (t: SpareTag): SpareArea | null => {
      const group = top.get(t.positionId); if (!group) return null;
      let area = areas.get(group.id);
      if (!area) { area = { id: group.id, name: group.name, keys: workbookGroupKeys(scene, group), anchorKey: workbookGroupAnchor(scene, group), next: { grp: group.id } }; areas.set(group.id, area); }
      return area;
    };
    const branch = inArea ? undefined : workbookPath(groups, selection).at(-1);
    const ids = branch ? new Set(workbookItems(branch).map(item => item.positionId)) : null;
    return { inFocus: inArea ?? (ids ? (t: SpareTag) => ids.has(t.positionId) : null), areaOf, summarise: !isoKey, hideOtherAreas: !inArea && selection.scope === 'group' && !!branch };
  }
  const areaOf = (t: SpareTag): SpareArea | null => {
    const main = scene.positions.get(t.positionId)?.main; if (!main) return null;
    return { id: main.instanceId, name: `${main.code} ${main.name}`, keys: mainKeys(scene, main.instanceId), anchorKey: areaLabelAnchor(scene, `main:${main.code}`), next: { main: main.instanceId } };
  };
  const target = selection.targetId;
  const subOfPart = selection.scope === 'part' && target ? scene.positions.get(target)?.sub.instanceId : undefined;
  const inSelection = !target ? null
    : selection.scope === 'main' ? (t: SpareTag) => scene.positions.get(t.positionId)?.main.instanceId === target
    : selection.scope === 'sub' ? (t: SpareTag) => scene.positions.get(t.positionId)?.sub.instanceId === target
    : subOfPart ? (t: SpareTag) => scene.positions.get(t.positionId)?.sub.instanceId === subOfPart
    : null;
  return { inFocus: inArea ?? inSelection, areaOf, summarise: !isoKey, hideOtherAreas: !inArea && selection.scope === 'main' && !!inSelection };
}
