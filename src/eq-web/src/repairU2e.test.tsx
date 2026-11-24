// Repair-U2e (U2 parity review repeat N1): the shared Dialog handles Escape on keydown as the U1 prototype does (dialogs.js trapFocus:
// preventDefault + stopPropagation + onClose), survives a native close while still mounted, and the unsaved-changes guard is a sibling
// of the form's dialog. Every consecutive Escape on a dirty Add special job form alternates guard / form; it never bypasses the guard.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { useState } from 'react';
import type { AdminClient, EqDataSource } from './api/dataSource';
import { ApiError } from './api/errors';
import type { Session } from './api/types';
import { createEqQueryClient } from './app/App';
import { DataSourceContext } from './app/DataSourceContext';
import { buildRoutes } from './app/routes';
import { Dialog } from './ui/u1';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const EQ_TEAM = ['eq.fleet.view', 'eq.jobs.view', 'eq.work', 'export.excel'];
function session(): Session {
  return {
    application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' },
    profile: { profileId: ID(1), userName: 'u', displayName: 'Test User', email: null }, roles: ['eq-maintenance:eq-team'] as Session['roles'],
    access: { policyVersion: 1, features: EQ_TEAM, sections: [{ code: 'eq', tabs: ['fleet', 'jobs'] }], admin: false, noAccess: false, defaultLanding: '/eq/fleet' },
    capabilities: {}, settings: { fleetRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo', sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60 },
    businessDate: '2026-11-24', serverTimeUtc: '2026-11-24T00:00:00.000Z',
  } as Session;
}
function stub(routes: Record<string, unknown>): AdminClient {
  return {
    get: vi.fn(async (path: string) => {
      const key = Object.keys(routes).filter((k) => path.startsWith(k)).sort((a, b) => b.length - a.length)[0];
      if (!key) throw new ApiError(404, 'not_found', `no stub for ${path}`);
      return routes[key];
    }) as AdminClient['get'],
    command: vi.fn(async () => ({})) as unknown as AdminClient['command'],
  };
}
beforeEach(() => { vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1)); vi.stubGlobal('cancelAnimationFrame', vi.fn()); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** A native close outside React's control (Chrome's close watcher): the element loses `open` and fires `close`. */
const nativeClose = (dlg: HTMLElement) => { dlg.removeAttribute('open'); fireEvent(dlg, new Event('close')); };

describe('shared Dialog Escape handling (N1)', () => {
  function Host({ onClose }: { onClose: () => void }) {
    const [open, setOpen] = useState(false);
    return <><button type="button" onClick={() => setOpen(true)}>Opener</button>{open ? <Dialog title="Plain" onClose={() => { onClose(); setOpen(false); }}><input aria-label="Field" /></Dialog> : null}</>;
  }

  it('handles Escape on keydown: prevents the default, stops propagation and calls onClose once', () => {
    const outer = vi.fn();
    document.addEventListener('keydown', outer);
    const onClose = vi.fn();
    render(<Dialog title="Kept open" onClose={onClose}><input aria-label="Field" /></Dialog>);
    const dlg = screen.getByRole('dialog', { name: 'Kept open', hidden: true });
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    within(dlg).getByLabelText('Field').dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true); // Chrome's close watcher never sees this Escape
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled(); // page-level Escape handlers (drawer, TV) stay out of it
    expect(dlg.hasAttribute('open')).toBe(true); // onClose decided to keep it open
    // Other keys and an Escape already handled by an inner control are left alone.
    fireEvent.keyDown(dlg, { key: 'Enter' });
    const handled = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }); handled.preventDefault();
    dlg.dispatchEvent(handled);
    expect(onClose).toHaveBeenCalledTimes(1);
    document.removeEventListener('keydown', outer);
  });

  it('a native close while still mounted re-opens the element and calls onClose; an uncancelable cancel defers to that close', () => {
    const onClose = vi.fn();
    render(<Dialog title="Guarded" onClose={onClose}><input aria-label="Field" /></Dialog>);
    const dlg = screen.getByRole('dialog', { name: 'Guarded', hidden: true });
    fireEvent(dlg, new Event('cancel', { cancelable: false }));
    expect(onClose).not.toHaveBeenCalled();
    nativeClose(dlg);
    expect(dlg.hasAttribute('open')).toBe(true); // DOM matches React: still mounted, still open
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent(dlg, new Event('cancel', { cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('a dialog whose onClose closes it still closes on Escape and returns focus to the opener', async () => {
    const onClose = vi.fn();
    render(<Host onClose={onClose} />);
    const opener = screen.getByRole('button', { name: 'Opener' });
    for (const n of [1, 2]) {
      opener.focus(); fireEvent.click(opener);
      const dlg = await screen.findByRole('dialog', { name: 'Plain', hidden: true });
      expect(document.activeElement).toBe(within(dlg).getByLabelText('Field'));
      fireEvent.keyDown(within(dlg).getByLabelText('Field'), { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Plain', hidden: true })).toBeNull());
      expect(onClose).toHaveBeenCalledTimes(n);
      expect(document.activeElement).toBe(opener);
    }
  });
});

describe('Add special job: consecutive Escape never bypasses the unsaved-changes guard (N1)', () => {
  const eqItems = { items: [{ id: 'q1', code: 'SYN-QC01', name: null, type: 'QC', lifecycle: 'active', model: 'CICT-J526A-STS' }] };
  const routes = { '/jobs/board-counts': { pending: 0, current: 0, completed: 0, cancelled: 0 }, '/jobs': { items: [], total: 0 }, '/equipment': eqItems, '/catalog/selectable': { equipmentId: 'q1', code: 'SYN-QC01', lifecycle: 'active', mains: [] } };

  it('Escape x4 alternates guard / form, the guard is a sibling of the form dialog, and Add special job opens again', async () => {
    const ds: EqDataSource = { getSession: async () => session(), work: stub(routes) };
    render(<DataSourceContext.Provider value={ds}><QueryClientProvider client={createEqQueryClient()}><RouterProvider router={createMemoryRouter(buildRoutes(), { initialEntries: ['/eq/jobs/special'] })} /></QueryClientProvider></DataSourceContext.Provider>);
    const add = (await screen.findByText('Add special job')).closest('button')!;
    fireEvent.click(add);
    const form = await screen.findByRole('dialog', { name: 'Add special job' });
    const title = within(form).getByLabelText(/^Title/) as HTMLInputElement;
    fireEvent.change(title, { target: { value: 'Draft' } });
    const guardShown = async () => {
      const guard = await screen.findByRole('dialog', { name: 'Discard unsaved changes?' });
      expect(form.contains(guard)).toBe(false); // portalled next to the form, as the prototype's confirmDialog
      expect(guard.parentElement).toBe(document.body);
      await waitFor(() => expect(document.activeElement).toBe(within(guard).getByRole('button', { name: 'Keep editing' })));
      return guard;
    };
    const formBack = async () => {
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Discard unsaved changes?' })).toBeNull());
      expect(form.isConnected && form.hasAttribute('open')).toBe(true);
      expect(title.value).toBe('Draft');
    };
    fireEvent.keyDown(title, { key: 'Escape' }); // 1
    await guardShown();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' }); // 2
    await formBack();
    fireEvent.keyDown(document.activeElement ?? form, { key: 'Escape' }); // 3: the guard again, not a bypass
    let guard = await guardShown();
    fireEvent.keyDown(guard, { key: 'Escape' }); // 4
    await formBack();
    // Belt and braces: a native close of the form (outside React) re-opens it and asks again.
    nativeClose(form);
    expect(form.hasAttribute('open')).toBe(true);
    guard = await guardShown();
    fireEvent.click(within(guard).getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add special job' })).toBeNull());
    fireEvent.click(add);
    expect(await screen.findByRole('dialog', { name: 'Add special job' })).toBeTruthy(); // the button still works
  });
});
