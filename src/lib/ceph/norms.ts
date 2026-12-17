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
}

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
