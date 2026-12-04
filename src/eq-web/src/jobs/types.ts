/** EQ work API shapes (API_CONTRACT s4.3, s4.7, s4.8, s4.17, s4.18 as implemented in P07). null means unknown. */
import type { Actor, OperationalStatus } from '../admin/types';

export type WorkStatus = 'pending' | 'current' | 'completed';
export type JobKind = 'repair' | 'replacement' | 'project';
export type TargetLevel = 'equipment' | 'main' | 'sub' | 'part';

export interface EquipmentRef { id: string; code: string; type: string }

export interface Crumb { level: string; id: string | null; code: string | null; name: string }

export interface TargetRef { level: TargetLevel; mainInstanceId: string | null; subInstanceId: string | null; partPositionId: string | null; partState?: string | null; breadcrumb: Crumb[] }

export interface JobSummary {
  id: string; number: string; version: string; equipment: EquipmentRef | null; equipmentTypeCode: string | null; target: TargetRef; kind: JobKind; title: string;
  workStatus: WorkStatus; isCancelled: boolean; priority: 'low' | 'normal' | 'high' | null; plannedOn: string | null; completedOn: string | null;
  responsiblePerson: string | null; createdBy: Actor; createdUtc: string; createdOn: string; updatedUtc: string; lineCount: number; committedLineCount: number;
  progressPercent: number | null; progressUpdatedOn: string | null; progressNote: string | null; showOnDashboard: boolean; reopenCount: number;
}

export interface InstallationView {
  id: string; state: 'open' | 'closed' | 'voided'; itemDescription: string; manufacturer: string | null; modelOrPartNumber: string | null; serialNumber: string | null;
  installedQuantity: number; remainingQuantity: number; uom: string; installedOn: string | null; closedOn: string | null; installedByJob: { id: string; number: string } | null;
}

export interface SparePartRow {
  equipment: { id: string; code: string; type: string; lifecycle: string; commissionedOn: string | null };
  position: { id: string; semanticKey: string; displayName: string; mainCode: string; subCode: string; kind: 'serialized' | 'quantityLot'; uom: string; state: string;
    mechanism?: string | null; majorAssembly?: string | null; subAssembly?: string | null; quantity?: number | null; specification?: string | null };
  sparePartType: { id: string; code: string; name: string } | null;
  condition: 'original' | 'replaced' | null; brand: string | null; modelOrPartNumber: string | null; serialNumber: string | null; itemDescription: string | null;
  replacedOn: string | null; fittedOn?: string | null; replacedPartial: boolean; expectedLifeMonths: number | null; expectedLifeSource: 'override' | 'position' | 'type' | 'workbook' | null;
  nextPredictedReplacement: string | null; predictionUnavailableReason: 'conditionNotRecorded' | 'commissioningDateUnknown' | 'expectedLifeNotSet' | null;
  predictionSource?: 'manual' | 'workbook' | 'life' | null;
  flag: 'overdue' | 'dueSoon' | null; predictionNote: string; remarks: string | null; currentInstallationId: string | null; revision: number; lastSource: string | null;
  updatedUtc: string | null; updatedBy: Actor | null; version: string | null;
  hasHistory?: boolean;
  /** U2-C50 (D-472): listed in the equipment page's Spare part status tab (effective, evaluated by the server). */
  shownInRightCard?: boolean;
  /** U2-C50: the Jobs view of that choice (not in the Fleet read). basis: default, choice, or why an untick ended (firstRecord, flagged, newPrediction). */
  rightCard?: { shown: boolean; choice: 'shown' | 'hidden' | null; basis: 'default' | 'choice' | 'firstRecord' | 'flagged' | 'newPrediction'; changedUtc: string | null; changedBy: Actor | null };
}

export interface SparePartRegisterPage {
  rows: SparePartRow[];
  counts: { total: number; overdue: number; dueSoon: number; notRecorded: number; ok: number };
  /** U2-C50: options of the Right card filter (All / Shown / Hidden) over the same scope and Flag-independent. */
  visibilityCounts?: { all: number; shown: number; hidden: number };
  truncated: boolean;
  dueSoonDays: number;
  businessDate: string;
}

export interface LineView {
  id: string; version: string; state: 'committed' | 'voided';
  position: { id: string; semanticKey: string; displayName: string; kind: 'serialized' | 'quantityLot'; uom: string; subCode: string | null; mainCode: string | null; equipment: EquipmentRef; isMajorSparePart: boolean };
  mode: 'full' | 'partial'; replacedOn: string;
  removed: { installation: InstallationView | null; quantity: number | null; itemKnown: boolean; description: string | null; serial: string | null; unknown: boolean };
  installed: InstallationView | null; itemDescription: string; manufacturer: string | null; modelOrPartNumber: string | null; serialNumber: string | null;
  quantity: number; uom: string; note: string | null; conditionRemarks: string | null; eventSequence: number | null; eventVoided: boolean; sparePart: SparePartRow | null;
}

export interface JobEvent { id: string; kind: string; fromStatus: string | null; toStatus: string | null; reason: string | null; businessDate: string | null; percent: number | null; previousPercent: number | null; actor: Actor; occurredUtc: string }

export interface JobDetail extends JobSummary {
  description: string | null;
  completion: { completedOn: string; completionNote: string | null; completedUtc: string; completedBy: Actor | null; previouslyCompleted: boolean } | null;
  cancellation: { reason: string; by: Actor; utc: string } | null;
  lines: LineView[]; progress: JobEvent[];
  corrections: Array<{ id: string; number: number; reason: string; actor: Actor; occurredUtc: string; items: unknown }>;
  members: Array<{ id: string; code: string }> | null;
  attachments?: Attachment[];
}

/** P08 work evidence metadata (API_CONTRACT s4.9). No storage key or path. */
export interface Attachment {
  id: string; jobId: string; documentId: string; fileName: string; contentType: string; byteLength: number; sha256: string; caption: string | null;
  replacementLineId: string | null; uploadedBy: Actor; uploadedUtc: string; state: 'active' | 'removed';
  removal: { by: Actor; utc: string; reason: string } | null;
}

export type HistoryJob = JobDetail & { matchingLines: LineView[]; supersededLines: LineView[] };

export interface InstallationEventView {
  id: string; sequence: number; kind: string; businessDate: string | null; voided: boolean; voidedUtc: string | null; removedInstallationId: string | null;
  removedQuantity: number | null; removedItemKnown: boolean; removedItemDescription: string | null; removedItemSerial: string | null; removedUnknown: boolean;
  installedInstallationId: string | null; recordedUtc: string; job: { id: string; number: string } | null; mode: string | null;
}

/** P08 scoped history (API_CONTRACT s4.6, DATA s9). Echoes the selection so a late answer for another selection is ignored (HIS05). */
export interface HistoryResponse {
  equipmentId: string; scope: TargetLevel; targetId: string | null;
  equipment: { id: string; code: string; name: string | null; type: string; lifecycle: string };
  target: { level: TargetLevel; breadcrumb: Array<Crumb & { semanticKey?: string }>; isMajorSparePart: boolean; positionState: string | null };
  counts: { openJobs: number; completedJobs: number; installationEvents: number };
  openJobs: HistoryJob[];
  completedJobs: { items: HistoryJob[]; nextCursor: string | null; total: number };
  position: (PositionState & { installations: InstallationView[]; events: InstallationEventView[] }) | null;
  installationEvents: InstallationEventView[] | null;
  statusChanges: StatusEvent[] | null;
  status: StatusSummary | null;
  emptyState: 'noWorkRecorded' | null;
}

export interface EquipmentItem { id: string; code: string; name: string | null; type: string; lifecycle: string; usesWorkbookRegister?: boolean; model: string | null; commissionedOn: string | null; status: { current: OperationalStatus; sinceUtc: string; currentChangeId: string | null } }

export interface SelectablePosition { id: string; semanticKey: string; displayName: string; kind: 'serialized' | 'quantityLot'; uom: string; nominalQuantity: number | null; isMajorSparePart: boolean }
export interface Selectable {
  equipmentId: string; code: string; lifecycle: string;
  mains: Array<{ instanceId: string; code: string; name: string; subs: Array<{ instanceId: string; code: string; name: string | null; positions: SelectablePosition[] }> }>;
}

/** Repair-U2ac2 (D-532..D-534): the date floor of a new replacement at a position (GET .../installations). */
export interface DateFloor { latestRecordedOn: string | null; eventFloorOn: string | null; commissionedOn: string | null }

export interface PositionState {
  position: { id: string; semanticKey: string; displayName: string; kind: 'serialized' | 'quantityLot'; uom: string; nominalQuantity: number | null; isMajorSparePart: boolean };
  current: InstallationView[]; newestOpenInstallationId: string | null; knownInstalledQuantity: number; latestEventDate: string | null; emptyState: string | null;
  dateFloor?: DateFloor;
}

export interface StatusSummary {
  current: OperationalStatus; sinceUtc: string; currentChangeId: string | null; reason: string | null; relatedJob: { id: string; number: string; title: string } | null;
  changedBy: Actor | null; durationSeconds: number; source: 'manual';
}

export interface StatusEvent {
  id: string; sequence: number; kind: 'initialization' | 'change'; status: string; previousStatus: string | null; reason: string | null;
  relatedJob: { id: string; number: string; title: string } | null; effectiveUtc: string; effectiveOn: string; recordedBy: Actor | null; current: boolean;
  endedUtc: string | null; durationSeconds: number; legacy: boolean;
}

export interface SpareType { id: string; code: string; name: string; defaultExpectedLifeMonths: number | null; active: boolean }
