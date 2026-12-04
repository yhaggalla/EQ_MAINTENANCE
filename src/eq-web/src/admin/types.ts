/** Admin API shapes (API_CONTRACT s4.12-s4.21 as implemented in P06). Codes are strings; null means unknown. */

export type OperationalStatus = 'readyForOps' | 'isolated';

export interface Actor { profileId: string; displayName: string }

export interface EquipmentType { id: string; code: string; name: string; active: boolean; sortOrder: number; origin: string; version: string }

export interface SceneVersionRef { id: string; sceneModelCode: string; version: number; revision: number | null; status: string; registeredUtc: string }

export interface EquipmentModel {
  id: string; code: string; name: string; description: string | null; status: 'draft' | 'active' | 'retired'; templateRevision: number; origin: string;
  type: { id: string; code: string; name: string }; version: string;
  counts: { draftTemplates: number; confirmedTemplates: number; deactivatedTemplates: number; applicableSubs: number; associatedEquipment: number };
  sceneVersions: SceneVersionRef[];
}

export interface EquipmentRow {
  id: string; code: string; name: string | null; type: { id: string; code: string; name: string };
  model: { id: string; code: string; name: string; status: string } | null; modelAssociation: 'unassigned' | 'verified'; modelAssociationNote: string | null;
  lifecycle: 'active' | 'retired'; retiredReason: string | null; serialNumber: string | null; manufacturer: string | null; commissionedOn: string | null;
  status: { current: OperationalStatus; sinceUtc: string; currentChangeId: string | null; reason: string | null; changedBy: Actor | null; source: 'manual' };
  positions: { draft: number; active: number; deactivated: number }; dataOrigin: string; lastActivityUtc: string; version: string;
  /** Open (pending or current) special jobs, including shared type-wide jobs while active (Repair-U2c F6). */
  openJobs: number;
}

export interface PositionView {
  id: string; semanticKey: string; displayName: string; kind: 'serialized' | 'quantityLot'; category: string | null; uom: string; nominalQuantity: number | null;
  state: 'draft' | 'active' | 'deactivated'; positionTemplateId: string | null; sources: unknown; isMajorSparePart: boolean; sparePartTypeId: string | null;
  expectedLifeMonthsOverride: number | null; referenced: boolean; hasHistory: boolean; keyFrozen: boolean; version: string;
}

export interface Structure {
  equipmentId: string; code: string; templateRevision: number | null; modelAssociation: string;
  mains: Array<{ instanceId: string; code: string; name: string; state: string; definitionActive: boolean;
    subs: Array<{ instanceId: string; subDefinitionId: string; code: string; name: string | null; state: string; definitionActive: boolean; reserved: boolean; positions: PositionView[] }> }>;
}

export interface MainDefinition { id: string; code: string; name: string; description: string | null; sourceName: string | null; active: boolean; origin: string; sourceLine: number | null; version: string }
export interface SubDefinition {
  id: string; code: string; mainDefinitionId: string; mainCode: string; name: string | null; sourceName: string | null; description: string | null;
  sourceDescription: string | null; active: boolean; reserved: boolean; nameDecision: string; nameLocked: boolean; origin: string; sourceLine: number | null; version: string;
}
export interface Catalogue {
  unassignedMainCodes: string[]; mains: MainDefinition[]; subs: SubDefinition[];
  counts: { referenceMain: number; referenceSub: number; referenceActiveSub: number; reserved: number; adminMain: number; adminSub: number };
}

export interface ApplicabilityEntry {
  subDefinitionId: string; code: string; name: string | null; mainCode: string; mainName: string; active: boolean; reserved: boolean;
  state: 'applicable' | 'notApplicable' | 'unknown'; stored: boolean; note: string | null; sourceReference: string | null; templatesUsing: number;
}
export interface Applicability { model: { id: string; code: string; version: string; templateRevision: number }; entries: ApplicabilityEntry[] }

export interface TemplateSourceRef { drawing?: string; pdfPage?: number | null; note?: string }
export interface TemplateView {
  id: string; semanticKey: string; subDefinitionId: string; subCode: string; subName: string | null; mainCode: string; mainName: string; displayName: string;
  kind: 'serialized' | 'quantityLot'; category: string | null; uom: string; nominalQuantity: number | null;
  sources: { origin?: string; nodeKey?: string; sceneVersion?: number; manifestRevision?: number; label?: string; reference?: string | null;
    provenance?: { kind?: string; sources?: TemplateSourceRef[] } | null };
  status: 'draft' | 'confirmed' | 'deactivated'; sortOrder: number; sparePartTypeId: string | null; applicability: string; instantiatedPositions: number; version: string;
}
export interface TemplateList { model: { id: string; code: string; status: string; templateRevision: number; version: string }; templates: TemplateView[] }

export interface ParameterItem {
  code: string; label: string; unit: string | null; use: 'major' | 'technical'; dataType: 'number' | 'text'; origin: string; condition: string | null;
  effective: { value: number | string | null; unit: string | null; condition: string | null; basis: string }; conflict: boolean;
  observations: Array<{ id: string; value: number | string; unit: string | null; condition: string | null; drawingNumber: string | null; pdfPage: number | null; verification: string;
    sources: Array<{ documentNumber: string; pdfPage: number | null; locator: string | null }> }>;
  decision: { id: string; reason: string; sourceNote: string | null; basis: string; selectedObservationId: string | null; by: Actor; utc: string } | null;
  history: Array<{ id: string; value: number | string; unit: string | null; reason: string; decidedUtc: string }>;
}
export interface ModelParameters { model: { id: string; code: string; name: string }; note: string; conflicts: number; items: ParameterItem[] }

export interface InstantiationPlan {
  templateRevision: number;
  additions: { mainInstances: Array<{ code: string; name: string }>; subInstances: Array<{ code: string; name: string; applicability: string }>;
    positions: Array<{ templateId: string; semanticKey: string; displayName: string; subCode: string; kind: string }> };
  unchangedExisting: { mainInstances: number; subInstances: number };
  unknownApplicabilityNeedingDecision: Array<{ subDefinitionId: string; code: string; name: string }>;
  note: string;
}

export interface SparePartType { id: string; code: string; name: string; defaultExpectedLifeMonths: number | null; active: boolean; sortOrder: number; version: string }
export interface EqSettings { sparePartDueSoonDays: number; fleetRefreshSeconds: number; stored: boolean; version: string | null }

export interface AccessCell {
  roleCode: string; featureKey: string; state: 'fixedOn' | 'notAllowed' | 'toggle'; isOn: boolean; isDefault: boolean; defaultOn: boolean;
  updatedBy: Actor | null; updatedUtc: string | null;
}
export interface AccessMatrix { version: number; policyVersion: number; roles: Array<{ code: string; label: string }>; features: Array<{ key: string; label: string }>; cells: AccessCell[] }
export interface AccessChange { id: number; policyVersion: number; roleCode: string; featureKey: string; oldIsOn: boolean; newIsOn: boolean; reason: string | null; actor: Actor; occurredUtc: string }

export interface BindingSummary {
  id: string; sceneModelVersionId: string; status: 'draft' | 'active' | 'superseded'; createdUtc: string; activatedUtc: string | null;
  entries: Record<string, number>; report: BindingReport; version: string;
}
export interface BindingReport {
  ok: boolean; exactKeyProposals: number; adminMappings: number; noVisual: number; hotspots: number; unaccountedPositions: string[]; unaccountedCount: number;
  orphans: string[]; changed: string[]; unboundPositionNodes: number; errors: string[]; errorCount: number;
  /** Repair-U2ad (absent on older reports): defaults of a validation without mappings and noVisual. */
  defaultsApplied?: boolean; carriedMappings?: number; carriedNoVisual?: number; workbookNoVisual?: number;
  carriedSkipped?: string[]; carriedSkippedCount?: number;
  /** Repair-U2ae (D-544): QC workbook-list rows bound to an existing model part through the alias list. */
  aliasMappings?: number; aliasSkipped?: string[]; aliasSkippedCount?: number;
}

export interface AuditItem { id: number; occurredUtc: string; action: string; entityType: string; entityId: string; equipmentId: string | null; actor: Actor | null; reason: string | null; before: string | null; after: string | null }
