import { effectiveNorms } from "./ceph/norms";
import { dist, smoothCurveLength } from "./geometry";
import { type CephContext, type MeasureResult, evaluate, resultMap } from "./ceph/analyses";
import { type ArchSpace, type BoltonResult, type PontResult, type Widths, archSpace, bolton, pont } from "./space";
import type { ArchModel, Calibration, Patient, Settings, Visit } from "./types";
import { ageAt } from "./types";
import { MOLAR_TO_MOLAR, ARCH_ORDER } from "./teeth";

export function mmPerPx(cal: Calibration | undefined): number | null {
  if (!cal?.p1 || !cal.p2 || !cal.mm || cal.mm <= 0) return null;
  const px = dist(cal.p1, cal.p2);
  if (px <= 0) return null;
  const mag = 1 + (cal.magnificationPct ?? 0) / 100;
  return cal.mm / px / mag;
}

/** Tooth widths for an arch: typed caliper values win over photo points. */
export function archWidths(model: ArchModel): Widths {
  const scale = mmPerPx(model.calibration);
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
  const scale = mmPerPx(model.calibration);
  if (scale == null || model.perimeterPoints.length < 2) return undefined;
  return smoothCurveLength(model.perimeterPoints) * scale;
}

export function archWidthMeasure(model: ArchModel, kind: "canine" | "premolar" | "molar"): number | undefined {
  const manual = model.manualArchWidths[kind];
  if (manual != null && manual > 0) return manual;
  const scale = mmPerPx(model.calibration);
  const pts = model.widthPoints[kind];
  if (scale == null || !pts) return undefined;
  return dist(pts[0], pts[1]) * scale;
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
  archWidths: {
    upper: Partial<Record<"canine" | "premolar" | "molar", number>>;
    lower: Partial<Record<"canine" | "premolar" | "molar", number>>;
  };
}

export function analyse(patient: Patient, visit: Visit, settings: Settings): Analysis {
  const age = ageAt(patient, visit.date);
  const scale = mmPerPx(visit.ceph.calibration);
  const ctx: CephContext = { lm: visit.ceph.landmarks, mmPerPx: scale, sex: patient.sex, ageYears: age };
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
    bolton: bolton(widths),
    pont: pont(widths, upperArchWidths.premolar, upperArchWidths.molar),
    archWidths: { upper: upperArchWidths, lower: aw(lowerM) },
  };
}
