export interface Point {
  x: number;
  y: number;
}

export interface ConduitGeometry {
  p0: Point;
  c1: Point;
  c2: Point;
  p3: Point;
  lut: Point[];
}

const LUT_STEPS = 32;

export function buildConduitGeometry(from: Point, to: Point): ConduitGeometry {
  const dx = to.x - from.x;
  const pull = Math.max(48, Math.abs(dx) * 0.45);
  const c1: Point = { x: from.x + (dx >= 0 ? pull : -pull * 0.6), y: from.y };
  const c2: Point = { x: to.x - (dx >= 0 ? pull : -pull * 0.6), y: to.y };

  const lut: Point[] = [];
  for (let i = 0; i <= LUT_STEPS; i++) {
    const t = i / LUT_STEPS;
    const u = 1 - t;
    const x =
      u * u * u * from.x +
      3 * u * u * t * c1.x +
      3 * u * t * t * c2.x +
      t * t * t * to.x;
    const y =
      u * u * u * from.y +
      3 * u * u * t * c1.y +
      3 * u * t * t * c2.y +
      t * t * t * to.y;
    lut.push({ x, y });
  }

  return { p0: from, c1, c2, p3: to, lut };
}

export function sampleConduitLut(lut: Point[], tNormalized: number): Point {
  const clamped = Math.max(0, Math.min(1, tNormalized));
  const scaled = clamped * (lut.length - 1);
  const i0 = Math.floor(scaled);
  const i1 = Math.min(lut.length - 1, i0 + 1);
  const frac = scaled - i0;
  const a = lut[i0]!;
  const b = lut[i1]!;
  return {
    x: a.x + (b.x - a.x) * frac,
    y: a.y + (b.y - a.y) * frac,
  };
}

function distToSegmentSq(p: Point, a: Point, b: Point): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const wx = p.x - a.x;
  const wy = p.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 0.0001) return wx * wx + wy * wy;
  const proj = Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq));
  const cx = a.x + proj * vx;
  const cy = a.y + proj * vy;
  const dx = p.x - cx;
  const dy = p.y - cy;
  return dx * dx + dy * dy;
}

export function distanceToConduit(point: Point, geom: ConduitGeometry): number {
  let minSq = Number.POSITIVE_INFINITY;
  for (let i = 0; i < geom.lut.length - 1; i++) {
    const dSq = distToSegmentSq(point, geom.lut[i]!, geom.lut[i + 1]!);
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}
