import type { Landmarks } from "./ceph/analyses";
import { type Pt, add, dot, scale, sub, unit } from "./geometry";

export type MoveMode = "tip" | "bodily";

export interface SimInput {
  /** incisal tip movement along the anterior horizontal, mm; negative is retraction */
  u1: number;
  u1Mode: MoveMode;
  l1: number;
  l1Mode: MoveMode;
  /** soft tissue response: lip movement per mm of incisor tip movement */
  upperLipRatio: number;
  lowerLipRatio: number;
}

export const DEFAULT_SIM: SimInput = { u1: 0, u1Mode: "tip", l1: 0, l1Mode: "tip", upperLipRatio: 0.5, lowerLipRatio: 0.7 };

/** Anterior horizontal in image coordinates: along Frankfort (Po to Or), else along SN. */
export function anteriorUnit(lm: Landmarks): Pt | null {
  if (lm.Po && lm.Or) return unit(sub(lm.Or, lm.Po));
  if (lm.S && lm.N) return unit(sub(lm.N, lm.S));
  return null;
}

function rotateAbout(p: Pt, c: Pt, th: number): Pt {
  const d = sub(p, c);
  const cos = Math.cos(th);
  const sin = Math.sin(th);
  return add(c, { x: d.x * cos - d.y * sin, y: d.x * sin + d.y * cos });
}

/**
 * Move an incisor so its tip travels `px` along `dir`.
 * Bodily: tip and apex translate together. Tip: the tooth rotates about its apex (controlled tipping).
 */
export function moveIncisor(tip: Pt, apex: Pt, dir: Pt, px: number, mode: MoveMode): { tip: Pt; apex: Pt } {
  if (px === 0) return { tip, apex };
  const shift = scale(dir, px);
  if (mode === "bodily") return { tip: add(tip, shift), apex: add(apex, shift) };
  const f = (th: number) => dot(sub(rotateAbout(tip, apex, th), tip), dir) - px;
  let lo = -1.2;
  let hi = 1.2;
  let flo = f(lo);
  if (Math.sign(flo) === Math.sign(f(hi))) return { tip: add(tip, shift), apex };
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    const fm = f(m);
    if (Math.sign(fm) === Math.sign(flo)) {
      lo = m;
      flo = fm;
    } else hi = m;
  }
  return { tip: rotateAbout(tip, apex, (lo + hi) / 2), apex };
}

/** Predicted landmarks after the planned incisor movement, with a proportional lip response. */
export function simulate(lm: Landmarks, mmPerPx: number, input: SimInput): Landmarks {
  const dir = anteriorUnit(lm);
  if (!dir) return lm;
  const out: Landmarks = { ...lm };
  const u = input.u1 / mmPerPx;
  const l = input.l1 / mmPerPx;
  if (lm.UIT && lm.UIA) {
    const m = moveIncisor(lm.UIT, lm.UIA, dir, u, input.u1Mode);
    out.UIT = m.tip;
    out.UIA = m.apex;
  }
  if (lm.LIT && lm.LIA) {
    const m = moveIncisor(lm.LIT, lm.LIA, dir, l, input.l1Mode);
    out.LIT = m.tip;
    out.LIA = m.apex;
  }
  if (lm.Ls) out.Ls = add(lm.Ls, scale(dir, u * input.upperLipRatio));
  if (lm.Li) out.Li = add(lm.Li, scale(dir, l * input.lowerLipRatio));
  if (lm.Stm) out.Stm = add(lm.Stm, scale(dir, ((u * input.upperLipRatio + l * input.lowerLipRatio) / 2)));
  return out;
}

/** Arch length change from moving the incisal edge: about 2 mm of arch per 1 mm of tip movement (both sides). */
export const archLengthFromIncisor = (mm: number) => 2 * mm;
