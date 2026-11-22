/** FAC shapes (API_CONTRACT s4.22-s4.26). Presentation only; the server computes every status, flag and due date. */
export type FacStatus = 'pending' | 'inProgress' | 'onHold' | 'completed';
export type FacKind = 'recurring' | 'oneTime' | 'continuous';
export type FacFlag = 'overdue' | 'dueSoon';

export interface FacJob {
  id: string;
  number: string;
  version: string;
  discipline: { code: string; name: string };
  type: { code: string; name: string; icon: string };
  name: string;
  frequency: { code: string; label: string } | null;
  quantity: number;
  kind: FacKind;
  pic: { profileId: string | null; name: string } | null;
  mode: 'inHouse' | 'outsource' | null;
  state: 'active' | 'closed' | 'deactivated';
  status: FacStatus;
  flags: FacFlag[];
  holdReason: string | null;
  currentCycle: {
    id: string | null; version: string | null; basis: 'rolling' | 'period'; periodStart: string | null; periodEnd: string | null;
    dueOn: string | null; dueBasis: string; noDueReason: string | null; daysOverdue: number | null; dueInDays: number | null;
    completedQuantity: number; targetQuantity: number; percent: number; sequence: number | null; awaitingConfirmation: boolean;
    progressQuantity: number; progressTargetQuantity: number;
  };
  lastDoneOn: string | null;
  openingLastDoneOn: string | null;
  canEditLastDoneOn: boolean;
  jobPicture: { photoId: string; thumbUrl: string; fullUrl: string } | null;
  remarks: string | null;
  origin: 'facImport' | 'user' | 'developmentFixture';
  sourceRow: number | null;
  sourceSplitIndex: number | null;
  updatedUtc: string;
  statusChangedUtc: string | null;
  showOnDashboard: boolean;
  doneAction: 'doneToday' | 'doneThisWeek' | null;
  nextDueRequired: boolean;
  createdByProfileId: string | null;
  hasProgress: boolean;
}

export interface FacList {
  items: FacJob[];
  nextCursor: string | null;
  total: number;
  totals: Record<string, number>;
  businessDate: string;
  dueSoonDays: number;
}

export interface FacPhotoView {
  photoId: string; purpose: string; state: 'active' | 'replaced' | 'removed'; width: number; height: number;
  uploadedBy: { profileId: string; displayName: string }; uploadedUtc: string; thumbUrl: string | null; fullUrl: string | null;
  removal: { by: { displayName: string } | null; utc: string; reason: string } | null; canRemove: boolean;
}

export type FacTimelineEntry =
  | { entry: 'update'; id: string; ordinal: number; utc: string; who: { displayName: string } | null; kind: string; quantity: number; workDate: string; note: string | null;
      completesCycle: boolean; state: string; undoneUtc: string | null; cycleSequence: number; photos: FacPhotoView[]; canUndo: boolean }
  | { entry: 'hold' | 'release'; id: string; utc: string; who: { displayName: string } | null; reason: string | null; imported: boolean }
  | { entry: 'correction'; id: string; utc: string; who: { displayName: string } | null; reason: string; cycleSequence: number; items: Array<{ entity: string; field: string; before: unknown; after: unknown }> }
  | { entry: 'master'; id: number; utc: string; who: { displayName: string } | null; action: string; reason: string | null; before: unknown; after: unknown };

export interface FacCycleView {
  id: string; sequence: number; basis: string; periodStart: string | null; periodEnd: string | null; dueOn: string | null; dueBasis: string; periodOrDue: string | null;
  completedOn: string | null; completedQuantity: number; targetQuantity: number; workState: string; onTime: 'onTime' | 'late' | 'missed' | 'noDueDate'; lateDays: number | null; version: string;
}

export interface FacDetail {
  job: FacJob;
  timeline: FacTimelineEntry[];
  previousCycles: FacCycleView[];
  moreCycles: boolean;
  jobPictures: FacPhotoView[];
  readOnly: boolean;
}

export interface FacLists {
  disciplines: Array<{ code: string; name: string }>;
  types: Array<{ code: string; name: string; icon: string }>;
  frequencies: Array<{ code: string; label: string; kind: string; intervalMonths: number | null; intervalDays: number | null; cycleBasis: string }>;
  picUsers: Array<{ profileId: string; displayName: string }>;
  picNames: Array<{ token: string; name: string }>;
  dueSoonDays: number;
  businessDate: string;
}
