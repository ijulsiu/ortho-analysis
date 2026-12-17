export interface Pt {
  x: number;
  y: number;
}

export const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
export const scale = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
export const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
export const cross = (a: Pt, b: Pt) => a.x * b.y - a.y * b.x;
export const len = (a: Pt) => Math.hypot(a.x, a.y);
export const dist = (a: Pt, b: Pt) => len(sub(a, b));
export const unit = (a: Pt): Pt => {
  const l = len(a);
  return l === 0 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
};
export const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

const DEG = 180 / Math.PI;

/** Angle between two direction vectors, 0..180 degrees. */
export function angleBetween(u: Pt, v: Pt): number {
  const c = dot(u, v) / (len(u) * len(v));
  return Math.acos(Math.max(-1, Math.min(1, c))) * DEG;
}

/** Angle at vertex b formed by a-b-c, 0..180 degrees. */
export function angleAt(a: Pt, b: Pt, c: Pt): number {
  return angleBetween(sub(a, b), sub(c, b));
}

/** Acute angle between two lines (p1-p2) and (q1-q2), 0..90 degrees. */
export function lineAngle(p1: Pt, p2: Pt, q1: Pt, q2: Pt): number {
  const a = angleBetween(sub(p2, p1), sub(q2, q1));
  return a > 90 ? 180 - a : a;
}

/** Perpendicular distance of p from the infinite line a-b, signed by the side (cross product sign). */
export function signedLineDistance(p: Pt, a: Pt, b: Pt): number {
  const d = sub(b, a);
  return cross(d, sub(p, a)) / len(d);
}

/** Scalar position of the projection of p onto line a-b, measured from a along unit(b-a). */
export function projectScalar(p: Pt, a: Pt, b: Pt): number {
  return dot(sub(p, a), unit(sub(b, a)));
}

export function projectPoint(p: Pt, a: Pt, b: Pt): Pt {
  return add(a, scale(unit(sub(b, a)), projectScalar(p, a, b)));
}

export function lineIntersection(p1: Pt, p2: Pt, q1: Pt, q2: Pt): Pt | null {
  const r = sub(p2, p1);
  const s = sub(q2, q1);
  const denom = cross(r, s);
  if (Math.abs(denom) < 1e-9) return null;
  const t = cross(sub(q1, p1), s) / denom;
  return add(p1, scale(r, t));
}

export function polylineLength(pts: Pt[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += dist(pts[i - 1], pts[i]);
  return total;
}

/** Centripetal-free uniform Catmull-Rom sampling through the points; gives a smooth arch curve. */
export function catmullRom(pts: Pt[], samplesPerSegment = 16): Pt[] {
  if (pts.length < 3) return pts.slice();
  const out: Pt[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let s = 0; s < samplesPerSegment; s++) {
      const t = s / samplesPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export function smoothCurveLength(pts: Pt[]): number {
  return polylineLength(catmullRom(pts));
}

export const round = (n: number, digits = 1) => {
  const k = 10 ** digits;
  return Math.round(n * k) / k;
};
