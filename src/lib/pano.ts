import type { ToothStatus } from "./teeth";

/** Conditions the AI panoramic reading can report per tooth. Keys are stored; labels are shown. */
export const PANO_CONDITIONS = [
  "periapical lesion",
  "caries",
  "deep caries",
  "filling",
  "crown",
  "root canal treatment",
  "open apex",
  "root resorption",
  "short root",
  "dilacerated root",
  "periodontal bone loss",
  "fracture",
  "impacted",
  "unerupted",
  "missing",
  "retained deciduous",
  "supernumerary",
  "implant",
] as const;

export type PanoCondition = (typeof PANO_CONDITIONS)[number];

export const PANO_CONDITION_LABEL: Record<PanoCondition, string> = {
  "periapical lesion": "Lesi periapikal (curiga abses/granuloma/kista)",
  caries: "Karies",
  "deep caries": "Karies dalam (mendekati pulpa)",
  filling: "Tumpatan",
  crown: "Mahkota",
  "root canal treatment": "Perawatan saluran akar",
  "open apex": "Apeks belum menutup",
  "root resorption": "Resorpsi akar",
  "short root": "Akar pendek",
  "dilacerated root": "Dilaserasi akar",
  "periodontal bone loss": "Kehilangan tulang alveolar",
  fracture: "Fraktur",
  impacted: "Impaksi",
  unerupted: "Belum erupsi",
  missing: "Tidak ada (hilang/agenesis)",
  "retained deciduous": "Persistensi gigi sulung",
  supernumerary: "Gigi supernumerari",
  implant: "Implan",
};

export type Confidence = "high" | "medium" | "low";

export const CONFIDENCE_LABEL: Record<Confidence, string> = { high: "yakin", medium: "sedang", low: "ragu" };

export interface PanoToothFinding {
  tooth: number;
  conditions: PanoCondition[];
  /** short Indonesian description: location, size, development stage */
  note: string;
  confidence: Confidence;
}

export interface PanoAiReading {
  teeth: PanoToothFinding[];
  /** findings that are not tied to one tooth: condyles, sinus, bone, development */
  general: string;
  createdAt: string;
  model: string;
}

/** Most decisive chart status for a set of conditions; null keeps "present". */
export function chartStatus(conditions: PanoCondition[]): ToothStatus | null {
  const has = (c: PanoCondition) => conditions.includes(c);
  if (has("missing")) return "missing";
  if (has("impacted")) return "impacted";
  if (has("unerupted")) return "unerupted";
  if (has("retained deciduous")) return "retained deciduous";
  if (has("root canal treatment")) return "root-treated";
  if (has("crown")) return "crowned";
  if (has("caries") || has("deep caries")) return "carious";
  if (has("filling")) return "restored";
  return null;
}

/** Conditions that make a tooth a better extraction choice than a healthy premolar. */
export const COMPROMISING: PanoCondition[] = [
  "periapical lesion",
  "deep caries",
  "root canal treatment",
  "crown",
  "root resorption",
  "fracture",
  "periodontal bone loss",
];
