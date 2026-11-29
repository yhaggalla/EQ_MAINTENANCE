import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { newIdempotencyKey } from './dataSource';
import { ProblemText } from '../admin/common';

afterEach(() => { vi.unstubAllGlobals(); cleanup(); });

describe('Repair-U2q review: saves work on a plain-http (LAN) preview', () => {
  it('makes a v4 key without crypto.randomUUID outside a secure context', () => {
    vi.stubGlobal('isSecureContext', false);
    const spy = vi.spyOn(crypto, 'randomUUID').mockImplementation(() => { throw new TypeError('crypto.randomUUID is not a function'); });
    const key = newIdempotencyKey();
    expect(key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newIdempotencyKey()).not.toBe(key);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('shows the error name and message when a request fails before reaching the server', () => {
    render(<ProblemText error={new TypeError('Failed to fetch')} fallback="The request failed." />);
    expect(screen.getByRole('alert').textContent).toContain('TypeError: Failed to fetch');
  });
});
