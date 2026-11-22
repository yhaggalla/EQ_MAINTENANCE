import type { ReactNode } from 'react';
import { Navigate, useLocation, useOutletContext, useParams, type RouteObject } from 'react-router';
import type { Session } from '../api/types';
import { Feature } from './features';
import { Landing, RequireFeature, ShellLayout } from './Shell';
import { NotFoundState } from './states';
import { EquipmentDetailPage, EquipmentListPage } from '../admin/EquipmentPages';
import { ModelDetailPage, ModelsPage } from '../admin/ModelPages';
import { AccessPage, AdminLayout, AuditPage, CataloguePage, SparePartsPage } from '../admin/OtherPages';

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

function LandingRoute() {
  return <Landing session={useSessionContext()} />;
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
        { path: 'eq/jobs/spare-parts', element: page('Spare parts condition', Feature.EqJobsView, 'P07') },
        { path: 'eq/jobs/special', element: page('Projects / Special', Feature.EqJobsView, 'P07') },
        { path: 'eq/jobs/special/:jobId', element: page('Special job', Feature.EqJobsView, 'P07') },
        { path: 'eq/jobs/status', element: page('EQ status', Feature.EqJobsView, 'P07B', 'Manual Ready for OPS / Isolated status history.') },

        { path: 'fac/dashboard', element: page('FAC Dashboard', Feature.FacDashboardView, 'P09') },
        { path: 'fac/dashboard/jobs/:jobId', element: page('FAC job (read-only)', Feature.FacDashboardView, 'P09') },
        { path: 'fac/jobs', element: page('FAC Jobs', Feature.FacJobsView, 'P08B') },
        { path: 'fac/jobs/:jobId', element: page('FAC job', Feature.FacJobsView, 'P08B') },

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
            { path: 'fac/*', element: page('FAC settings', Feature.AdminAccess, 'P08B') },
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
