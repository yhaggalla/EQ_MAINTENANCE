import type { LabelCandidate, SpareTintFlag } from './viewerCore';
import type { LabelMode } from './sceneIndex';

const SPARE_FLAG_TEXT: Record<SpareTintFlag, string> = { overdue: 'Overdue', dueSoon: 'Due soon' };

export interface SpareTag { key: string; positionId: string; name: string; flag: SpareTintFlag }

/** U2-C32: name tags on overdue / due-soon parts, clickable like any label (selects the part). A part's own label gains the flag
 *  instead of a second tag; the selected part keeps its normal selection label (its tint is suppressed there too); "Selected only"
 *  labels show no tags. Priority 60 sits above the normal labels (50) and below the selection (100). */
export function withSpareTags(cands: LabelCandidate[], tags: readonly SpareTag[], selectedPositionId: string | null, labelMode: LabelMode): LabelCandidate[] {
  if (labelMode === 'selected' || !tags.length) return cands;
  const out = [...cands];
  for (const t of tags) {
    if (selectedPositionId === t.positionId) continue;
    const hint = `${t.name}: spare part ${SPARE_FLAG_TEXT[t.flag].toLowerCase()}. Click to select.`;
    const i = out.findIndex(c => c.next?.part === t.positionId && c.keys.length === 1 && c.keys[0] === t.key);
    if (i >= 0) { if (!out[i]!.selected) out[i] = { ...out[i]!, allowHidden: true, flag: t.flag, priority: Math.max(out[i]!.priority, 60), hint }; continue; }
    out.push({ id: 'spare:' + t.positionId, keys: [t.key], text: t.name, priority: 60, tier: 3, allowHidden: true, next: { part: t.positionId }, flag: t.flag, hint });
  }
  return out;
}
