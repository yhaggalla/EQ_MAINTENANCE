import type { TargetLevel, SparePartRow } from '../jobs/types';
export interface FleetItem { id: string; code: string; name: string | null; lifecycle: string; dataOrigin: string; status: { current: 'readyForOps' | 'isolated'; sinceUtc: string; currentChangeId: string; reason: string | null; durationSeconds: number }; lastActivityUtc: string; overdueParts: number; openJobs: { pending: number; current: number }; has3dView: boolean }
export interface FleetCounts { all: number; readyForOps: number; isolated: number; sparePartsOverdue: number }
export interface FleetData { generatedUtc: string; refreshSeconds: number; totals: FleetCounts & { readyPercent: number | null }; groups: Array<{ type: { code: string; name: string }; counts: FleetCounts; items: FleetItem[] }> }
export interface EquipmentData extends Omit<FleetItem, 'openJobs' | 'overdueParts' | 'has3dView'> { type: string; model: { id: string; code: string; name: string } | null; scene: { available: boolean; bindingId: string | null; versionId: string | null; reason: string } }
export interface TreePosition { id: string; semanticKey: string; displayName: string; kind: string; state: string; visual: string; nodeKey: string | null; openJobCount: number; current: { summary: string; unknown: boolean } }
export interface TreeSub { instanceId: string; code: string; name: string; openJobCount: number; positions: TreePosition[] }
export interface TreeMain { instanceId: string; code: string; name: string; openJobCount: number; subs: TreeSub[] }
export interface Hierarchy { equipmentId: string; mains: TreeMain[] }
export interface Selection { scope: TargetLevel; targetId: string | null }
export interface CurrentState extends Selection {
  equipmentId: string; tab: string; rows?: SparePartRow[]; notMajorSparePart?: boolean;
  jobs?: Array<{ id: string; number: string; title: string; kind: string; workStatus: string; plannedOn: string | null; completedOn: string | null }>;
  moreCompleted?: boolean;
  attributes?: { commissionedOn: string | null; manufacturer: string | null; serialNumber: string | null } | null;
  currentInstallations?: Array<{ id: string; itemDescription: string; manufacturer: string | null; modelOrPartNumber: string | null; serialNumber: string | null; quantity: number; uom: string }> | null;
  parameters?: Array<{ code: string; label: string; value: string | number | null; unit: string | null; condition: string | null; verification: string | null; sourceNote: string | null; observations: Array<{ value: string | number | null; unit: string | null; condition: string | null; verification: string; drawingNumber: string | null; pdfPage: number | null }> }>;
  sourceReferences?: { available: boolean; reason: string | null; family: Array<{ id: string; title: string; fileName: string }>; position: Array<{ id: string; title: string; fileName: string; pages: number[] }> };
}
