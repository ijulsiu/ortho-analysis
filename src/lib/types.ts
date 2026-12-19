import type { SimInput } from "./simulate";
import type { Pt } from "./geometry";
import type { Norm, Sex } from "./ceph/analyses";
import type { FaceTracing } from "./face";
import type { ToothStatus } from "./teeth";
import type { PanoAiReading } from "./pano";

export type { Sex, Norm };

export interface Patient {
  id: string;
  name: string;
  sex: Sex;
  dob?: string;
  /** age in years when the record was created, used when the date of birth is unknown */
  ageAtCreation?: number;
  recordNo?: string;
  chiefComplaint?: string;
  medicalHistory?: string;
  createdAt: string;
}

export type ImageKind =
  | "ceph"
  | "pano"
  | "occlusal-upper"
  | "occlusal-lower"
  | "model-upper"
  | "model-lower"
  | "model-front"
  | "model-right"
  | "model-left"
  | "intraoral-front"
  | "intraoral-right"
  | "intraoral-left"
  | "extraoral-front"
  | "extraoral-smile"
  | "extraoral-profile"
  | "extraoral-45"
  | "other";

export const IMAGE_KIND_LABEL: Record<ImageKind, string> = {
  ceph: "Sefalogram lateral",
  pano: "Panoramik",
  "occlusal-upper": "Oklusal rahang atas",
  "occlusal-lower": "Oklusal rahang bawah",
  "model-upper": "Model studi oklusal rahang atas",
  "model-lower": "Model studi oklusal rahang bawah",
  "model-front": "Model studi oklusi dari depan",
  "model-right": "Model studi dari kanan",
  "model-left": "Model studi dari kiri",
  "intraoral-front": "Intraoral depan",
  "intraoral-right": "Intraoral kanan",
  "intraoral-left": "Intraoral kiri",
  "extraoral-front": "Ekstraoral depan",
  "extraoral-smile": "Ekstraoral senyum",
  "extraoral-profile": "Ekstraoral profil",
  "extraoral-45": "Ekstraoral 45°",
  other: "Lainnya",
};

/** Image kinds that can be traced for tooth widths, best first: a photo of the study cast has no mirror or cheek distortion. */
export const ARCH_IMAGE_KINDS: Record<"upper" | "lower", ImageKind[]> = {
  upper: ["model-upper", "occlusal-upper"],
  lower: ["model-lower", "occlusal-lower"],
};

export interface ImageRef {
  id: string;
  kind: ImageKind;
  name: string;
  width: number;
  height: number;
  addedAt: string;
  /** set after rotate, flip or straighten: the untouched upload and the transform from it to this image */
  edit?: { originalId: string; matrix: [number, number, number, number, number, number]; width0: number; height0: number };
}

export interface Calibration {
  p1?: Pt;
  p2?: Pt;
  /** real distance between p1 and p2, mm */
  mm?: number;
  /** radiographic magnification to remove, percent. Leave 0 when the ruler sits in the midsagittal plane. */
  magnificationPct?: number;
}

export type CVMStage = "CS1" | "CS2" | "CS3" | "CS4" | "CS5" | "CS6";

export interface CephTracing {
  imageId?: string;
  landmarks: Record<string, Pt>;
  /** landmarks placed by AI and not yet reviewed */
  aiUnreviewed: string[];
  /** landmarks the clinician marked as not visible on this image; measurements that need them are skipped */
  notVisible?: string[];
  calibration: Calibration;
  cvm?: CVMStage;
}

export interface ToothPoints {
  m?: Pt;
  d?: Pt;
}

export interface ArchModel {
  imageId?: string;
  calibration: Calibration;
  points: Record<number, ToothPoints>;
  /** caliper widths typed in by hand, override photo measurement */
  manualWidths: Record<number, number>;
  perimeterPoints: Pt[];
  manualPerimeter?: number;
  widthPoints: Partial<Record<"canine" | "premolar" | "molar", [Pt, Pt]>>;
  manualArchWidths: Partial<Record<"canine" | "premolar" | "molar", number>>;
  speeLeft?: number;
  speeRight?: number;
  aiUnreviewed: number[];
  /** scale from one tooth measured by caliper, when the photo has no ruler */
  refTooth?: { tooth: number; mm: number };
  /** scale from average tooth sizes, when there is neither a ruler nor a measured tooth */
  estimateScale?: boolean;
  /** Howes: arch width between the buccal cusp tips of the first premolars, mm */
  howesPremolarWidth?: number;
  /** Howes: basal arch width at the premolar apices (canine fossa), measured on the cast with a caliper, mm */
  howesBasalWidth?: number;
}

export type MolarClass = "I" | "II-half" | "II-full" | "III-half" | "III-full";

export const MOLAR_CLASS_LABEL: Record<MolarClass, string> = {
  I: "Kelas I",
  "II-half": "Kelas II, end-on (½ unit)",
  "II-full": "Kelas II, 1 unit penuh",
  "III-half": "Kelas III, ½ unit",
  "III-full": "Kelas III, 1 unit penuh",
};

/** Indonesian labels for the stored English values of the clinical exam selects. */
export const CLINICAL_VALUE_LABEL: Record<string, string> = {
  convex: "cembung",
  straight: "lurus",
  concave: "cekung",
  symmetric: "simetris",
  "mild asymmetry": "asimetri ringan",
  "marked asymmetry": "asimetri nyata",
  competent: "kompeten",
  "potentially competent": "potensial kompeten",
  incompetent: "tidak kompeten",
  low: "rendah",
  average: "sedang",
  high: "tinggi",
  good: "baik",
  fair: "cukup",
  poor: "buruk",
};

export interface Clinical {
  molarRight?: MolarClass;
  molarLeft?: MolarClass;
  canineRight?: MolarClass;
  canineLeft?: MolarClass;
  overjet?: number;
  overbite?: number;
  /** upper dental midline relative to facial midline, mm; positive = shifted to patient's right */
  upperMidline?: number;
  /** lower dental midline relative to upper, mm; positive = shifted to patient's right */
  lowerMidline?: number;
  anteriorCrossbite?: boolean;
  posteriorCrossbiteRight?: boolean;
  posteriorCrossbiteLeft?: boolean;
  scissorBite?: boolean;
  crossbiteTeeth?: string;
  profile?: "convex" | "straight" | "concave";
  facialSymmetry?: "symmetric" | "mild asymmetry" | "marked asymmetry";
  lipCompetence?: "competent" | "potentially competent" | "incompetent";
  smileLine?: "low" | "average" | "high";
  habits?: string;
  tmj?: string;
  oralHygiene?: "good" | "fair" | "poor";
  notes?: string;
}

export interface Pano {
  teeth: Record<number, ToothStatus>;
  findings: string;
  /** last AI reading, kept until the clinician clears it */
  ai?: PanoAiReading;
}

export interface TreatmentLog {
  appliance?: string;
  upperWire?: string;
  lowerWire?: string;
  elastics?: string;
  procedures?: string;
  nextVisit?: string;
  notes?: string;
}

export type VisitStage = "Initial records" | "Progress" | "Debond" | "Retention";

export const STAGE_LABEL: Record<VisitStage, string> = {
  "Initial records": "Data awal",
  Progress: "Kontrol",
  Debond: "Debonding",
  Retention: "Retensi",
};

export interface Visit {
  id: string;
  patientId: string;
  date: string;
  stage: VisitStage;
  label: string;
  images: ImageRef[];
  ceph: CephTracing;
  models: { upper: ArchModel; lower: ArchModel };
  clinical: Clinical;
  pano: Pano;
  log: TreatmentLog;
  /** basis: fingerprint of the case data sent, to tell when the tracing or exam changed after the review was written */
  aiReport?: { text: string; createdAt: string; model: string; basis?: string };
  /** mixed dentition: predict unerupted canines and premolars from the lower incisors */
  mixedDentition?: "moyers" | "tanaka";
  /** soft tissue tracing on the extraoral profile and frontal photos */
  face?: FaceTracing;
  /** treatment simulation settings for this visit */
  sim?: SimInput & { option?: string };
}

export interface Settings {
  model: string;
  normOverrides: Record<string, Norm>;
  /** id of a NORM_PRESETS entry; missing means the published defaults */
  normPreset?: string;
}

export interface AppData {
  version: 1;
  patients: Patient[];
  visits: Visit[];
  settings: Settings;
}

export function emptyArch(): ArchModel {
  return {
    calibration: {},
    points: {},
    manualWidths: {},
    perimeterPoints: [],
    widthPoints: {},
    manualArchWidths: {},
    aiUnreviewed: [],
  };
}

export function emptyVisit(id: string, patientId: string, stage: VisitStage, label: string): Visit {
  return {
    id,
    patientId,
    date: new Date().toISOString().slice(0, 10),
    stage,
    label,
    images: [],
    ceph: { landmarks: {}, aiUnreviewed: [], calibration: {} },
    models: { upper: emptyArch(), lower: emptyArch() },
    clinical: {},
    pano: { teeth: {}, findings: "" },
    log: {},
  };
}

const YEAR_MS = 365.25 * 24 * 3600 * 1000;

export function ageAt(patient: Pick<Patient, "dob" | "ageAtCreation" | "createdAt">, date: string): number | null {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return null;
  if (patient.dob) {
    const b = new Date(patient.dob);
    if (!Number.isNaN(b.getTime())) return (d.getTime() - b.getTime()) / YEAR_MS;
  }
  if (patient.ageAtCreation != null) {
    const c = new Date(patient.createdAt);
    return patient.ageAtCreation + Math.max(0, (d.getTime() - c.getTime()) / YEAR_MS);
  }
  return null;
}
