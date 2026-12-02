import type { TargetLevel, SparePartRow } from '../jobs/types';
export interface FleetItem { id: string; code: string; name: string | null; lifecycle: string; dataOrigin: string; status: { current: 'readyForOps' | 'isolated'; sinceUtc: string; currentChangeId: string; reason: string | null; durationSeconds: number }; lastActivityUtc: string; overdueParts: number; openJobs: { pending: number; current: number }; has3dView: boolean }
export interface FleetCounts { all: number; readyForOps: number; isolated: number; sparePartsOverdue: number }
export interface FleetData { generatedUtc: string; refreshSeconds: number; totals: FleetCounts & { readyPercent: number | null }; groups: Array<{ type: { code: string; name: string }; counts: FleetCounts; items: FleetItem[] }> }
export interface EquipmentData extends Omit<FleetItem, 'openJobs' | 'overdueParts' | 'has3dView'> { type: string; model: { id: string; code: string; name: string } | null; scene: { available: boolean; bindingId: string | null; versionId: string | null; reason: string } }
export interface TreePosition { id: string; semanticKey: string; displayName: string; kind: string; state: string; visual: string; nodeKey: string | null; openJobCount: number; current: { summary: string; unknown: boolean } }
export interface TreeSub { instanceId: string; code: string; name: string; openJobCount: number; positions: TreePosition[] }
export interface TreeMain { instanceId: string; code: string; name: string; openJobCount: number; subs: TreeSub[] }
export interface WorkbookItem { key: string; name: string; positionId: string | null; excel: boolean; major: boolean; tag: string | null; workbookRow: number | null; anchorKey: string | null }
export interface WorkbookGroup { id: string; name: string; groups: WorkbookGroup[]; items: WorkbookItem[]; anchorKey?: string | null; legacySubCode?: string | null }
export interface Hierarchy { equipmentId: string; mains: TreeMain[]; workbook?: WorkbookGroup[] | null }
export interface Selection { scope: TargetLevel | 'group' | 'item'; targetId: string | null }
export interface CurrentState extends Selection {
  scope: Exclude<Selection['scope'], 'item'>;
  equipmentId: string; equipmentType?: string; tab: string; rows?: SparePartRow[]; notMajorSparePart?: boolean; readOnly?: boolean;
  jobs?: Array<{ id: string; number: string; title: string; kind: string; workStatus: string; plannedOn: string | null; completedOn: string | null;
    equipmentTypeCode?: string | null; target?: { level: string; mainInstanceId: string | null; subInstanceId: string | null; partPositionId: string | null } }>;
  moreCompleted?: boolean;
  attributes?: { commissionedOn: string | null; manufacturer: string | null; serialNumber: string | null } | null;
  currentInstallations?: Array<{ id: string; itemDescription: string; manufacturer: string | null; modelOrPartNumber: string | null; serialNumber: string | null; quantity: number; uom: string }> | null;
  componentPositions?: Array<{ id: string; name: string; semanticKey: string; workbookRow: number | null }> | null;
  component?: { specification: string | null; quantity: number | null; brand: string | null; serialNumber?: string | null; manualPage?: string | null } | null;
  parameters?: Array<{ code: string; label: string; value: string | number | null; unit: string | null; condition: string | null; verification: string | null; sourceNote: string | null; observations: Array<{ value: string | number | null; unit: string | null; condition: string | null; verification: string; drawingNumber: string | null; pdfPage: number | null }> }>;
  sourceReferences?: { available: boolean; reason: string | null; family: import('../files/FileViews').DrawingItem[]; position: import('../files/FileViews').DrawingItem[] };
}
