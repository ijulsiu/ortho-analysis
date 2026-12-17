import type { Pt } from "../geometry";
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
