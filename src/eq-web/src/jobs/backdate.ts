import type { Session } from '../api/types';
import type { DateFloor } from './types';

/**
 * Repair-U2ac (D-528) / Repair-U2ac2 (D-532..D-534): how a replacement date relates to the part's date floor. Presentation hint
 * only; the server rechecks.
 * - none: on or after the latest recorded date (or no date / no floor).
 * - backdated: before the latest recorded date but not before an app event's date: a reason and a leader (or an approval).
 * - belowEvent: before the latest app installation event (or corrected) date: refused for everyone.
 * - beforeCommissioning: back-dated and before the equipment's Commissioned on: refused for everyone.
 */
export type BackdateKind = 'none' | 'backdated' | 'belowEvent' | 'beforeCommissioning';

export function classifyBackdate(date: string, floor: Partial<DateFloor> | null | undefined): BackdateKind {
  const latest = floor?.latestRecordedOn;
  if (!date || !latest || date >= latest) return 'none';
  if (floor?.eventFloorOn && date < floor.eventFloorOn) return 'belowEvent';
  if (floor?.commissionedOn && date < floor.commissionedOn) return 'beforeCommissioning';
  return 'backdated';
}

/** Admin, HOD or EQ Section Head: records a back-dated EQ replacement directly with a reason (D-528, D-531, D-534). */
export function isEqLeader(session: Session): boolean {
  return session.roles.includes('eq-maintenance:admin') || session.engineering?.level === 'hod'
    || (session.engineering?.section === 'EQ' && session.engineering.level === 'sectionHead');
}
