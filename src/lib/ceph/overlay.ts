import { type Pt, catmullRom } from "../geometry";
import { TRACING_LINES } from "./landmarks";

export interface TracingSegment {
  a: Pt;
  b: Pt;
  label: string;
  extend: boolean;
  dashed: boolean;
  color?: string;
}

const EXTEND = new Set(["SN", "FH", "Bidang mandibula", "Bidang oklusal", "E-line", "NA", "NB", "Bidang fasial", "Bidang palatal"]);

/** The reference lines drawn over a cephalogram, for every pair of landmarks that is placed. */
export function tracingSegments(lm: Record<string, Pt | undefined>): TracingSegment[] {
  return TRACING_LINES.flatMap(([a, b, label]) => {
    const pa = lm[a];
    const pb = lm[b];
    if (!pa || !pb) return [];
    return [{ a: pa, b: pb, label, extend: EXTEND.has(label), dashed: label === "" || label === "Sumbu Y", color: label === "E-line" ? "#f2c14e" : undefined }];
  });
}

/** Lengthen a line by a fraction of the image size at both ends, as the viewer does. */
export function extendSegment(a: Pt, b: Pt, size: number): [Pt, Pt] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const n = Math.hypot(dx, dy) || 1;
  const ext = size * 0.08;
  return [
    { x: a.x - (dx / n) * ext, y: a.y - (dy / n) * ext },
    { x: b.x + (dx / n) * ext, y: b.y + (dy / n) * ext },
  ];
}

export interface Contour {
  pts: Pt[];
  kind: "bone" | "tooth" | "soft";
}


/**
 * Outline of an incisor drawn from its apex to its tip, crown bulging toward the labial side.
 * Proportions follow an average central incisor: crown about 45% of the tooth, crown thickness about 30% of the length.
 */
export function incisorOutline(apex: Pt, tip: Pt, labial: number): Pt[] {
  const L = Math.hypot(tip.x - apex.x, tip.y - apex.y);
  if (L === 0) return [];
  const u = { x: (tip.x - apex.x) / L, y: (tip.y - apex.y) / L };
  let n = { x: -u.y, y: u.x };
  if (n.x * labial < 0) n = { x: -n.x, y: -n.y };
  const at = (s: number, w: number) => ({ x: apex.x + u.x * s * L + n.x * w * L, y: apex.y + u.y * s * L + n.y * w * L });
  const labialSide: [number, number][] = [[0.3, 0.07], [0.55, 0.12], [0.75, 0.13], [0.92, 0.06], [1, 0]];
  const lingualSide: [number, number][] = [[0.88, -0.05], [0.72, -0.1], [0.6, -0.15], [0.55, -0.12], [0.3, -0.07]];
  return [at(0, 0), ...labialSide.map(([s, w]) => at(s, w)), ...lingualSide.map(([s, w]) => at(s, w)), at(0, 0)];
}

/** the labial cementoenamel junction of an incisor outline, where the alveolar contour meets the tooth */
function labialCej(apex: Pt, tip: Pt, labial: number): Pt | null {
  const o = incisorOutline(apex, tip, labial);
  return o.length ? o[2] : null;
}

/** A first molar crown sitting on its mesiobuccal cusp tip, oriented along the occlusal plane. */
function molarOutline(cusp: Pt, forward: Pt, up: Pt, w: number): Pt[][] {
  const p = (a: number, b: number) => ({ x: cusp.x + forward.x * a * w + up.x * b * w, y: cusp.y + forward.y * a * w + up.y * b * w });
  const crown = [p(0.15, 0.05), p(0.05, -0.02), p(-0.3, 0.06), p(-0.55, -0.02), p(-0.85, 0.05), p(-0.9, 0.45), p(-0.8, 0.72), p(0.12, 0.72), p(0.2, 0.45), p(0.15, 0.05)];
  const mesialRoot = [p(0.1, 0.72), p(0.05, 1.3), p(-0.1, 1.6)];
  const distalRoot = [p(-0.75, 0.72), p(-0.8, 1.25), p(-0.7, 1.55)];
  return [crown, mesialRoot, distalRoot];
}

const unitOf = (v: Pt) => {
  const l = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / l, y: v.y / l };
};

/**
 * Anatomical outlines through the placed landmarks: maxilla, mandible, incisors, first molars and the soft tissue profile.
 * They are drawn through the points, so they show the tracing as a hand tracing would, not the anatomy itself.
 * mmPerPx sizes the molar crowns; without it they are sized from the upper incisor.
 */
export function cephContours(lm: Record<string, Pt | undefined>, mmPerPx: number | null): Contour[] {
  const out: Contour[] = [];
  const f = lm.S && lm.N ? (lm.N.x >= lm.S.x ? 1 : -1) : lm.Prn && lm.Sn ? (lm.Prn.x >= lm.Sn.x ? 1 : -1) : 1;
  const chain = (ids: (string | Pt | null)[]) => ids.map((x) => (typeof x === "string" ? lm[x] : x)).filter((p): p is Pt => !!p);
  const add = (pts: Pt[], kind: Contour["kind"]) => pts.length >= 2 && out.push({ pts: pts.length >= 3 ? catmullRom(pts, 12) : pts, kind });

  const upperCej = lm.UIA && lm.UIT ? labialCej(lm.UIA, lm.UIT, f) : null;
  const lowerCej = lm.LIA && lm.LIT ? labialCej(lm.LIA, lm.LIT, f) : null;
  add(chain(["PNS", "ANS", "A", upperCej]), "bone");
  add(chain(["Co", "Ar", "Go", "Me", "Gn", "Pog", "B", lowerCej]), "bone");
  if (lm.UIA && lm.UIT) add(incisorOutline(lm.UIA, lm.UIT, f), "tooth");
  if (lm.LIA && lm.LIT) add(incisorOutline(lm.LIA, lm.LIT, f), "tooth");

  const forward = lm.OPm && lm.OPp ? unitOf({ x: lm.OPp.x - lm.OPm.x, y: lm.OPp.y - lm.OPm.y }) : { x: f, y: 0 };
  // perpendicular to the occlusal plane, pointing up the image
  let up = { x: -forward.y, y: forward.x };
  if (up.y > 0) up = { x: -up.x, y: -up.y };
  const w = mmPerPx ? 10 / mmPerPx : lm.UIA && lm.UIT ? 0.45 * Math.hypot(lm.UIT.x - lm.UIA.x, lm.UIT.y - lm.UIA.y) : null;
  if (w) {
    if (lm.U6) for (const pts of molarOutline(lm.U6, forward, up, w)) add(pts, "tooth");
    if (lm.L6) for (const pts of molarOutline(lm.L6, forward, { x: -up.x, y: -up.y }, w)) add(pts, "tooth");
  }
  add(chain(["Gs", "Prn", "Cm", "Sn", "Ls", "Stm", "Li", "Sm", "Pgs", "Mes"]), "soft");
  return out;
}

export const CONTOUR_COLOR: Record<Contour["kind"], string> = { bone: "#f3ead2", tooth: "#8fe3c4", soft: "#f2a7c8" };
