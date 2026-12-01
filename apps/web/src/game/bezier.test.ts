import { describe, expect, it } from 'vitest';
import { buildConduitGeometry, distanceToConduit, sampleConduitLut } from './bezier.js';

describe('conduit bezier geometry', () => {
  it('samples endpoints accurately and detects splice hit within 18px', () => {
    const geom = buildConduitGeometry({ x: 150, y: 270 }, { x: 810, y: 270 });
    expect(geom.lut.length).toBe(33);
    expect(sampleConduitLut(geom.lut, 0)).toEqual({ x: 150, y: 270 });
    expect(sampleConduitLut(geom.lut, 1)).toEqual({ x: 810, y: 270 });

    const mid = sampleConduitLut(geom.lut, 0.5);
    expect(distanceToConduit({ x: mid.x, y: mid.y + 10 }, geom)).toBeLessThanOrEqual(18);
    expect(distanceToConduit({ x: mid.x, y: mid.y + 45 }, geom)).toBeGreaterThan(18);
  });
});
