import type { LabelCandidate, SpareTintFlag } from './viewerCore';
import type { LabelMode } from './sceneIndex';

const SPARE_FLAG_TEXT: Record<SpareTintFlag, string> = { overdue: 'Overdue', dueSoon: 'Due soon' };

export interface SpareTag { key: string; positionId: string; name: string; flag: SpareTintFlag }

/** D-551: the area whose label carries a Due soon summary (a workbook mechanism for QC / RTG, a main mechanism otherwise). */
export interface SpareArea { id: string; name: string; keys: string[]; anchorKey?: string; next: Record<string, string> }

/** D-551: where the view is focused. A Due soon part inside the focus gets its own tag; outside it, its area's summary counts it.
 *  `summarise: false` (an isolated area) leaves parts outside the focus untagged: they are not drawn. */
export interface SpareTagContext {
  inFocus: ((tag: SpareTag) => boolean) | null;
  areaOf: (tag: SpareTag) => SpareArea | null;
  summarise: boolean;
  /** D-554: an area itself is selected (an area summary or label was clicked): other areas' labels are hidden in "Key parts". */
  hideOtherAreas?: boolean;
}

/** U2-C32: name tags on overdue / due-soon parts, clickable like any label (selects the part). A part's own label gains the flag
 *  instead of a second tag; the selected part keeps its normal selection label (its tint is suppressed there too); "Selected only"
 *  labels show no tags. Priority 60 sits above the normal labels (50) and below the selection (100).
 *  D-551: Overdue parts always keep their own tag. Due soon parts outside the current focus are counted on one summary per area
 *  ("Trolley" + "14 Due soon"); clicking it selects the area, where each Due soon part shows its own tag. An area with a single
 *  Due soon part shows that part's tag instead of a summary.
 *  D-554: with a focus (a selected area, the area of a selected part, an isolated area or container) only the parts inside it are
 *  tagged, Overdue included, and a selected area hides the other areas' labels in "Key parts". */
export function withSpareTags(cands: LabelCandidate[], tags: readonly SpareTag[], selectedPositionId: string | null, labelMode: LabelMode,
  context?: SpareTagContext): LabelCandidate[] {
  if (labelMode === 'selected') return cands;
  const out = context?.hideOtherAreas && labelMode === 'key' ? cands.filter(c => c.selected || c.tier !== 1) : [...cands];
  if (!tags.length) return out;
  const own: SpareTag[] = [];
  const byArea = new Map<string, { area: SpareArea; tags: SpareTag[] }>();
  for (const t of tags) {
    if (selectedPositionId === t.positionId) continue;
    // D-554: with a focus, only the focused area's own Overdue and Due soon parts are tagged; the rest of the crane has no tags.
    if (context?.inFocus) { if (context.inFocus(t)) own.push(t); continue; }
    if (!context || t.flag === 'overdue') { own.push(t); continue; }
    if (!context.summarise) continue;
    const area = context.areaOf(t);
    if (!area?.keys.length) { own.push(t); continue; }
    const entry = byArea.get(area.id) ?? { area, tags: [] };
    entry.tags.push(t);
    byArea.set(area.id, entry);
  }
  for (const { area, tags: dueSoon } of byArea.values()) {
    if (dueSoon.length === 1) { own.push(dueSoon[0]!); continue; }
    const flagText = `${dueSoon.length} Due soon`;
    const hint = `${area.name}: ${dueSoon.length} spare parts due soon. Click to show them.`;
    const i = out.findIndex(c => c.id === area.id);
    if (i >= 0) {
      if (!out[i]!.selected && !out[i]!.flag) out[i] = { ...out[i]!, allowHidden: true, flag: 'dueSoon', flagText, priority: Math.max(out[i]!.priority, 60), hint };
      continue;
    }
    out.push({ id: area.id, keys: area.keys, anchorKey: area.anchorKey, text: area.name, priority: 60, tier: 1, allowHidden: true, next: area.next, flag: 'dueSoon', flagText, hint });
  }
  for (const t of own) {
    const hint = `${t.name}: spare part ${SPARE_FLAG_TEXT[t.flag].toLowerCase()}. Click to select.`;
    const i = out.findIndex(c => c.next?.part === t.positionId && c.keys.length === 1 && c.keys[0] === t.key);
    if (i >= 0) { if (!out[i]!.selected) out[i] = { ...out[i]!, allowHidden: true, flag: t.flag, priority: Math.max(out[i]!.priority, 60), hint }; continue; }
    out.push({ id: 'spare:' + t.positionId, keys: [t.key], text: t.name, priority: 60, tier: 3, allowHidden: true, next: { part: t.positionId }, flag: t.flag, hint });
  }
  return out;
}
