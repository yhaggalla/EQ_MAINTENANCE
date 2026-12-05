import type { ReactNode } from 'react';
import { ApprovalsPage } from '../approvals/ApprovalsPage';
import { Navigate, useLocation, useOutletContext, useParams, type RouteObject } from 'react-router';
import type { Session } from '../api/types';
import { Feature } from './features';
import { Landing, RequireFeature, ShellLayout } from './Shell';
import { NotFoundState } from './states';
import { EquipmentDetailPage, EquipmentEditorPage, EquipmentListPage } from '../admin/EquipmentPages';
import { ComponentHierarchyPage } from '../admin/ComponentHierarchyPage';
import { ModelDetailPage, ModelsPage } from '../admin/ModelPages';
import { OrgChartPage } from '../admin/OrgChartPage';
import { AccessPage, AdminLayout, AuditPage, CataloguePage, SparePartsPage, SpecificationsRedirect } from '../admin/OtherPages';
import { DocumentPage } from '../files/FileViews';
import { JobDetailPage } from '../jobs/JobDetailPage';
import { SparePartsPart } from '../jobs/SparePartsPart';
import { SpecialJobsPart } from '../jobs/SpecialJobsPart';
import { StatusPart } from '../jobs/StatusPart';
import { TechnicalPart } from '../jobs/TechnicalPart';
import { FacJobDetailPage } from '../fac/FacJobDetailPage';
import { FacJobsPage } from '../fac/FacJobsPage';
import { FacImportPage, FacMasterListPage, FacSettingsPage } from '../fac/FacAdminPages';
import { FleetPage } from '../fleet/FleetPage';
import { EquipmentPage } from '../fleet/EquipmentPage';
import { FacDashboardPage } from '../fac/FacDashboardPage';

function useSessionContext(): Session {
  return useOutletContext<Session>();
}

function ViewGate({ feature, children }: { feature: string; children: ReactNode }) {
  const session = useSessionContext();
  return <RequireFeature feature={feature} session={session}>{children}</RequireFeature>;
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

function LegacyHistory() {
  const params = new URLSearchParams(useLocation().search);
  if (!params.has('scope') && !params.has('target')) params.set('scope', 'equipment');
  return <Navigate to={{ pathname: '/eq/jobs/special', search: params.toString() }} replace />;
}

export function buildRoutes(banner?: ReactNode): RouteObject[] {
  return [
    {
      path: '/',
      element: <ShellLayout banner={banner} />,
      children: [
        { index: true, element: <LandingRoute /> },
        { path: 'approvals', element: <ApprovalsPage /> },

        { path: 'eq/fleet', element: <ViewGate feature={Feature.EqFleetView}><FleetPage /></ViewGate> },
        { path: 'eq/equipment/:equipmentId', element: <ViewGate feature={Feature.EqFleetView}><EquipmentPage /></ViewGate> },
        { path: 'eq/jobs', element: <Navigate to="/eq/jobs/spare-parts" replace /> },
        // P07: the three EQ Jobs parts on real data (the server enforces eq.jobs.view / eq.work / eq.work.admin on every call).
        { path: 'eq/jobs/spare-parts', element: <JobsGate><SparePartsPart /></JobsGate> },
        { path: 'eq/jobs/special', element: <JobsGate><SpecialJobsPart /></JobsGate> },
        // P08: scoped history (Jobs-tab data; the crane view's Open in Jobs links here) and the protected file preview.
        { path: 'eq/jobs/special/history', element: <JobsGate><LegacyHistory /></JobsGate> },
        { path: 'eq/jobs/special/:jobId', element: <JobsGate><JobDetailPage /></JobsGate> },
        { path: 'eq/files/:documentId', element: <DocumentPage /> },
        { path: 'eq/jobs/status', element: <JobsGate><StatusPart /></JobsGate> },
        // U2-C02: EQ Jobs > Technical data (U1-approved fourth tab; the server enforces eq.jobs.view to read and eq.work to record).
        { path: 'eq/jobs/technical', element: <JobsGate><TechnicalPart /></JobsGate> },
        ...['eq/jobs/daily', 'eq/jobs/daily-work', 'eq/jobs/daily-jobs', 'eq/jobs/cmms', 'jobs/daily', 'jobs/daily-work', 'jobs/daily-jobs', 'cmms', 'cmms/*'].map((path) => ({ path, element: <RemovedRoute /> })),
        ...['admin/cmms', 'admin/cmms/*', 'admin/eq/cmms', 'admin/eq/cmms/*', 'admin/eq/sync', 'admin/eq/sync/*'].map((path) => ({ path, element: <RemovedRoute admin /> })),

        { path: 'fac/dashboard', element: <ViewGate feature={Feature.FacDashboardView}><FacDashboardPage /></ViewGate> },
        { path: 'fac/dashboard/jobs/:jobId', element: <ViewGate feature={Feature.FacDashboardView}><FacJobDetailPage dashboard /></ViewGate> },
        // P08B: FAC Jobs tab on real data (the server enforces fac.jobs.view / fac.work / fac.work.admin on every call).
        { path: 'fac/jobs', element: <FacJobsGate><FacJobsPage /></FacJobsGate> },
        { path: 'fac/jobs/:jobId', element: <FacJobsGate><FacJobDetailPage /></FacJobsGate> },

        {
          path: 'admin',
          element: <AdminGate />,
          children: [
            { index: true, element: <Navigate to="/admin/eq/equipment" replace /> },
            { path: 'access', element: <AccessPage /> },
            { path: 'access/org-chart', element: <OrgChartPage /> },
            { path: 'eq', element: <Navigate to="/admin/eq/equipment" replace /> },
            { path: 'eq/equipment', element: <EquipmentListPage /> },
            { path: 'eq/equipment/:equipmentId', element: <EquipmentDetailPage /> },
            { path: 'eq/positions', element: <EquipmentEditorPage editor="positions" /> },
            { path: 'eq/scene-bindings', element: <EquipmentEditorPage editor="bindings" /> },
            { path: 'eq/bindings', element: <Legacy to={() => '/admin/eq/scene-bindings'} /> },
            { path: 'eq/models', element: <ModelsPage /> },
            { path: 'eq/models/:modelId', element: <ModelDetailPage /> },
            { path: 'eq/models/:modelId/:part', element: <ModelDetailPage /> },
            { path: 'eq/catalogue', element: <CataloguePage /> },
            { path: 'eq/component-hierarchy', element: <ComponentHierarchyPage /> },
            // U2-C04: the U1 Admin navigation has Specifications at section level; it opens the model family's source parameters.
            { path: 'eq/parameters', element: <SpecificationsRedirect /> },
            { path: 'eq/catalog', element: <Navigate to="/admin/eq/catalogue" replace /> },
            { path: 'eq/spare-parts', element: <SparePartsPage /> },
            { path: 'eq/audit', element: <AuditPage /> },
            { path: 'eq/*', element: <NotFoundState /> },
            { path: 'fac', element: <Navigate to="/admin/fac/master-list" replace /> },
            { path: 'fac/master-list', element: <FacMasterListPage /> },
            { path: 'fac/import', element: <FacImportPage /> },
            // Repair-U2c F6: the U1 navigation has one "Lists and settings" page; the earlier lists link opens it.
            { path: 'fac/lists', element: <Navigate to="/admin/fac/settings" replace /> },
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
