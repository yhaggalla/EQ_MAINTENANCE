import { describe, expect, it } from 'vitest';
import { apiUrl, assetUrl, loginUrl, stripBase } from './paths';

describe('paths under /eq-maintenance', () => {
  it('builds API URLs under the API base', () => {
    expect(apiUrl('/session')).toBe('/eq-maintenance/api/v1/session');
  });

  it.each(['session', '//evil.example/x', 'https://evil.example/', '/a/../b', '/a\\b'])('rejects unsafe API path %s', (p) => {
    expect(() => apiUrl(p)).toThrow();
  });

  it('resolves assets against the base path only for safe relative names', () => {
    expect(assetUrl('favicon.svg')).toBe('/eq-maintenance/favicon.svg');
    expect(assetUrl('icons/crane.svg')).toBe('/eq-maintenance/icons/crane.svg');
    for (const bad of ['../secret', '/abs', 'a//b', 'https://x', 'a b', '', 'a/../b']) expect(() => assetUrl(bad)).toThrow();
  });

  it('strips the base path from locations', () => {
    expect(stripBase('/eq-maintenance/eq/fleet')).toBe('/eq/fleet');
    expect(stripBase('/eq-maintenance')).toBe('/');
  });

  it('keeps return URLs inside the allowed character set (D-20)', () => {
    expect(loginUrl('/eq/equipment/abc-123?main=01&mode=overall')).toBe('/login?returnUrl=/eq-maintenance/eq/equipment/abc-123?main=01&mode=overall');
    expect(loginUrl('/eq/fleet?q=a%20b')).toBe('/login?returnUrl=/eq-maintenance');
    expect(loginUrl('//evil.example')).toBe('/login?returnUrl=/eq-maintenance');
  });
});
