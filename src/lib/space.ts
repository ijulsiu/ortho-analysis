import { ANTERIOR_SIX, type Arch, INCISORS, MOLAR_TO_MOLAR, PREMOLAR_TO_PREMOLAR } from "./teeth";

export type Widths = Record<number, number | undefined>;

export function sumWidths(widths: Widths, teeth: number[]): { sum: number; missing: number[] } {
  let sum = 0;
  const missing: number[] = [];
  for (const t of teeth) {
    const w = widths[t];
    if (w == null || !Number.isFinite(w) || w <= 0) missing.push(t);
    else sum += w;
  }
  return { sum, missing };
}

export interface BoltonPart {
  upperSum: number;
  lowerSum: number;
  ratio: number;
  norm: number;
  sd: number;
  /** positive mm of excess tooth material, in the arch named by excessArch */
  excess: number;
  excessArch: Arch | null;
  significant: boolean;
}

export interface BoltonResult {
  overall: BoltonPart | null;
  anterior: BoltonPart | null;
  missing: number[];
}

function boltonPart(upperSum: number, lowerSum: number, norm: number, sd: number): BoltonPart {
  const ratio = (lowerSum / upperSum) * 100;
  let excess = 0;
  let excessArch: Arch | null = null;
  if (ratio > norm) {
    excess = lowerSum - (upperSum * norm) / 100;
    excessArch = "lower";
  } else if (ratio < norm) {
    excess = upperSum - (lowerSum * 100) / norm;
    excessArch = "upper";
  }
  return {
    upperSum,
    lowerSum,
    ratio,
    norm,
    sd,
    excess,
    excessArch,
    significant: Math.abs(ratio - norm) > 2 * sd || excess > 2,
  };
}

/** Bolton tooth size analysis: overall 91.3 ± 1.91 %, anterior 77.2 ± 1.65 %. */
export function bolton(widths: Widths): BoltonResult {
  const u12 = sumWidths(widths, MOLAR_TO_MOLAR.upper);
  const l12 = sumWidths(widths, MOLAR_TO_MOLAR.lower);
  const u6 = sumWidths(widths, ANTERIOR_SIX.upper);
  const l6 = sumWidths(widths, ANTERIOR_SIX.lower);
  const missing = Array.from(new Set([...u12.missing, ...l12.missing]));
  return {
    overall: u12.missing.length === 0 && l12.missing.length === 0 ? boltonPart(u12.sum, l12.sum, 91.3, 1.91) : null,
    anterior: u6.missing.length === 0 && l6.missing.length === 0 ? boltonPart(u6.sum, l6.sum, 77.2, 1.65) : null,
    missing,
  };
}

export type CrowdingSeverity = "spacing" | "none" | "mild" | "moderate" | "severe";

/** Proffit: under 4 mm mild, 4 to 9 mm moderate (borderline), 10 mm or more severe. */
export function classifyDiscrepancy(discrepancy: number): CrowdingSeverity {
  if (discrepancy > 1) return "spacing";
  if (discrepancy >= -1) return "none";
  const c = -discrepancy;
  if (c < 4) return "mild";
  if (c < 10) return "moderate";
  return "severe";
}

export interface ArchInput {
  widths: Widths;
  /** available arch perimeter from mesial of first molar to mesial of first molar, mm */
  archPerimeter?: number;
  /** lower arch only: curve of Spee depth on each side, mm */
  speeLeft?: number;
  speeRight?: number;
}

export interface CephForSpace {
  FMA?: number | null;
  FMIA?: number | null;
  "U1-NA-mm"?: number | null;
  "L1-APog"?: number | null;
}

export interface SpaceItem {
  label: string;
  /** negative = space needed, positive = space gained */
  mm: number;
  note: string;
}

export interface ArchSpace {
  arch: Arch;
  required: number | null;
  available: number | null;
  /** available minus required; negative is crowding */
  archDiscrepancy: number | null;
  items: SpaceItem[];
  /** sum of the items, the total space situation used for the extraction decision */
  total: number | null;
  severity: CrowdingSeverity | null;
  missingTeeth: number[];
}

/** Merrifield: target FMIA is 68 for FMA 22–28, 65 for FMA above 28, and IMPA ≤ 92 for FMA below 22. */
export function targetFMIA(fma: number): number {
  if (fma < 22) return 180 - fma - 92;
  if (fma <= 28) return 68;
  return 65;
}

/** Tweed head plate correction, mm of arch length: (target FMIA − actual FMIA) × 0.8. Negative = space needed. */
export function headPlateCorrection(fma: number, fmia: number): number {
  return -(targetFMIA(fma) - fmia) * 0.8;
}

/** Curve of Spee levelling: about 1 mm of arch length per mm of mean curve depth (approximation). */
export function speeLevelling(left: number, right: number): number {
  return -((left + right) / 2);
}

export function archSpace(arch: Arch, input: ArchInput, ceph: CephForSpace = {}): ArchSpace {
  const req = sumWidths(input.widths, PREMOLAR_TO_PREMOLAR[arch]);
  const required = req.missing.length === 0 ? req.sum : null;
  const available = input.archPerimeter && input.archPerimeter > 0 ? input.archPerimeter : null;
  const archDiscrepancy = required != null && available != null ? available - required : null;
  const items: SpaceItem[] = [];
  if (archDiscrepancy != null) {
    items.push({
      label: "Arch length discrepancy",
      mm: archDiscrepancy,
      note: `Available ${available!.toFixed(1)} mm minus tooth material ${required!.toFixed(1)} mm.`,
    });
  }
  if (arch === "lower") {
    if (input.speeLeft != null && input.speeRight != null && (input.speeLeft > 0 || input.speeRight > 0)) {
      items.push({
        label: "Curve of Spee levelling",
        mm: speeLevelling(input.speeLeft, input.speeRight),
        note: `Mean depth ${((input.speeLeft + input.speeRight) / 2).toFixed(1)} mm.`,
      });
    }
    if (ceph.FMA != null && ceph.FMIA != null) {
      const corr = headPlateCorrection(ceph.FMA, ceph.FMIA);
      items.push({
        label: "Lower incisor position (Tweed head plate)",
        mm: corr,
        note: `FMIA ${ceph.FMIA.toFixed(1)}°, target ${targetFMIA(ceph.FMA).toFixed(0)}° for FMA ${ceph.FMA.toFixed(1)}°.`,
      });
    }
  } else if (ceph["U1-NA-mm"] != null) {
    const excess = ceph["U1-NA-mm"] - 4;
    const within = Math.abs(excess) <= 1;
    items.push({
      label: "Upper incisor position (to U1–NA 4 mm)",
      mm: within ? 0 : -excess * 2,
      note: within
        ? `U1–NA ${ceph["U1-NA-mm"].toFixed(1)} mm, within 1 mm of target: no correction.`
        : `U1–NA ${ceph["U1-NA-mm"].toFixed(1)} mm. Each 1 mm of incisor movement uses about 2 mm of arch length.`,
    });
  }
  const total = items.length ? items.reduce((s, i) => s + i.mm, 0) : null;
  return {
    arch,
    required,
    available,
    archDiscrepancy,
    items,
    total,
    severity: total != null ? classifyDiscrepancy(total) : null,
    missingTeeth: req.missing,
  };
}

export interface PontResult {
  incisorSum: number;
  premolarIdeal: number;
  molarIdeal: number;
  premolarMeasured?: number;
  molarMeasured?: number;
  premolarDiff?: number;
  molarDiff?: number;
}

/** Pont's index from the four upper incisors. Population validity is limited; use as a guide only. */
export function pont(widths: Widths, premolarWidth?: number, molarWidth?: number): PontResult | null {
  const si = sumWidths(widths, INCISORS.upper);
  if (si.missing.length) return null;
  const premolarIdeal = (si.sum * 100) / 80;
  const molarIdeal = (si.sum * 100) / 64;
  return {
    incisorSum: si.sum,
    premolarIdeal,
    molarIdeal,
    premolarMeasured: premolarWidth,
    molarMeasured: molarWidth,
    premolarDiff: premolarWidth != null ? premolarWidth - premolarIdeal : undefined,
    molarDiff: molarWidth != null ? molarWidth - molarIdeal : undefined,
  };
}

/** Tanaka–Johnston prediction of unerupted canine + premolars, per quadrant (mixed dentition only). */
export function tanakaJohnston(widths: Widths): { upper: number; lower: number } | null {
  const li = sumWidths(widths, INCISORS.lower);
  if (li.missing.length) return null;
  return { upper: li.sum / 2 + 11, lower: li.sum / 2 + 10.5 };
}
