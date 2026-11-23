import { describe, expect, it } from 'vitest';
import { anchoredOffset, laneAnchor, normaliseOffset, wheelOffset, type LaneGeometry, type LaneMotion } from './FacDashboardPage';

// Repair-U2b (FDB05): the FAC Dashboard lanes move a transform track; these are the pure rules behind it (D-188 wheel, loop wrap,
// refresh anchoring). Geometry: five 100 px rows, a 500 px loop period and a 230 px visible window.
const geometry: LaneGeometry = { ids: ['a', 'b', 'c', 'd', 'e'], tops: [0, 100, 200, 300, 400], period: 500, view: 230 };
const at = (offset: number): LaneMotion => ({ ...geometry, offset, pageElapsed: 0 });
const wheel = (deltaY: number, more: Partial<{ deltaX: number; deltaMode: number; ctrlKey: boolean; metaKey: boolean }> = {}) => ({ deltaX: 0, deltaY, deltaMode: 0, ctrlKey: false, metaKey: false, ...more });

describe('lane loop and anchoring', () => {
  it('wraps the offset into one loop period and keeps a lane that fits at 0', () => {
    expect(normaliseOffset(520, geometry)).toBe(20);
    expect(normaliseOffset(-30, geometry)).toBe(470);
    expect(normaliseOffset(120, { ...geometry, period: 200 })).toBe(0);
    expect(normaliseOffset(Number.NaN, geometry)).toBe(0);
  });

  it('anchors to the row at the top edge so a refresh keeps that row in place', () => {
    expect(laneAnchor(geometry, 0)).toEqual({ id: 'a', fraction: 0 });
    expect(laneAnchor(geometry, 245)).toEqual({ id: 'c', fraction: 0.45 });
    expect(laneAnchor(geometry, 480)).toEqual({ id: 'e', fraction: 0.8 });
    expect(laneAnchor({ ...geometry, ids: [], tops: [] }, 50)).toBeNull();
    // Refresh: rows reordered (c moved down by one row); the same row and fraction stay at the top edge.
    const refreshed: LaneGeometry = { ...geometry, ids: ['a', 'b', 'd', 'c', 'e'] };
    expect(anchoredOffset(refreshed, { id: 'c', fraction: 0.45 })).toBe(345);
    expect(anchoredOffset(refreshed, { id: 'gone', fraction: 0.45 })).toBeNull();
  });

  it('keeps the anchored row proportionally when rows get taller (TV mode)', () => {
    const tv: LaneGeometry = { ids: geometry.ids, tops: [0, 150, 300, 450, 600], period: 750, view: 600 };
    expect(anchoredOffset(tv, laneAnchor(geometry, 245)!)).toBeCloseTo(367.5);
  });
});

describe('D-188 wheel on a moving lane', () => {
  it('moves the lane by normalised pixel, line and page units', () => {
    expect(wheelOffset(at(0), wheel(40), false)).toBe(40);
    expect(wheelOffset(at(0), wheel(2, { deltaMode: 1 }), false)).toBe(32);
    expect(wheelOffset(at(0), wheel(1, { deltaMode: 2 }), false)).toBe(230);
    expect(wheelOffset(at(100), wheel(-40), false)).toBe(60);
  });

  it('leaves Ctrl/Meta zoom, horizontal wheels and lanes that fit to the browser', () => {
    expect(wheelOffset(at(0), wheel(40, { ctrlKey: true }), false)).toBeNull();
    expect(wheelOffset(at(0), wheel(40, { metaKey: true }), false)).toBeNull();
    expect(wheelOffset(at(0), wheel(10, { deltaX: 80 }), false)).toBeNull();
    expect(wheelOffset({ ...at(0), period: 200 }, wheel(40), false)).toBeNull();
  });

  it('stops at the lane boundaries so the page can scroll there', () => {
    expect(wheelOffset(at(0), wheel(-40), false)).toBeNull();
    expect(wheelOffset(at(260), wheel(100), false)).toBe(270);
    expect(wheelOffset(at(270), wheel(100), false)).toBeNull();
  });

  it('continues through the loop seam instead of jumping back', () => {
    expect(wheelOffset(at(450), wheel(100), false)).toBe(50);
    expect(wheelOffset(at(450), wheel(-100), false)).toBe(350);
  });

  it('steps whole pages with reduced motion and stops at the first and last page', () => {
    expect(wheelOffset(at(0), wheel(3), true)).toBe(230);
    expect(wheelOffset(at(230), wheel(3), true)).toBe(460);
    expect(wheelOffset(at(460), wheel(3), true)).toBeNull();
    expect(wheelOffset(at(460), wheel(-3), true)).toBe(230);
    expect(wheelOffset(at(0), wheel(-3), true)).toBeNull();
  });
});
