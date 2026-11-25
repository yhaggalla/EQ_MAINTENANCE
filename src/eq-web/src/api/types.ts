export type RoleCode = 'eq-maintenance:admin' | 'eq-maintenance:management' | 'eq-maintenance:eq-team' | 'eq-maintenance:fac-team';

export type SectionCode = 'eq' | 'fac';
export type EngineeringLevel = 'user' | 'sectionHead' | 'hod';

export interface SessionSection {
  code: SectionCode;
  tabs: Array<'fleet' | 'jobs' | 'dashboard'>;
}

/** GET /session (API_CONTRACT s4.1). Presentation hint only; the server rechecks every request. */
export interface Session {
  application: { code: 'eq-maintenance'; pathBase: string; displayName: string; apiVersion: 'v1' };
  profile: { profileId: string; userName: string; displayName: string; email: string | null };
  roles: RoleCode[];
  engineering?: { department: string; section: 'EQ' | 'FAC' | null; level: EngineeringLevel; approvals: boolean };
  access: {
    policyVersion: number;
    features: string[];
    sections: SessionSection[];
    admin: boolean;
    noAccess: boolean;
    defaultLanding: string | null;
  };
  capabilities: Record<string, boolean>;
  settings: { fleetRefreshSeconds: number; businessTimeZone: string; sessionRefreshSeconds: number; facDashboardRefreshSeconds: number; maxEvidenceBytes?: number };
  businessDate: string;
  serverTimeUtc: string;
}
