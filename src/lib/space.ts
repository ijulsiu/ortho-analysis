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
  /** why the ratio is not computed, when it is withheld rather than incomplete */
  blocked?: string;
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
  /** target U1–NA distance, mm (default 4, Steiner) */
  u1naTarget?: number;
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
      label: "Diskrepansi panjang lengkung",
      mm: archDiscrepancy,
      note: `Ruang tersedia ${available!.toFixed(1)} mm dikurangi lebar gigi ${required!.toFixed(1)} mm.`,
    });
  }
  if (arch === "lower") {
    if (input.speeLeft != null && input.speeRight != null && (input.speeLeft > 0 || input.speeRight > 0)) {
      items.push({
        label: "Leveling kurva Spee",
        mm: speeLevelling(input.speeLeft, input.speeRight),
        note: `Kedalaman rata-rata ${((input.speeLeft + input.speeRight) / 2).toFixed(1)} mm.`,
      });
    }
    if (ceph.FMA != null && ceph.FMIA != null) {
      const corr = headPlateCorrection(ceph.FMA, ceph.FMIA);
      items.push({
        label: "Posisi insisif bawah (head plate Tweed)",
        mm: corr,
        note: `FMIA ${ceph.FMIA.toFixed(1)}°, target ${targetFMIA(ceph.FMA).toFixed(0)}° untuk FMA ${ceph.FMA.toFixed(1)}°.`,
      });
    }
  } else if (ceph["U1-NA-mm"] != null) {
    const target = ceph.u1naTarget ?? 4;
    const excess = ceph["U1-NA-mm"] - target;
    const within = Math.abs(excess) <= 1;
    items.push({
      label: `Posisi insisif atas (ke U1–NA ${target} mm)`,
      mm: within ? 0 : -excess * 2,
      note: within
        ? `U1–NA ${ceph["U1-NA-mm"].toFixed(1)} mm, dalam 1 mm dari target: tanpa koreksi.`
        : `U1–NA ${ceph["U1-NA-mm"].toFixed(1)} mm. Tiap 1 mm pergerakan insisif memakai sekitar 2 mm panjang lengkung.`,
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

export interface IprContact {
  /** the two teeth sharing the contact, mesial-to-distal order not implied */
  teeth: [number, number];
  /** enamel to remove at this contact, both surfaces together, mm */
  mm: number;
}

export interface BoltonPlan {
  part: "anterior" | "overall";
  /** arch with the excess tooth material, where IPR is done */
  arch: Arch;
  excess: number;
  contacts: IprContact[];
  iprTotal: number;
  /** excess left after the suggested IPR */
  residual: number;
  /** add material to the other arch instead of, or as well as, IPR */
  buildUp: { teeth: number[]; mm: number; text: string } | null;
  notes: string[];
}

/** Contacts that IPR may reach, with a conservative per-contact maximum (both surfaces, mm). */
function contactCaps(arch: Arch, part: "anterior" | "overall"): { teeth: [number, number]; cap: number }[] {
  const t = MOLAR_TO_MOLAR[arch];
  const kind = (n: number) => {
    const u = n % 10;
    return u <= 2 ? "incisor" : u === 3 ? "canine" : u <= 5 ? "premolar" : "molar";
  };
  const out: { teeth: [number, number]; cap: number }[] = [];
  for (let i = 0; i < t.length - 1; i++) {
    const a = t[i];
    const b = t[i + 1];
    const ka = kind(a);
    const kb = kind(b);
    const anterior = ka !== "premolar" && ka !== "molar" && kb !== "premolar" && kb !== "molar";
    if (part === "anterior") {
      // inside the canine-to-canine segment, plus the distal surface of each canine (one surface only)
      if (anterior) out.push({ teeth: [a, b], cap: 0.5 });
      else if (ka === "canine" || kb === "canine") out.push({ teeth: [a, b], cap: 0.3 });
    } else if (!anterior) {
      // overall plans use the posterior contacts, distal of canine to mesial of first molar
      const cap = ka === "canine" || kb === "canine" ? 0.6 : 0.8;
      out.push({ teeth: [a, b], cap: ka === "molar" || kb === "molar" ? 0.6 : cap });
    }
  }
  return out;
}

const round05 = (n: number) => Math.round(n * 20) / 20;

/**
 * Suggest interproximal reduction for a Bolton discrepancy.
 * Caps: about half the proximal enamel, 0.25 mm a surface on incisors, more on canines and premolars.
 * The anterior plan runs first; the overall plan only treats what the anterior IPR leaves.
 */
export function boltonPlans(widths: Widths, b: BoltonResult, threshold = 1.5): BoltonPlan[] {
  const plans: BoltonPlan[] = [];
  let anteriorIpr: { arch: Arch; mm: number } | null = null;
  const make = (part: "anterior" | "overall", p: BoltonPart, already: number): BoltonPlan | null => {
    if (!p.excessArch) return null;
    const excess = p.excess - already;
    if (excess < threshold) return null;
    const arch = p.excessArch;
    const caps = contactCaps(arch, part);
    const capacity = caps.reduce((s, c) => s + c.cap, 0);
    const share = Math.min(1, excess / capacity);
    const contacts = caps.map((c) => ({ teeth: c.teeth, mm: round05(c.cap * share) })).filter((c) => c.mm > 0);
    const iprTotal = contacts.reduce((s, c) => s + c.mm, 0);
    const residual = Math.max(0, excess - iprTotal);
    const notes: string[] = [];
    const other: Arch = arch === "upper" ? "lower" : "upper";
    let buildUp: BoltonPlan["buildUp"] = null;
    const laterals = other === "upper" ? [12, 22] : [];
    const small = laterals.filter((t) => (widths[t] ?? 99) < 6);
    if (small.length) {
      const mm = small.reduce((s, t) => s + (6.5 - (widths[t] ?? 6.5)), 0);
      buildUp = {
        teeth: small,
        mm,
        text: `Insisif lateral atas ${small.join(" dan ")} lebarnya di bawah 6 mm. Build-up komposit sampai sekitar 6,5 mm menambah ${mm.toFixed(1)} mm pada rahang atas dan dapat menggantikan sebagian IPR.`,
      };
    }
    if (residual > 0.2) {
      notes.push(`IPR sampai batas ini masih menyisakan ${residual.toFixed(1)} mm.`);
      if (arch === "lower" && part === "anterior" && p.excess >= 3) {
        notes.push("Kelebihan anterior bawah sebesar ini adalah indikasi klasik ekstraksi satu insisif bawah, bila rahang bawah juga berjejal.");
      } else {
        notes.push(`Pertimbangkan penambahan material pada ${other === "upper" ? "rahang atas" : "rahang bawah"}, atau selesaikan dengan overjet dan overbite sedikit lebih besar.`);
      }
    }
    notes.push("Ukur ketebalan email pada radiograf sebelum IPR, poles dan aplikasikan fluor sesudahnya, dan bagi dalam beberapa kunjungan.");
    return { part, arch, excess, contacts, iprTotal, residual, buildUp, notes };
  };
  if (b.anterior) {
    const plan = make("anterior", b.anterior, 0);
    if (plan) {
      plans.push(plan);
      anteriorIpr = { arch: plan.arch, mm: plan.iprTotal };
    }
  }
  if (b.overall) {
    const already = anteriorIpr && anteriorIpr.arch === b.overall.excessArch ? anteriorIpr.mm : 0;
    const plan = make("overall", b.overall, already);
    if (plan) plans.push(plan);
  }
  return plans;
}

export interface HowesResult {
  arch: Arch;
  /** tooth material: sum of the mesiodistal widths of the 12 teeth from first molar to first molar, mm */
  toothMaterial: number;
  /** premolar diameter: arch width between the buccal cusp tips of the first premolars, mm */
  premolarWidth?: number;
  /** true when the premolar width was taken from the Pont interpremolar measurement (pits), not typed */
  premolarFromPont?: boolean;
  /** premolar basal arch width at the level of the premolar apices (canine fossa), mm, measured on the cast */
  basalWidth?: number;
  /** premolar width / tooth material × 100 (about 43% in a well-proportioned arch) */
  premolarIndex?: number;
  /** basal width / tooth material × 100 */
  basalIndex?: number;
  /** Howes: below 37% extraction, 37–44% borderline, 44% or more enough basal bone */
  verdict?: "extraction" | "borderline" | "adequate";
}

/**
 * Howes' analysis: is the apical base wide enough to carry the teeth?
 * The basal width must be measured on the study cast with a caliper; it cannot be read from an occlusal photo.
 */
export function howes(widths: Widths, arch: Arch, premolarWidth?: number, basalWidth?: number, premolarFromPont = false): HowesResult | null {
  const tm = sumWidths(widths, MOLAR_TO_MOLAR[arch]);
  if (tm.missing.length) return null;
  const r: HowesResult = { arch, toothMaterial: tm.sum };
  if (premolarWidth != null && premolarWidth > 0) {
    r.premolarWidth = premolarWidth;
    r.premolarFromPont = premolarFromPont;
    r.premolarIndex = (premolarWidth / tm.sum) * 100;
  }
  if (basalWidth != null && basalWidth > 0) {
    r.basalWidth = basalWidth;
    r.basalIndex = (basalWidth / tm.sum) * 100;
    r.verdict = r.basalIndex < 37 ? "extraction" : r.basalIndex < 44 ? "borderline" : "adequate";
  }
  return r;
}

export interface CareyResult {
  /** lower arch length discrepancy, available minus required; negative is crowding, mm */
  discrepancy: number;
  band: "none" | "ipr" | "second-premolar" | "first-premolar";
  text: string;
}

/** Carey's lower arch analysis: the size of the discrepancy suggests how to gain the space. */
export function carey(lowerDiscrepancy: number | null): CareyResult | null {
  if (lowerDiscrepancy == null) return null;
  const crowd = -lowerDiscrepancy;
  if (crowd <= 0) return { discrepancy: lowerDiscrepancy, band: "none", text: "Tidak ada kekurangan ruang di rahang bawah." };
  if (crowd <= 2.5) return { discrepancy: lowerDiscrepancy, band: "ipr", text: "Kekurangan 0–2,5 mm: cukup dengan pengurangan proksimal (IPR)." };
  if (crowd <= 5) return { discrepancy: lowerDiscrepancy, band: "second-premolar", text: "Kekurangan 2,5–5 mm: pertimbangkan ekstraksi premolar kedua." };
  return { discrepancy: lowerDiscrepancy, band: "first-premolar", text: "Kekurangan lebih dari 5 mm: pertimbangkan ekstraksi premolar pertama." };
}
