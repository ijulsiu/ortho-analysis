export type Arch = "upper" | "lower";

/** FDI numbers of the permanent teeth in arch order, patient right to patient left. */
export const ARCH_ORDER: Record<Arch, number[]> = {
  upper: [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28],
  lower: [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38],
};

/** Teeth from first molar to first molar (Bolton overall set). */
export const MOLAR_TO_MOLAR: Record<Arch, number[]> = {
  upper: [16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26],
  lower: [46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36],
};

/** Teeth mesial to the first molars (space analysis, second premolar to second premolar). */
export const PREMOLAR_TO_PREMOLAR: Record<Arch, number[]> = {
  upper: [15, 14, 13, 12, 11, 21, 22, 23, 24, 25],
  lower: [45, 44, 43, 42, 41, 31, 32, 33, 34, 35],
};

export const ANTERIOR_SIX: Record<Arch, number[]> = {
  upper: [13, 12, 11, 21, 22, 23],
  lower: [43, 42, 41, 31, 32, 33],
};

export const INCISORS: Record<Arch, number[]> = {
  upper: [12, 11, 21, 22],
  lower: [42, 41, 31, 32],
};

const TYPE_EN: Record<number, string> = {
  1: "central incisor",
  2: "lateral incisor",
  3: "canine",
  4: "first premolar",
  5: "second premolar",
  6: "first molar",
  7: "second molar",
  8: "third molar",
};

const QUADRANT_EN: Record<number, string> = {
  1: "upper right",
  2: "upper left",
  3: "lower left",
  4: "lower right",
};

const TYPE: Record<number, string> = {
  1: "insisif sentral",
  2: "insisif lateral",
  3: "kaninus",
  4: "premolar pertama",
  5: "premolar kedua",
  6: "molar pertama",
  7: "molar kedua",
  8: "molar ketiga",
};

const QUADRANT: Record<number, string> = {
  1: "kanan atas",
  2: "kiri atas",
  3: "kiri bawah",
  4: "kanan bawah",
};

/** Indonesian clinical name, e.g. "premolar pertama kanan atas". */
export function toothName(fdi: number): string {
  return `${TYPE[fdi % 10]} ${QUADRANT[Math.floor(fdi / 10)]}`;
}

export function toothNameEn(fdi: number): string {
  return `${QUADRANT_EN[Math.floor(fdi / 10)]} ${TYPE_EN[fdi % 10]}`;
}

export function archOf(fdi: number): Arch {
  const q = Math.floor(fdi / 10);
  return q === 1 || q === 2 ? "upper" : "lower";
}

export const ALL_TEETH = [...ARCH_ORDER.upper, ...ARCH_ORDER.lower];

export type ToothStatus =
  | "present"
  | "missing"
  | "unerupted"
  | "impacted"
  | "extracted"
  | "retained deciduous"
  | "carious"
  | "restored"
  | "root-treated"
  | "crowned";

export const TOOTH_STATUS_LABEL: Record<ToothStatus, string> = {
  present: "ada",
  missing: "hilang",
  unerupted: "belum erupsi",
  impacted: "impaksi",
  extracted: "sudah dicabut",
  "retained deciduous": "persistensi gigi susu",
  carious: "karies",
  restored: "tumpatan",
  "root-treated": "perawatan saluran akar",
  crowned: "mahkota",
};

export const TOOTH_STATUSES: ToothStatus[] = [
  "present",
  "missing",
  "unerupted",
  "impacted",
  "extracted",
  "retained deciduous",
  "carious",
  "restored",
  "root-treated",
  "crowned",
];

/**
 * Average mesiodistal crown widths, mm (Wheeler's Dental Anatomy).
 * Used only to estimate a photo's scale when it has no ruler and no measured tooth.
 */
export const MEAN_WIDTH: Record<number, number> = (() => {
  const upper = [8.5, 6.5, 7.5, 7.0, 6.5, 10.0, 9.0];
  const lower = [5.0, 5.5, 7.0, 7.0, 7.0, 11.0, 10.5];
  const out: Record<number, number> = {};
  for (let i = 1; i <= 7; i++) {
    out[10 + i] = out[20 + i] = upper[i - 1];
    out[30 + i] = out[40 + i] = lower[i - 1];
  }
  return out;
})();

/** Teeth from the right tooth `n` to the left tooth `n` of one arch, e.g. n = 3 gives 13 12 11 21 22 23. */
export function segmentTeeth(arch: Arch, n: number): number[] {
  const [right, left] = arch === "upper" ? [10, 20] : [40, 30];
  const out: number[] = [];
  for (let i = n; i >= 1; i--) out.push(right + i);
  for (let i = 1; i <= n; i++) out.push(left + i);
  return out;
}

/** Sum of mesiodistal widths of segmentTeeth(arch, n); null with the missing teeth when any width is unknown. */
export function segmentSum(widths: Partial<Record<number, number>>, arch: Arch, n: number): { sum: number | null; missing: number[] } {
  const teeth = segmentTeeth(arch, n);
  const missing = teeth.filter((t) => !(widths[t]! > 0));
  return { sum: missing.length ? null : teeth.reduce((s, t) => s + widths[t]!, 0), missing };
}
