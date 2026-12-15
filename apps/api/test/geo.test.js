import { describe, it, expect } from 'vitest';
import { AREAS } from '@foodloop/shared';
import { AREA_CENTERS, ISLAMABAD_BOUNDS, pointFor, distanceKm, arcPoints, progressBetween, travelMinutes } from '@foodloop/shared/geo';

describe('shared geo helpers', () => {
  it('uses an exact point when the profile has one', () => {
    expect(pointFor({ lat: 33.7, lng: 73.05, area: 'G-9' })).toEqual({ lat: 33.7, lng: 73.05, exact: true });
  });

  it('falls back to the area centre', () => {
    expect(pointFor({ area: 'G-9' })).toEqual({ ...AREA_CENTERS['G-9'], exact: false });
  });

  it('returns null for an unknown area and no point', () => {
    expect(pointFor({ area: 'Mars' })).toBeNull();
    expect(pointFor({})).toBeNull();
  });

  it('measures G-9 to F-7 as a few kilometres', () => {
    const d = distanceKm(AREA_CENTERS['G-9'], AREA_CENTERS['F-7']);
    expect(d).toBeGreaterThan(3);
    expect(d).toBeLessThan(6);
  });

  it('draws an arc from start to end', () => {
    const a = AREA_CENTERS['G-9'];
    const b = AREA_CENTERS['I-8'];
    const pts = arcPoints(a, b, 10);
    expect(pts).toHaveLength(11);
    expect(pts[0]).toEqual([a.lat, a.lng]);
    expect(pts[10][0]).toBeCloseTo(b.lat, 9);
    expect(pts[10][1]).toBeCloseTo(b.lng, 9);
  });

  it('clamps progress between 0 and 1', () => {
    expect(progressBetween(0, 1000, 5000)).toBe(1);
    expect(progressBetween(0, 1000, -5)).toBe(0);
    expect(progressBetween(0, 1000, 500)).toBe(0.5);
  });

  it('estimates travel at 20 km/h', () => {
    const a = AREA_CENTERS['G-9'];
    expect(travelMinutes(a, a)).toBe(0);
    expect(travelMinutes(a, AREA_CENTERS['F-7'])).toBeCloseTo((distanceKm(a, AREA_CENTERS['F-7']) / 20) * 60, 6);
  });

  it('has a centre inside Islamabad for every area', () => {
    for (const area of AREAS) {
      const c = AREA_CENTERS[area];
      expect(c, area).toBeTruthy();
      expect(c.lat).toBeGreaterThan(ISLAMABAD_BOUNDS.south);
      expect(c.lat).toBeLessThan(ISLAMABAD_BOUNDS.north);
      expect(c.lng).toBeGreaterThan(ISLAMABAD_BOUNDS.west);
      expect(c.lng).toBeLessThan(ISLAMABAD_BOUNDS.east);
    }
  });
});
