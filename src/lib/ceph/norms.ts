import type { Settings } from "../types";
import type { Norm } from "./analyses";

export interface PresetValue extends Norm {
  source: string;
}

export interface NormPreset {
  id: string;
  label: string;
  description: string;
  values: Record<string, PresetValue>;
  /** ANB limits of skeletal Class I; Class III below `low`, Class II above `high`. Default 0 to 4. */
  anbClassI?: { low: number; high: number; source: string };
  /** classify from the Eastman-corrected ANB when it can be computed */
  eastmanCorrection?: boolean;
}

export interface AnbRule {
  low: number;
  high: number;
  eastmanCorrection: boolean;
}

const UMEDS = "Eastman standard as taught in Indonesian dental schools (umeds.id, Analisa Sefalometri).";

const USU =
  "Deutero-Malay dental students, FKG Universitas Sumatera Utara (mean). SD 2.88 is the value that study cites from Munandar (1992), Deutero-Malay norms.";

export const NORM_PRESETS: NormPreset[] = [
  {
    id: "caucasian",
    label: "Published defaults (largely Caucasian)",
    description: "The original values of each analysis: Steiner, Downs, Tweed, McNamara, Jarabak, Ricketts E-line and others.",
    values: {},
  },
  {
    id: "deutero-malay",
    label: "Deutero-Malay (partial, verify)",
    description:
      "Only the values that could be traced to a Deutero-Malay or Malay sample are replaced; every other measure keeps the published default. " +
      "Check each value against the original paper, and enter your department's full Deutero-Malay table in the override columns.",
    values: {
      SNA: { mean: 83.2, sd: 2.9, source: USU },
      SNB: { mean: 80.1, sd: 2.9, source: USU },
      ANB: { mean: 3.2, sd: 2, source: "Difference of the SNA and SNB means above; SD kept from Steiner." },
      Interincisal: {
        mean: 121,
        sd: 6,
        source: "Malaysian Malay adults, Steiner analysis (Mohammad et al., Scientific Research and Essays 2011). SD not available; Steiner SD kept.",
      },
    },
  },
  {
    id: "eastman",
    label: "Eastman (Indonesian teaching, umeds)",
    description:
      "Eastman standard values (UK, Caucasian sample) as taught in Indonesian dental schools. " +
      "Skeletal class uses the Eastman-corrected ANB with Class I at 2–4°. Measures Eastman does not cover keep the published default.",
    anbClassI: { low: 2, high: 4, source: UMEDS },
    eastmanCorrection: true,
    values: {
      SNA: { mean: 81, sd: 3, source: UMEDS },
      SNB: { mean: 78, sd: 3, source: UMEDS },
      ANB: { mean: 3, sd: 2, source: UMEDS },
      "U1-PP": { mean: 109, sd: 6, source: `${UMEDS} Upper incisor to maxillary plane.` },
      IMPA: { mean: 93, sd: 6, source: `${UMEDS} Lower incisor to mandibular plane; alternative norm 120° minus MMPA.` },
      Interincisal: { mean: 135, sd: 10, source: UMEDS },
      FMA: { mean: 27, sd: 5, source: `${UMEDS} Frankfort to mandibular plane (FMPA).` },
      Nasolabial: { mean: 100, sd: 8, source: "Eastman simple cephalometric analysis (umeds.id)." },
    },
  },
];

export function presetOf(settings: Settings): NormPreset {
  return NORM_PRESETS.find((p) => p.id === settings.normPreset) ?? NORM_PRESETS[0];
}

/** Norms that replace the built-in defaults: the chosen preset, then the user's own overrides on top. */
export function effectiveNorms(settings: Settings): Record<string, Norm> {
  const out: Record<string, Norm> = {};
  for (const [id, v] of Object.entries(presetOf(settings).values)) out[id] = { mean: v.mean, sd: v.sd };
  return { ...out, ...settings.normOverrides };
}

export type NormOrigin = "override" | "preset" | "default";

export function normOrigin(id: string, settings: Settings): NormOrigin {
  if (settings.normOverrides[id]) return "override";
  if (presetOf(settings).values[id]) return "preset";
  return "default";
}

export function anbRule(settings: Settings): AnbRule {
  const p = presetOf(settings);
  return { low: p.anbClassI?.low ?? 0, high: p.anbClassI?.high ?? 4, eastmanCorrection: p.eastmanCorrection ?? false };
}
