import { type AnbRule, anbRule, effectiveNorms } from "./ceph/norms";
import { dist, smoothCurveLength } from "./geometry";
import { type CephContext, type MeasureResult, evaluate, resultMap } from "./ceph/analyses";
import { type ArchSpace, type BoltonResult, type CareyResult, type HowesResult, type MixedResult, type PontResult, type Widths, archSpace, bolton, carey, howes, mixedDentition, pont } from "./space";
import type { ArchModel, Calibration, Patient, Settings, Visit } from "./types";
import { ageAt } from "./types";
import { evaluateFace } from "./face";
import { type SanityWarning, cephSanity } from "./ceph/sanity";
import { type Arch, MEAN_WIDTH, MOLAR_TO_MOLAR, ARCH_ORDER } from "./teeth";

export function mmPerPx(cal: Calibration | undefined): number | null {
  if (!cal?.p1 || !cal.p2 || !cal.mm || cal.mm <= 0) return null;
  const px = dist(cal.p1, cal.p2);
  if (px <= 0) return null;
  const mag = 1 + (cal.magnificationPct ?? 0) / 100;
  return cal.mm / px / mag;
}

export type ScaleSource = "ruler" | "tooth" | "estimate";

/**
 * Scale of an occlusal photo, best source first: a ruler in the photo, one tooth measured by caliper,
 * or (least accurate) average tooth sizes over the traced teeth.
 */
export function archScale(model: ArchModel): { k: number; source: ScaleSource } | null {
  const r = mmPerPx(model.calibration);
  if (r != null) return { k: r, source: "ruler" };
  const ref = model.refTooth;
  if (ref && ref.mm > 0) {
    const p = model.points[ref.tooth];
    if (p?.m && p?.d) {
      const px = dist(p.m, p.d);
      if (px > 0) return { k: ref.mm / px, source: "tooth" };
    }
  }
  if (model.estimateScale) {
    let mm = 0;
    let px = 0;
    let n = 0;
    for (const [t, p] of Object.entries(model.points)) {
      const mean = MEAN_WIDTH[+t];
      if (!mean || !p?.m || !p?.d) continue;
      mm += mean;
      px += dist(p.m, p.d);
      n++;
    }
    if (n >= 4 && px > 0) return { k: mm / px, source: "estimate" };
  }
  return null;
}

/** Tooth widths for an arch, traced on the occlusal photo. Typed caliper values, when given, replace a tooth's photo width. */
export function archWidths(model: ArchModel): Widths {
  const scale = archScale(model)?.k ?? null;
  const out: Widths = {};
  const teeth = new Set<number>([...ARCH_ORDER.upper, ...ARCH_ORDER.lower]);
  for (const t of teeth) {
    const manual = model.manualWidths[t];
    if (manual != null && manual > 0) {
      out[t] = manual;
      continue;
    }
    const p = model.points[t];
    if (scale != null && p?.m && p?.d) out[t] = dist(p.m, p.d) * scale;
  }
  return out;
}

export function archPerimeter(model: ArchModel): number | undefined {
  if (model.manualPerimeter != null && model.manualPerimeter > 0) return model.manualPerimeter;
  const scale = archScale(model)?.k ?? null;
  if (scale == null || model.perimeterPoints.length < 2) return undefined;
  return smoothCurveLength(model.perimeterPoints) * scale;
}

export function archWidthMeasure(model: ArchModel, kind: "canine" | "premolar" | "molar"): number | undefined {
  const manual = model.manualArchWidths[kind];
  if (manual != null && manual > 0) return manual;
  const scale = archScale(model)?.k ?? null;
  const pts = model.widthPoints[kind];
  // the first click stores one point; the width exists only once both are placed
  if (scale == null || !pts?.[0] || !pts[1]) return undefined;
  return dist(pts[0], pts[1]) * scale;
}

/**
 * Oblique photos shrink the posterior teeth, whose widths run front to back, against the incisors.
 * Compares the traced first molar to central incisor ratio with the ratio of average sizes.
 */
export function perspectiveCheck(model: ArchModel, arch: Arch): { observed: number; expected: number; shortfall: number } | null {
  const px = (t: number) => {
    const p = model.points[t];
    return p?.m && p?.d ? dist(p.m, p.d) : null;
  };
  const [m1, m2, i1, i2] = arch === "upper" ? [16, 26, 11, 21] : [46, 36, 41, 31];
  const molars = [px(m1), px(m2)].filter((v): v is number => v != null);
  const incisors = [px(i1), px(i2)].filter((v): v is number => v != null);
  if (!molars.length || !incisors.length) return null;
  const observed = molars.reduce((a, b) => a + b, 0) / molars.length / (incisors.reduce((a, b) => a + b, 0) / incisors.length);
  const expected = MEAN_WIDTH[m1] / MEAN_WIDTH[i1];
  return { observed, expected, shortfall: 1 - observed / expected };
}

/** Bolton is a ratio between the arches, so it is withheld when a width rests on an estimated photo scale. */
function boltonFor(widths: Widths, visit: Visit): BoltonResult {
  const estimated = (["upper", "lower"] as Arch[]).some((a) => {
    const m = visit.models[a];
    if (archScale(m)?.source !== "estimate") return false;
    return MOLAR_TO_MOLAR[a].some((t) => !(m.manualWidths[t] > 0) && m.points[t]?.m && m.points[t]?.d);
  });
  if (estimated) return { overall: null, anterior: null, missing: [], blocked: "Perlu penggaris atau satu gigi yang diukur kaliper pada tiap foto oklusal: skala estimasi membuat rasio ini tidak bermakna." };
  return bolton(widths);
}

export interface Analysis {
  age: number | null;
  ceph: MeasureResult[];
  cephValues: Record<string, number | null>;
  cephCalibrated: boolean;
  widths: Widths;
  upper: ArchSpace;
  lower: ArchSpace;
  bolton: BoltonResult;
  pont: PontResult | null;
  /** where each arch's photo scale came from; null when the arch photo is not scaled */
  scaleSource: Record<Arch, ScaleSource | null>;
  /** skeletal class limits from the chosen norm set */
  anbRule: AnbRule;
  archWidths: {
    upper: Partial<Record<"canine" | "premolar" | "molar", number>>;
    lower: Partial<Record<"canine" | "premolar" | "molar", number>>;
  };
  howes: Record<Arch, HowesResult | null>;
  carey: CareyResult | null;
  /** mixed dentition space analysis, when switched on for the visit */
  mixed: MixedResult | null;
  /** landmark placements that look anatomically wrong */
  cephWarnings: SanityWarning[];
  /** soft tissue measures from the extraoral photos */
  face: { profile: MeasureResult[]; frontal: MeasureResult[] };
}

function howesFor(widths: Widths, arch: Arch, m: ArchModel, pontPremolar: number | undefined): HowesResult | null {
  const typed = m.howesPremolarWidth;
  return howes(widths, arch, typed ?? pontPremolar, m.howesBasalWidth, typed == null && pontPremolar != null);
}

export function analyse(patient: Patient, visit: Visit, settings: Settings): Analysis {
  const age = ageAt(patient, visit.date);
  const scale = mmPerPx(visit.ceph.calibration);
  const ctx: CephContext = { lm: visit.ceph.landmarks, mmPerPx: scale, sex: patient.sex, ageYears: age, notVisible: visit.ceph.notVisible ?? [] };
  const norms = effectiveNorms(settings);
  const ceph = evaluate(ctx, norms);
  const v = resultMap(ceph);
  const upperW = archWidths(visit.models.upper);
  const lowerW = archWidths(visit.models.lower);
  const widths: Widths = {};
  for (const t of MOLAR_TO_MOLAR.upper) widths[t] = upperW[t];
  for (const t of [17, 18, 27, 28]) widths[t] = upperW[t];
  for (const t of MOLAR_TO_MOLAR.lower) widths[t] = lowerW[t];
  for (const t of [37, 38, 47, 48]) widths[t] = lowerW[t];
  const lowerM = visit.models.lower;
  const upper = archSpace("upper", { widths, archPerimeter: archPerimeter(visit.models.upper) }, { "U1-NA-mm": v["U1-NA-mm"], u1naTarget: norms["U1-NA-mm"]?.mean });
  const lower = archSpace(
    "lower",
    { widths, archPerimeter: archPerimeter(lowerM), speeLeft: lowerM.speeLeft, speeRight: lowerM.speeRight },
    { FMA: v.FMA, FMIA: v.FMIA },
  );
  const aw = (m: ArchModel) => ({
    canine: archWidthMeasure(m, "canine"),
    premolar: archWidthMeasure(m, "premolar"),
    molar: archWidthMeasure(m, "molar"),
  });
  const upperArchWidths = aw(visit.models.upper);
  return {
    age,
    ceph,
    cephValues: v,
    cephCalibrated: scale != null,
    widths,
    upper,
    lower,
    bolton: boltonFor(widths, visit),
    scaleSource: { upper: archScale(visit.models.upper)?.source ?? null, lower: archScale(visit.models.lower)?.source ?? null },
    pont: pont(widths, upperArchWidths.premolar, upperArchWidths.molar),
    anbRule: anbRule(settings),
    archWidths: { upper: upperArchWidths, lower: aw(lowerM) },
    howes: {
      upper: howesFor(widths, "upper", visit.models.upper, upperArchWidths.premolar),
      lower: howesFor(widths, "lower", lowerM, aw(lowerM).premolar),
    },
    carey: carey(lower.archDiscrepancy),
    mixed: visit.mixedDentition ? mixedDentition(widths, visit.mixedDentition, { upper: upper.available, lower: lower.available }) : null,
    cephWarnings: cephSanity(visit.ceph.landmarks, scale, ceph),
    face: { profile: evaluateFace(visit, "profile", patient.sex, age), frontal: evaluateFace(visit, "frontal", patient.sex, age) },
  };
}
