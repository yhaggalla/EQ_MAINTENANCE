import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';
import type { AdminClient, EqDataSource } from '../api/dataSource';
import { ApiError } from '../api/errors';
import type { RoleCode, Session } from '../api/types';
import { createEqQueryClient } from '../app/App';
import { DataSourceContext } from '../app/DataSourceContext';
import { buildRoutes } from '../app/routes';
import { documentContentUrl } from '../app/paths';

// P08 UI: work evidence on the job record, scoped history in EQ Jobs and the protected file preview.
const EQ_TEAM = ['eq.fleet.view', 'eq.jobs.view', 'eq.work', 'fac.dashboard.view', 'fac.jobs.view', 'export.excel'];
const MANAGEMENT = ['eq.fleet.view', 'eq.jobs.view', 'fac.dashboard.view', 'fac.jobs.view', 'export.excel'];
const ME = '22222222-2222-4222-8222-222222222222';
const DOC = '33333333-3333-4333-8333-333333333333';
const E1 = '44444444-4444-4444-8444-444444444444';

function session(role: RoleCode, features: string[]): Session {
  return {
    application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' },
    profile: { profileId: ME, userName: 'u', displayName: 'Test User', email: null },
    roles: [role],
    access: { policyVersion: 1, features, sections: [{ code: 'eq', tabs: ['fleet', 'jobs'] }], admin: false, noAccess: false, defaultLanding: '/eq/fleet' },
    capabilities: {},
    settings: { fleetRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo', sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60, maxEvidenceBytes: 1024 * 1024 },
    businessDate: '2026-11-22',
    serverTimeUtc: '2026-11-22T00:00:00.000Z',
  };
}

/** Routes are matched by exact path first, then by the longest matching prefix. */
function client(routes: Record<string, unknown | ((path: string) => unknown)>, extra: Partial<AdminClient> = {}): AdminClient {
  return {
    get: vi.fn(async (path: string) => {
      const base = path.split('?')[0]!;
      const key = routes[path] !== undefined ? path : Object.keys(routes).filter((k) => base.startsWith(k)).sort((a, b) => b.length - a.length)[0];
      if (!key) throw new ApiError(404, 'not_found', `no stub for ${path}`);
      const v = routes[key];
      if (v instanceof ApiError) throw v;
      return typeof v === 'function' ? (v as (p: string) => unknown)(path) : v;
    }) as AdminClient['get'],
    command: vi.fn(async () => ({})) as unknown as AdminClient['command'],
    ...extra,
  };
}

function mount(path: string, work: AdminClient, s: Session = session('eq-maintenance:eq-team', EQ_TEAM)) {
  const ds: EqDataSource = { getSession: async () => s, work };
  const router = createMemoryRouter(buildRoutes(), { initialEntries: [path] });
  render(
    <DataSourceContext.Provider value={ds}>
      <QueryClientProvider client={createEqQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </DataSourceContext.Provider>,
  );
  return router;
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const actor = { profileId: ME, displayName: 'Test User' };
const attachment = { id: 'a1', jobId: 'j1', documentId: DOC, fileName: 'report.pdf', contentType: 'application/pdf', byteLength: 2048, sha256: 'ab'.repeat(32), caption: 'Inspection', replacementLineId: null, uploadedBy: actor, uploadedUtc: '2026-11-21T03:00:00Z', state: 'active', removal: null };
const job = (over: object = {}) => ({
  id: 'j1', number: 'EQJ-2026-000001', version: 'jv1', equipment: { id: E1, code: 'QC01', type: 'QC' }, equipmentTypeCode: null,
  target: { level: 'equipment', mainInstanceId: null, subInstanceId: null, partPositionId: null, breadcrumb: [{ level: 'equipment', id: E1, code: 'QC01', name: 'QC01' }] },
  kind: 'repair', title: 'Gearbox check', workStatus: 'current', isCancelled: false, priority: null, plannedOn: null, completedOn: null, responsiblePerson: null,
  createdBy: actor, createdUtc: '2026-11-21T03:00:00Z', createdOn: '2026-11-21', updatedUtc: '2026-11-21T03:00:00Z', lineCount: 0, committedLineCount: 0,
  progressPercent: null, progressUpdatedOn: null, progressNote: null, showOnDashboard: true, reopenCount: 0,
  description: null, completion: null, cancellation: null, lines: [], progress: [], corrections: [], members: null, attachments: [attachment], ...over,
});

describe('Work evidence on the job record', () => {
  it('lists evidence with protected view/download links and uploads multipart with one idempotency key', async () => {
    const upload = vi.fn(async () => attachment);
    mount('/eq/jobs/special/j1', client({ '/jobs/j1': job() }, { upload: upload as unknown as AdminClient['upload'] }));
    const table = await screen.findByTestId('job-evidence');
    expect(within(table).getByText('report.pdf')).toBeTruthy();
    expect(within(table).getByRole('link', { name: 'Download' }).getAttribute('href')).toBe(`/eq-maintenance/api/v1/documents/${DOC}/content?disposition=attachment`);
    expect(within(table).getByRole('link', { name: 'View' }).getAttribute('href')).toBe(`/eq/files/${DOC}`);
    const input = screen.getByLabelText(/File \(JPG, PNG or PDF\)/) as HTMLInputElement;
    // Early hints only (the server rechecks): wrong type and oversized files are not sent.
    fireEvent.change(input, { target: { files: [new File(['x'], 'tool.exe')] } });
    expect(await screen.findByText('Only JPG, PNG or PDF files can be attached.')).toBeTruthy();
    fireEvent.change(input, { target: { files: [new File([new Uint8Array(1024 * 1024 + 1)], 'big.pdf')] } });
    expect(await screen.findByText('The file is larger than 1 MiB.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Attach' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(input, { target: { files: [new File(['%PDF-1.4'], 'ok.pdf', { type: 'application/pdf' })] } });
    fireEvent.change(screen.getByLabelText('Caption (optional)'), { target: { value: 'After repair' } });
    fireEvent.click(screen.getByRole('button', { name: 'Attach' }));
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    const [path, form, key] = upload.mock.calls[0] as unknown as [string, FormData, string];
    expect(path).toBe('/jobs/j1/attachments');
    expect((form.get('file') as File).name).toBe('ok.pdf');
    expect(form.get('caption')).toBe('After repair');
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('is read-only for Management: evidence is visible and downloadable but there is no upload or remove', async () => {
    mount('/eq/jobs/special/j1', client({ '/jobs/j1': job() }), session('eq-maintenance:management', MANAGEMENT));
    const table = await screen.findByTestId('job-evidence');
    expect(within(table).getByRole('link', { name: 'Download' })).toBeTruthy();
    expect(screen.queryByLabelText(/File \(JPG, PNG or PDF\)/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    expect(screen.getByText('Read-only: evidence can be viewed and downloaded.')).toBeTruthy();
  });
});

const emptyHistory = (over: object = {}) => ({
  equipmentId: E1, scope: 'equipment', targetId: null, equipment: { id: E1, code: 'QC01', name: null, type: 'QC', lifecycle: 'active' },
  target: { level: 'equipment', breadcrumb: [{ level: 'equipment', id: E1, code: 'QC01', name: 'QC01' }], isMajorSparePart: false, positionState: null },
  counts: { openJobs: 0, completedJobs: 0, installationEvents: 0 }, openJobs: [], completedJobs: { items: [], nextCursor: null, total: 0 },
  position: null, installationEvents: null, statusChanges: [], status: null, emptyState: 'noWorkRecorded', ...over,
});

describe('Scoped history in EQ Jobs', () => {
  it('shows an empty selection as No work recorded without any originality or health claim', async () => {
    const router = mount(`/eq/jobs/special/history?equipment=${E1}&cancelled=1`, client({
      '/jobs': { items: [], total: 0 },
      [`/equipment/${E1}/history`]: emptyHistory(),
      [`/equipment/${E1}/documents`]: { available: false, reason: 'noVerifiedModel', family: [], position: [] },
      '/catalog/selectable': { equipmentId: E1, code: 'QC01', lifecycle: 'active', mains: [] },
      '/equipment': { items: [{ id: E1, code: 'QC01', name: null, type: 'QC', lifecycle: 'active', model: null, commissionedOn: null, status: { current: 'readyForOps', sinceUtc: '2026-11-21T00:00:00Z', currentChangeId: null } }] },
    }));
    const empty = await screen.findByTestId('history-empty');
    expect(empty.textContent).toContain('No work recorded');
    expect(empty.textContent).toContain('does not mean the component is original, healthy or never replaced');
    expect(await screen.findByText(/No verified model is assigned/)).toBeTruthy();
    expect(router.state.location.pathname).toBe('/eq/jobs/special');
    expect(new URLSearchParams(router.state.location.search).get('cancelled')).toBe('1');
    expect(router.state.historyAction).toBe('REPLACE');
    expect(screen.getByRole('heading', { name: 'History of QC01' })).toBeTruthy();
    expect(screen.getByRole('search', { name: 'EQ Jobs filters' })).toBeTruthy();
    expect(screen.getByTestId('job-board')).toBeTruthy();
  });

  it('ignores an answer that does not echo the current selection (HIS05)', async () => {
    // The server would never do this; the guard protects against a stale answer for a previous selection.
    mount(`/eq/jobs/special/history?equipment=${E1}`, client({
      [`/equipment/${E1}/history`]: emptyHistory({ equipmentId: '55555555-5555-4555-8555-555555555555' }),
      [`/equipment/${E1}/documents`]: { available: false, reason: 'noVerifiedModel', family: [], position: [] },
      '/catalog/selectable': { equipmentId: E1, code: 'QC01', lifecycle: 'active', mains: [] },
      '/equipment': { items: [] },
    }));
    expect(await screen.findByText('Loading history for the current selection')).toBeTruthy();
    expect(screen.queryByTestId('history-body')).toBeNull();
  });

  const partHistory = emptyHistory({ scope: 'part', targetId: DOC, target: { breadcrumb: [
    { level: 'equipment', id: E1, code: 'QC01', name: 'QC01' }, { level: 'main', id: 'main-1', code: '01', name: 'Hoist' },
    { level: 'sub', id: 'sub-1', code: '011', name: 'Drive' }, { level: 'part', id: DOC, code: null, name: 'Motor A' },
  ] } });
  const scopedRoutes = {
    '/jobs': { items: [], total: 0 },
    '/equipment': { items: [partHistory.equipment] },
    [`/equipment/${E1}/history`]: partHistory,
    [`/equipment/${E1}/documents`]: { available: false, family: [], position: [] },
    '/catalog/selectable': { equipmentId: E1, code: 'QC01', mains: [{ instanceId: 'main-1', code: '01', name: 'Hoist', subs: [{ instanceId: 'sub-1', code: '011', name: 'Drive', positions: [{ id: DOC, displayName: 'Motor A' }] }] }] },
  };

  it('opens an exact part panel above the board, prefills the job form and clears only scope', async () => {
    const router = mount(`/eq/jobs/special?equipment=${E1}&scope=part&target=${DOC}&kind=repair`, client(scopedRoutes));
    const panel = await screen.findByRole('region', { name: 'History of QC01 / Hoist / Drive / Motor A' });
    expect(panel.compareDocumentPosition(screen.getByTestId('job-board')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(within(panel).getByRole('button', { name: 'Add special job here' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add special job' });
    expect((await within(dialog).findByRole<HTMLSelectElement>('combobox', { name: /^Part position/ })).value).toBe(DOC);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    fireEvent.click(within(panel).getByRole('link', { name: 'Clear scope' }));
    await waitFor(() => expect(screen.queryByTestId('history-body')).toBeNull());
    expect(router.state.location.search).toBe(`?equipment=${E1}&kind=repair`);
    fireEvent.click(screen.getByRole('link', { name: 'Scoped history' }));
    await waitFor(() => expect(router.state.location.search).toBe(`?equipment=${E1}&kind=repair&scope=equipment`));
  });

  it.each(['read-only', 'retired'])('does not offer Add special job here for %s history', async (mode) => {
    const history = mode === 'retired' ? { ...partHistory, equipment: { ...partHistory.equipment, lifecycle: 'retired' } } : partHistory;
    mount(`/eq/jobs/special?equipment=${E1}&scope=part&target=${DOC}`, client({ ...scopedRoutes, [`/equipment/${E1}/history`]: history }), mode === 'read-only' ? session('eq-maintenance:management', MANAGEMENT) : undefined);
    await screen.findByTestId('history-body');
    expect(screen.queryByRole('button', { name: 'Add special job here' })).toBeNull();
  });

  it('shows the U1 warning and equipment board instead of an invalid target panel', async () => {
    const work = client({ ...scopedRoutes, [`/equipment/${E1}/history`]: new ApiError(422, 'target_not_in_equipment', 'Wrong equipment') });
    mount(`/eq/jobs/special?equipment=${E1}&scope=part&target=${DOC}`, work);
    expect(await screen.findByText(/422 target_not_in_equipment.*Showing the equipment only/)).toBeTruthy();
    expect(screen.getByTestId('job-board')).toBeTruthy();
    expect(screen.queryByTestId('history-body')).toBeNull();
    expect(work.get).toHaveBeenCalledWith(expect.stringContaining(`/jobs?equipmentId=${E1}`), expect.any(AbortSignal));
  });
});

describe('Protected file preview', () => {
  const meta = { id: DOC, kind: 'sourceDrawing', title: 'Main hoist device', drawingNumber: 'J526A0300', fileName: 'J526A0300.pdf', contentType: 'application/pdf', byteLength: 900000, sha256: 'cd'.repeat(32), pageCount: 4, state: 'active', createdUtc: '2026-11-22T01:00:00Z', contentAvailable: true, inline: true, job: null, links: { models: [{ modelId: 'm1', code: 'CICT-J526A-STS' }], templateLinks: 3, sceneNodeLinks: 4, observationLinks: 2, pages: [1, 2] } };

  it('previews a PDF from the authorized content endpoint only', async () => {
    mount(`/eq/files/${DOC}`, client({ [`/documents/${DOC}`]: meta }));
    const frame = await screen.findByTitle('Preview of J526A0300.pdf');
    expect(frame.getAttribute('src')).toBe(documentContentUrl(DOC, 'inline'));
    expect(screen.getByText(/reference, not an installed-component assignment/)).toBeTruthy();
  });

  it('shows actionable missing-file and denial states', async () => {
    mount(`/eq/files/${DOC}`, client({ [`/documents/${DOC}`]: { ...meta, contentAvailable: false } }));
    expect((await screen.findAllByText(/not in protected storage/)).length).toBeGreaterThan(0);
    expect(screen.queryByTitle('Preview of J526A0300.pdf')).toBeNull();
    cleanup();
    mount(`/eq/files/${DOC}`, client({ [`/documents/${DOC}`]: new ApiError(404, 'not_found', 'The document was not found.') }));
    expect(await screen.findByText('File not found')).toBeTruthy();
    cleanup();
    mount('/eq/files/not-a-uuid', client({}));
    expect(await screen.findByText('This link does not name a file.')).toBeTruthy();
  });

  it('builds content URLs only for document ids', () => {
    expect(() => documentContentUrl('../../web.config')).toThrow();
    expect(documentContentUrl(DOC)).toBe(`/eq-maintenance/api/v1/documents/${DOC}/content?disposition=inline`);
  });
});
