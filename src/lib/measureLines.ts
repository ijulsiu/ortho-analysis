import { type Pt, add, dot, len, projectPoint, scale, sub, unit } from "./geometry";
import { frontalAxes } from "./face";

type Lm = Record<string, Pt | undefined>;

/** One drawn piece of a measurement: a segment, or a line extended past its points (a plane). */
export interface MeasureLine {
  a: Pt;
  b: Pt;
  extend?: boolean;
  /** perpendiculars and projections are dashed */
  dashed?: boolean;
}

type Builder = (lm: Lm) => (MeasureLine | null)[];

const seg = (lm: Lm, a: string, b: string): MeasureLine | null => (lm[a] && lm[b] ? { a: lm[a]!, b: lm[b]! } : null);
const plane = (lm: Lm, a: string, b: string): MeasureLine | null => (lm[a] && lm[b] ? { a: lm[a]!, b: lm[b]!, extend: true } : null);
/** perpendicular from point p to the line a-b, plus the line */
const perp = (lm: Lm, p: string, a: string, b: string): MeasureLine[] => {
  if (!lm[p] || !lm[a] || !lm[b]) return [];
  return [{ a: lm[a]!, b: lm[b]!, extend: true }, { a: lm[p]!, b: projectPoint(lm[p]!, lm[a]!, lm[b]!), dashed: true }];
};
/** foot of p on the line a-b, dashed, without drawing the line itself */
const foot = (lm: Lm, p: string, a: string, b: string): MeasureLine | null =>
  lm[p] && lm[a] && lm[b] ? { a: lm[p]!, b: projectPoint(lm[p]!, lm[a]!, lm[b]!), dashed: true } : null;

/** A vertical through point `through`, perpendicular to Frankfort horizontal, and the horizontal offset of p from it. */
const fhVertical = (lm: Lm, through: string, p: string): MeasureLine[] => {
  const { Po, Or } = lm;
  const t = lm[through];
  const q = lm[p];
  if (!Po || !Or || !t) return [];
  const fh = unit(sub(Or, Po));
  const v = { x: -fh.y, y: fh.x };
  const L = len(sub(Or, Po)) * 1.4;
  const out: MeasureLine[] = [{ a: Po, b: Or, extend: true }, { a: add(t, scale(v, -L * 0.3)), b: add(t, scale(v, L)), dashed: true }];
  if (q) out.push({ a: q, b: add(t, scale(v, dot(sub(q, t), v))), dashed: true });
  return out;
};

const CEPH: Record<string, Builder> = {
  SNA: (l) => [seg(l, "S", "N"), seg(l, "N", "A")],
  SNB: (l) => [seg(l, "S", "N"), seg(l, "N", "B")],
  ANB: (l) => [seg(l, "N", "A"), seg(l, "N", "B")],
  "SN-GoGn": (l) => [plane(l, "S", "N"), plane(l, "Go", "Gn")],
  "SN-OP": (l) => [plane(l, "S", "N"), plane(l, "OPp", "OPm")],
  "U1-NA-deg": (l) => [plane(l, "N", "A"), plane(l, "UIA", "UIT")],
  "U1-NA-mm": (l) => perp(l, "UIT", "N", "A"),
  "L1-NB-deg": (l) => [plane(l, "N", "B"), plane(l, "LIA", "LIT")],
  "L1-NB-mm": (l) => perp(l, "LIT", "N", "B"),
  "Pog-NB": (l) => perp(l, "Pog", "N", "B"),
  Interincisal: (l) => [seg(l, "UIA", "UIT"), seg(l, "LIA", "LIT")],
  FacialAngle: (l) => [plane(l, "Po", "Or"), plane(l, "N", "Pog")],
  Convexity: (l) => [seg(l, "N", "A"), seg(l, "A", "Pog")],
  "AB-plane": (l) => [plane(l, "N", "Pog"), plane(l, "A", "B")],
  "Y-axis": (l) => [plane(l, "Po", "Or"), seg(l, "S", "Gn")],
  "FH-OP": (l) => [plane(l, "Po", "Or"), plane(l, "OPp", "OPm")],
  "U1-APog": (l) => perp(l, "UIT", "A", "Pog"),
  MMPA: (l) => [plane(l, "PNS", "ANS"), plane(l, "Go", "Me")],
  "ANB-corr": (l) => [seg(l, "S", "N"), seg(l, "N", "A"), seg(l, "N", "B"), plane(l, "PNS", "ANS")],
  FMA: (l) => [plane(l, "Po", "Or"), plane(l, "Go", "Me")],
  IMPA: (l) => [plane(l, "Go", "Me"), plane(l, "LIA", "LIT")],
  FMIA: (l) => [plane(l, "Po", "Or"), plane(l, "Go", "Me"), plane(l, "LIA", "LIT")],
  "U1-SN": (l) => [plane(l, "S", "N"), plane(l, "UIA", "UIT")],
  "U1-PP": (l) => [plane(l, "PNS", "ANS"), plane(l, "UIA", "UIT")],
  "Molar-OP": (l) => [plane(l, "OPp", "OPm"), foot(l, "U6", "OPp", "OPm"), foot(l, "L6", "OPp", "OPm")],
  "A-Nperp": (l) => fhVertical(l, "N", "A"),
  "Pog-Nperp": (l) => fhVertical(l, "N", "Pog"),
  "Co-A": (l) => [seg(l, "Co", "A")],
  "Co-Gn": (l) => [seg(l, "Co", "Gn"), seg(l, "Co", "A")],
  MMdiff: (l) => [seg(l, "Co", "Gn"), seg(l, "Co", "A")],
  LAFH: (l) => [seg(l, "ANS", "Me")],
  "U1-Avert": (l) => fhVertical(l, "A", "UIT"),
  "L1-APog": (l) => perp(l, "LIT", "A", "Pog"),
  Wits: (l) => [plane(l, "OPp", "OPm"), foot(l, "A", "OPp", "OPm"), foot(l, "B", "OPp", "OPm")],
  "SN-FH": (l) => [plane(l, "S", "N"), plane(l, "Po", "Or")],
  "SN-PP": (l) => [plane(l, "S", "N"), plane(l, "PNS", "ANS")],
  Saddle: (l) => [seg(l, "N", "S"), seg(l, "S", "Ar")],
  Articular: (l) => [seg(l, "S", "Ar"), seg(l, "Ar", "Go")],
  Gonial: (l) => [seg(l, "Ar", "Go"), seg(l, "Go", "Me")],
  BjorkSum: (l) => [seg(l, "N", "S"), seg(l, "S", "Ar"), seg(l, "Ar", "Go"), seg(l, "Go", "Me")],
  Jarabak: (l) => [seg(l, "S", "Go"), seg(l, "N", "Me")],
  "LAFH%": (l) => [seg(l, "N", "Me"), seg(l, "ANS", "Me")],
  "UL-E": (l) => perp(l, "Ls", "Prn", "Pgs"),
  "LL-E": (l) => perp(l, "Li", "Prn", "Pgs"),
  Nasolabial: (l) => [seg(l, "Cm", "Sn"), seg(l, "Sn", "Ls")],
  SoftConvexity: (l) => [seg(l, "Gs", "Sn"), seg(l, "Sn", "Pgs")],
};

/** Horizontal reference lines across the face at the given landmarks, along the eye line. */
const levels = (lm: Lm, ids: string[]): MeasureLine[] => {
  const { h } = frontalAxes(lm);
  const w = lm.ExR && lm.ExL ? len(sub(lm.ExL, lm.ExR)) * 0.8 : 200;
  return ids.flatMap((id) => (lm[id] ? [{ a: add(lm[id]!, scale(h, -w)), b: add(lm[id]!, scale(h, w)) }] : []));
};

/** The facial midline (through the inner canthi midpoint) and the offset of p from it. */
const midlineOffset = (lm: Lm, p: string): MeasureLine[] => {
  const { v, mid } = frontalAxes(lm);
  const q = lm[p];
  if (!mid || !q) return [];
  const L = Math.abs(dot(sub(q, mid), v)) * 1.15;
  const onMid = add(mid, scale(v, dot(sub(q, mid), v)));
  return [{ a: add(mid, scale(v, -L * 0.2)), b: add(mid, scale(v, L)), dashed: true }, { a: q, b: onMid }];
};

const FACE: Record<string, Builder> = {
  "F-NLA": (l) => [seg(l, "Cm", "Sn"), seg(l, "Sn", "Ls")],
  "F-Convexity": (l) => [seg(l, "Gs", "Sn"), seg(l, "Sn", "Pgs")],
  "F-Mentolabial": (l) => [seg(l, "Li", "Sm"), seg(l, "Sm", "Pgs")],
  "F-MidLow": (l) => [seg(l, "Gs", "Sn"), seg(l, "Sn", "Mes")],
  "F-LowerLip": (l) => [seg(l, "Sn", "Stm"), seg(l, "Sn", "Mes")],
  "F-UL-E": (l) => perp(l, "Ls", "Prn", "Pgs"),
  "F-LL-E": (l) => perp(l, "Li", "Prn", "Pgs"),
  "F-UL-SnPg": (l) => perp(l, "Ls", "Sn", "Pgs"),
  "F-LL-SnPg": (l) => perp(l, "Li", "Sn", "Pgs"),
  "F-Upper3": (l) => levels(l, ["Tr", "G", "Sn", "Mes"]),
  "F-Mid3": (l) => levels(l, ["Tr", "G", "Sn", "Mes"]),
  "F-Low3": (l) => levels(l, ["Tr", "G", "Sn", "Mes"]),
  "F-MidLowF": (l) => levels(l, ["G", "Sn", "Mes"]),
  "F-UpperLipF": (l) => levels(l, ["Sn", "Stm", "Mes"]),
  "F-Fifths": (l) => [seg(l, "ExR", "EnR"), seg(l, "EnR", "EnL"), seg(l, "EnL", "ExL")],
  "F-Alar": (l) => [seg(l, "AlR", "AlL"), seg(l, "EnR", "EnL")],
  "F-Chin": (l) => midlineOffset(l, "Mes"),
  "F-UDM": (l) => midlineOffset(l, "UDM"),
  "F-Cant": (l) => [plane(l, "ExR", "ExL"), plane(l, "ChR", "ChL")],
};

/**
 * The lines that make up one measurement, built from the placed landmarks, for highlighting it on the image.
 * Pieces whose landmarks are not placed are left out.
 */
export function measureLines(id: string, lm: Lm): MeasureLine[] {
  const b = CEPH[id] ?? FACE[id];
  return b ? b(lm).filter((x): x is MeasureLine => !!x) : [];
}

export const HAS_MEASURE_LINES = (id: string) => id in CEPH || id in FACE;
