import type { ReactNode } from 'react';
import { Navigate, useLocation, useOutletContext, useParams, type RouteObject } from 'react-router';
import type { Session } from '../api/types';
import { Feature } from './features';
import { Landing, RequireFeature, ShellLayout } from './Shell';
import { NotFoundState } from './states';
import { EquipmentDetailPage, EquipmentListPage } from '../admin/EquipmentPages';
import { ModelDetailPage, ModelsPage } from '../admin/ModelPages';
import { AccessPage, AdminLayout, AuditPage, CataloguePage, SparePartsPage } from '../admin/OtherPages';
import { DocumentPage } from '../files/FileViews';
import { HistoryPart } from '../jobs/HistoryPart';
import { JobDetailPage } from '../jobs/JobDetailPage';
import { SparePartsPart } from '../jobs/SparePartsPart';
import { SpecialJobsPart } from '../jobs/SpecialJobsPart';
import { StatusPart } from '../jobs/StatusPart';
import { FacJobDetailPage } from '../fac/FacJobDetailPage';
import { FacJobsPage } from '../fac/FacJobsPage';
import { FacImportPage, FacListsPage, FacMasterListPage, FacSettingsPage } from '../fac/FacAdminPages';

function useSessionContext(): Session {
  return useOutletContext<Session>();
}

/** Section shell page. Real content arrives with the named phase; this page shows no data and implies no workflow. */
function SectionPage({ title, feature, phase, detail }: { title: string; feature: string; phase: string; detail?: string }) {
  const session = useSessionContext();
  const params = useParams();
  const idText = Object.values(params).filter((v) => v && v !== '*').join(' / ');
  return (
    <RequireFeature feature={feature} session={session}>
      <section className="page" aria-labelledby="page-title">
        <h1 id="page-title">{title}</h1>
        {idText ? <p className="muted">Record: <code>{idText}</code></p> : null}
        <p className="placeholder">
          {detail ?? 'This part of the application is built in a later phase.'} Planned for {phase}. No data is shown here in the foundation build.
        </p>
      </section>
    </RequireFeature>
  );
}

/** Admin pages need admin.access; the server enforces the same feature on every Admin endpoint. */
function AdminGate() {
  const session = useSessionContext();
  return (
    <RequireFeature feature={Feature.AdminAccess} session={session}>
      <AdminLayout />
    </RequireFeature>
  );
}

function JobsGate({ children }: { children: ReactNode }) {
  const session = useSessionContext();
  return <RequireFeature feature={Feature.EqJobsView} session={session}>{children}</RequireFeature>;
}

function FacJobsGate({ children }: { children: ReactNode }) {
  const session = useSessionContext();
  return <RequireFeature feature={Feature.FacJobsView} session={session}>{children}</RequireFeature>;
}

function LandingRoute() {
  return <Landing session={useSessionContext()} />;
}

/** Removed screens have no data or actions. Send saved links to a permitted retained view. */
function RemovedRoute({ admin = false }: { admin?: boolean }) {
  const session = useSessionContext();
  const feature = admin ? Feature.AdminAccess : Feature.EqJobsView;
  return session.access.features.includes(feature)
    ? <Navigate to={admin ? '/admin/eq/equipment' : '/eq/jobs/spare-parts'} replace />
    : <Landing session={session} />;
}

/** Keeps saved prototype links working: old paths redirect client-side with their query values (ARCHITECTURE s6). */
function Legacy({ to }: { to: (params: Record<string, string | undefined>) => string }) {
  const params = useParams();
  const { search } = useLocation();
  const fixed = search.replace(/panel=history/, 'panel=special');
  return <Navigate to={`${to(params)}${fixed}`} replace />;
}

const page = (title: string, feature: string, phase: string, detail?: string): ReactNode => (
  <SectionPage title={title} feature={feature} phase={phase} {...(detail ? { detail } : {})} />
);

export function buildRoutes(banner?: ReactNode): RouteObject[] {
  return [
    {
      path: '/',
      element: <ShellLayout banner={banner} />,
      children: [
        { index: true, element: <LandingRoute /> },

        { path: 'eq/fleet', element: page('EQ Fleet', Feature.EqFleetView, 'P06 and P09', 'Fleet cards, five KPIs and the manual Ready for OPS / Isolated status.') },
        { path: 'eq/equipment/:equipmentId', element: page('Equipment', Feature.EqFleetView, 'P06 and P10', 'Crane view with Spare part status, Projects/Special and Technical tabs.') },
        { path: 'eq/jobs', element: <Navigate to="/eq/jobs/spare-parts" replace /> },
        // P07: the three EQ Jobs parts on real data (the server enforces eq.jobs.view / eq.work / eq.work.admin on every call).
        { path: 'eq/jobs/spare-parts', element: <JobsGate><SparePartsPart /></JobsGate> },
        { path: 'eq/jobs/special', element: <JobsGate><SpecialJobsPart /></JobsGate> },
        // P08: scoped history (Jobs-tab data; the crane view's Open in Jobs links here) and the protected file preview.
        { path: 'eq/jobs/special/history', element: <JobsGate><HistoryPart /></JobsGate> },
        { path: 'eq/jobs/special/:jobId', element: <JobsGate><JobDetailPage /></JobsGate> },
        { path: 'eq/files/:documentId', element: <DocumentPage /> },
        { path: 'eq/jobs/status', element: <JobsGate><StatusPart /></JobsGate> },
        ...['eq/jobs/daily', 'eq/jobs/daily-work', 'eq/jobs/daily-jobs', 'eq/jobs/cmms', 'jobs/daily', 'jobs/daily-work', 'jobs/daily-jobs', 'cmms', 'cmms/*'].map((path) => ({ path, element: <RemovedRoute /> })),
        ...['admin/cmms', 'admin/cmms/*', 'admin/eq/cmms', 'admin/eq/cmms/*', 'admin/eq/sync', 'admin/eq/sync/*'].map((path) => ({ path, element: <RemovedRoute admin /> })),

        { path: 'fac/dashboard', element: page('FAC Dashboard', Feature.FacDashboardView, 'P09') },
        { path: 'fac/dashboard/jobs/:jobId', element: page('FAC job (read-only)', Feature.FacDashboardView, 'P09') },
        // P08B: FAC Jobs tab on real data (the server enforces fac.jobs.view / fac.work / fac.work.admin on every call).
        { path: 'fac/jobs', element: <FacJobsGate><FacJobsPage /></FacJobsGate> },
        { path: 'fac/jobs/:jobId', element: <FacJobsGate><FacJobDetailPage /></FacJobsGate> },

        {
          path: 'admin',
          element: <AdminGate />,
          children: [
            { index: true, element: <Navigate to="/admin/eq/equipment" replace /> },
            { path: 'access', element: <AccessPage /> },
            { path: 'eq', element: <Navigate to="/admin/eq/equipment" replace /> },
            { path: 'eq/equipment', element: <EquipmentListPage /> },
            { path: 'eq/equipment/:equipmentId', element: <EquipmentDetailPage /> },
            { path: 'eq/models', element: <ModelsPage /> },
            { path: 'eq/models/:modelId', element: <ModelDetailPage /> },
            { path: 'eq/models/:modelId/:part', element: <ModelDetailPage /> },
            { path: 'eq/catalogue', element: <CataloguePage /> },
            { path: 'eq/spare-parts', element: <SparePartsPage /> },
            { path: 'eq/audit', element: <AuditPage /> },
            { path: 'eq/*', element: <NotFoundState /> },
            { path: 'fac', element: <Navigate to="/admin/fac/master-list" replace /> },
            { path: 'fac/master-list', element: <FacMasterListPage /> },
            { path: 'fac/import', element: <FacImportPage /> },
            { path: 'fac/lists', element: <FacListsPage /> },
            { path: 'fac/settings', element: <FacSettingsPage /> },
            { path: 'fac/*', element: <NotFoundState /> },
          ],
        },

        { path: 'fleet', element: <Legacy to={() => '/eq/fleet'} /> },
        { path: 'equipment/:equipmentId', element: <Legacy to={(p) => `/eq/equipment/${p.equipmentId ?? ''}`} /> },
        { path: 'jobs', element: <Legacy to={() => '/eq/jobs/special'} /> },
        { path: 'jobs/:jobId', element: <Legacy to={(p) => `/eq/jobs/special/${p.jobId ?? ''}`} /> },

        { path: '*', element: <NotFoundState /> },
      ],
    },
  ];
}
