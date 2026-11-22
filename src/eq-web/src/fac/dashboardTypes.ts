import type { FacJob } from './types';
export interface DashboardRow { group: string; job: FacJob; progress: { completed: number; target: number; percent: number }; due: { label: string; days: number | null; dueOn: string | null } }
export interface DashboardData {
  generatedUtc: string; businessDate: string; dataVersion: number;
  settings: { refreshSeconds: number; scrollPixelsPerSecond: number; reducedMotionPageSeconds: number; dueSoonDays: number };
  kpis: { totalActive: number; completedThisCycle: number; inProgress: number; onHold: number; overdue: number; dueSoon: number; onTimePercent30d: number | null; onTimeBasis: { onTime: number; total: number }; todaysChecks: { done: number; total: number } };
  lanes: Array<{ discipline: { code: string; name: string }; completionPercent: number | null; counts: { active: number; completed: number }; rows: DashboardRow[] }>;
  ticker: Array<{ utc: string; who: string; job: { id: string; name: string }; kind: string; quantity: number | null }>;
  latestProof: Array<{ photoId: string; thumbUrl: string; job: { id: string; name: string }; workDate: string; who: string }>;
  dueLoad: { excludes: string; weeks: Array<{ weekStart: string; byDiscipline: Record<string, number> }> };
  completionTrend: { weeks: Array<{ weekStart: string; weekEnd: string; byDiscipline: Record<string, number> }> };
}
