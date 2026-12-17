import type { Pt } from "../geometry";
import type { MeasureResult } from "./analyses";

export interface SanityWarning {
  /** the landmarks to re-check, first one is selected when the warning is clicked */
  ids: string[];
  text: string;
}

type Lm = Record<string, Pt | undefined>;

/**
 * Anatomical order checks. Each says which point must lie above (smaller y) or in front of (toward the face) another.
 * They catch points dropped on the wrong structure or swapped, not small placement errors.
 */
const ABOVE: [string, string, string][] = [
  ["N", "Or", "Or harus di bawah N."],
  ["ANS", "A", "A harus di bawah ANS."],
  ["A", "UIT", "Ujung insisif atas harus di bawah titik A."],
  ["UIA", "UIT", "Apeks insisif atas harus di atas ujungnya: apeks dan ujung mungkin tertukar."],
  ["LIT", "LIA", "Apeks insisif bawah harus di bawah ujungnya: apeks dan ujung mungkin tertukar."],
  ["B", "Pog", "Pog harus di bawah B."],
  ["Pog", "Gn", "Gn harus di bawah Pog."],
  ["Gn", "Me", "Me harus titik terendah simfisis, di bawah Gn."],
  ["Ar", "Go", "Go harus di bawah Ar."],
  ["Co", "Ar", "Co (puncak kondilus) harus di atas Ar."],
  ["S", "Ba", "Ba harus di bawah S."],
  ["Sn", "Ls", "Ls harus di bawah Sn."],
  ["Ls", "Li", "Li harus di bawah Ls."],
  ["Li", "Pgs", "Pg' harus di bawah bibir bawah."],
];

const AHEAD: [string, string, string][] = [
  ["Or", "Po", "Or harus di depan Po."],
  ["ANS", "PNS", "ANS harus di depan PNS."],
  ["Me", "Go", "Me harus di depan Go."],
  ["UIT", "U6", "Insisif atas harus di depan molar atas."],
  ["LIT", "L6", "Insisif bawah harus di depan molar bawah."],
  ["OPp", "OPm", "OPp (premolar) harus di depan OPm (molar)."],
  ["Prn", "Sn", "Ujung hidung harus di depan Subnasale."],
  ["Pgs", "Pog", "Dagu jaringan lunak harus di depan Pog tulang."],
  ["Prn", "N", "Ujung hidung harus di depan N."],
];

/** Plausible ranges in mm for structures whose size varies little; a value outside points at a wrong point or scale. */
const LENGTH: [string, string, number, number, string][] = [
  ["UIA", "UIT", 18, 30, "Panjang insisif atas"],
  ["LIA", "LIT", 16, 27, "Panjang insisif bawah"],
  ["S", "N", 58, 85, "Panjang S–N"],
];

export function cephSanity(lm: Lm, mmPerPx: number | null, results: MeasureResult[] = []): SanityWarning[] {
  const out: SanityWarning[] = [];
  const f = lm.S && lm.N ? (lm.N.x >= lm.S.x ? 1 : -1) : 1;
  for (const [a, b, text] of ABOVE) {
    const pa = lm[a];
    const pb = lm[b];
    if (pa && pb && pa.y > pb.y) out.push({ ids: [b, a], text });
  }
  for (const [a, b, text] of AHEAD) {
    const pa = lm[a];
    const pb = lm[b];
    if (pa && pb && (pa.x - pb.x) * f < 0) out.push({ ids: [a, b], text });
  }
  if (lm.S && lm.N) {
    const tilt = (Math.atan2(Math.abs(lm.N.y - lm.S.y), Math.abs(lm.N.x - lm.S.x)) * 180) / Math.PI;
    if (tilt > 30) out.push({ ids: ["S", "N"], text: `Garis S–N miring ${tilt.toFixed(0)}° terhadap horizontal. Gambar mungkin terputar, atau S dan N salah tempat.` });
  }
  if (mmPerPx) {
    for (const [a, b, lo, hi, label] of LENGTH) {
      const pa = lm[a];
      const pb = lm[b];
      if (!pa || !pb) continue;
      const d = Math.hypot(pa.x - pb.x, pa.y - pb.y) * mmPerPx;
      if (d < lo || d > hi) out.push({ ids: [a, b], text: `${label} ${d.toFixed(1)} mm, di luar ${lo}–${hi} mm. Periksa titik ${a} dan ${b}, atau kalibrasinya.` });
    }
  }
  for (const r of results) {
    if (r.z == null || Math.abs(r.z) <= 4 || r.value == null) continue;
    out.push({
      ids: r.def.requires,
      text: `${r.def.label} ${r.value.toFixed(1)}${r.def.unit} lebih dari 4 SD dari norma. Mungkin benar, tetapi periksa titik ${r.def.requires.join(", ")}.`,
    });
  }
  return out;
}
