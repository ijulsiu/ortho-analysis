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

const UMEDS = "Standar Eastman yang diajarkan di FKG Indonesia (umeds.id, Analisa Sefalometri).";

const USU =
  "Mahasiswa FKG Universitas Sumatera Utara ras Deutero-Melayu (rerata). SD 2,88 adalah nilai yang dikutip studi tersebut dari Munandar (1992), norma Deutero-Melayu.";

export const NORM_PRESETS: NormPreset[] = [
  {
    id: "caucasian",
    label: "Standar publikasi (umumnya Kaukasoid)",
    description: "Nilai asli tiap analisis: Steiner, Downs, Tweed, McNamara, Jarabak, E-line Ricketts dan lainnya.",
    values: {},
  },
  {
    id: "deutero-malay",
    label: "Deutero-Melayu (sebagian, perlu verifikasi)",
    description:
      "Hanya nilai yang dapat ditelusuri ke sampel Deutero-Melayu atau Melayu yang diganti; ukuran lain tetap memakai standar publikasi. " +
      "Periksa tiap nilai dengan makalah aslinya, dan isi tabel Deutero-Melayu lengkap dari departemen Anda di kolom penimpaan.",
    values: {
      SNA: { mean: 83.2, sd: 2.9, source: USU },
      SNB: { mean: 80.1, sd: 2.9, source: USU },
      ANB: { mean: 3.2, sd: 2, source: "Selisih rerata SNA dan SNB di atas; SD tetap dari Steiner." },
      Interincisal: {
        mean: 121,
        sd: 6,
        source: "Orang dewasa Melayu Malaysia, analisis Steiner (Mohammad dkk., Scientific Research and Essays 2011). SD tidak tersedia; SD Steiner dipakai.",
      },
    },
  },
  {
    id: "eastman",
    label: "Eastman (materi kuliah Indonesia, umeds)",
    description:
      "Nilai standar Eastman (sampel Kaukasoid Inggris) seperti yang diajarkan di FKG Indonesia. " +
      "Kelas skeletal memakai ANB koreksi Eastman dengan Kelas I pada 2–4°. Ukuran yang tidak dicakup Eastman tetap memakai standar publikasi.",
    anbClassI: { low: 2, high: 4, source: UMEDS },
    eastmanCorrection: true,
    values: {
      SNA: { mean: 81, sd: 3, source: UMEDS },
      SNB: { mean: 78, sd: 3, source: UMEDS },
      ANB: { mean: 3, sd: 2, source: UMEDS },
      "U1-PP": { mean: 109, sd: 6, source: `${UMEDS} Insisif atas terhadap bidang maksila.` },
      IMPA: { mean: 93, sd: 6, source: `${UMEDS} Insisif bawah terhadap bidang mandibula; norma alternatif 120° dikurangi MMPA.` },
      Interincisal: { mean: 135, sd: 10, source: UMEDS },
      FMA: { mean: 27, sd: 5, source: `${UMEDS} Bidang Frankfort terhadap bidang mandibula (FMPA).` },
      Nasolabial: { mean: 100, sd: 8, source: "Analisis sefalometri sederhana Eastman (umeds.id)." },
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
