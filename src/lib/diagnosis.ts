import type { Analysis } from "./derive";
import { archScale } from "./derive";
import { ARCH_FORM_LABEL, archFormsCached } from "./archForm";
import type { ArchSpace } from "./space";
import type { MeasureResult } from "./ceph/analyses";
import { type Arch, type ToothStatus, toothName } from "./teeth";
import { COMPROMISING, PANO_CONDITION_LABEL, type PanoCondition } from "./pano";
import { CLINICAL_VALUE_LABEL, MOLAR_CLASS_LABEL, type CVMStage, type Clinical, type MolarClass, type Pano, type Patient, type Visit } from "./types";

export type Level = "info" | "minor" | "major";

export interface Finding {
  domain: "Skeletal" | "Vertical" | "Dental" | "Soft tissue" | "Space" | "Transverse" | "Growth" | "Radiographic";
  text: string;
  level: Level;
}

export interface ExtractionOption {
  label: string;
  teeth: number[];
  rationale: string;
  /** space gained in each arch from the extracted teeth, mm (null when widths are unknown) */
  gained: Partial<Record<Arch, number | null>>;
  anchorage: Partial<Record<Arch, string>>;
}

export type Decision = "insufficient data" | "non-extraction" | "borderline" | "extraction" | "surgical opinion";

export interface Diagnosis {
  headline: string;
  skeletalClass: "I" | "II" | "III" | null;
  skeletalText: string;
  verticalPattern: "normodivergent" | "hyperdivergent" | "hypodivergent" | null;
  angle: string | null;
  growth: string;
  /** true while meaningful growth remains, null when unknown */
  growing: boolean | null;
  findings: Finding[];
  decision: Decision;
  decisionReasons: string[];
  options: ExtractionOption[];
  alternatives: string[];
  cautions: string[];
  dataGaps: DataGap[];
  archScores: Record<Arch, { score: number; reasons: string[] } | null>;
}

/** A missing or doubtful record, with where to fix it. */
export interface DataGap {
  text: string;
  tab: "ceph" | "models" | "clinical" | "face" | "records";
  focus?: { landmark?: string; arch?: Arch; field?: string; calibrate?: boolean };
}

export type Focus = NonNullable<DataGap["focus"]>;

const fmt = (n: number, d = 1) => (n > 0 ? "+" : "") + n.toFixed(d);

export const VERTICAL_LABEL: Record<NonNullable<Diagnosis["verticalPattern"]>, string> = {
  normodivergent: "normodivergen",
  hyperdivergent: "hiperdivergen",
  hypodivergent: "hipodivergen",
};

const SIDE = (r: boolean) => (r ? "kanan" : "kiri");
const CROWD: Record<string, string> = { mild: "berjejal ringan", moderate: "berjejal sedang", severe: "berjejal berat" };
const TOOTH_STATUS_ID: Record<string, string> = {
  missing: "Hilang",
  unerupted: "Belum erupsi",
  impacted: "Impaksi",
  extracted: "Sudah dicabut",
  "retained deciduous": "Persistensi gigi susu",
  carious: "Karies",
  restored: "Tumpatan",
  "root-treated": "Perawatan saluran akar",
  crowned: "Mahkota",
};

function val(a: Analysis, id: string): number | null {
  return a.cephValues[id] ?? null;
}

function sev(a: Analysis, id: string) {
  return a.ceph.find((r) => r.def.id === id);
}

function faceSev(a: Analysis, id: string) {
  return [...a.face.profile, ...a.face.frontal].find((r) => r.def.id === id);
}

/** the first result that has a value */
function pick(...rs: (MeasureResult | undefined)[]) {
  return rs.find((r) => r?.value != null) ?? rs[0];
}

function molarFamily(m?: MolarClass): "I" | "II" | "III" | null {
  if (!m) return null;
  if (m === "I") return "I";
  return m.startsWith("II-") ? "II" : "III";
}

export const ANGLE_I = "Maloklusi Angle Kelas I";

export function angleClassification(c: Clinical, a: Analysis): string | null {
  const r = molarFamily(c.molarRight);
  const l = molarFamily(c.molarLeft);
  if (!r || !l) return null;
  const u1sn = val(a, "U1-SN");
  const div = (): string => {
    const retro = (u1sn != null && u1sn < 95) || (c.overjet != null && c.overjet < 3 && (c.overbite ?? 0) > 4);
    return retro ? "divisi 2" : "divisi 1";
  };
  if (r === l) {
    if (r === "I") return ANGLE_I;
    if (r === "II") return `Maloklusi Angle Kelas II ${div()}`;
    return "Maloklusi Angle Kelas III";
  }
  const abnormal = r !== "I" ? r : l;
  const side = SIDE(r !== "I");
  if (r !== "I" && l !== "I") return `Maloklusi Angle Kelas II/III campuran (kanan ${r}, kiri ${l})`;
  return abnormal === "II" ? `Maloklusi Angle Kelas II ${div()}, subdivisi ${side}` : `Maloklusi Angle Kelas III, subdivisi ${side}`;
}

function growthStatus(cvm: CVMStage | undefined, age: number | null, sex: Patient["sex"]): { text: string; growing: boolean | null } {
  if (cvm) {
    if (cvm === "CS1" || cvm === "CS2") return { text: `${cvm}: puncak pubertas masih akan datang (sekitar 1–2 tahun).`, growing: true };
    if (cvm === "CS3" || cvm === "CS4") return { text: `${cvm}: pada atau baru melewati puncak pertumbuhan pubertas.`, growing: true };
    return { text: `${cvm}: percepatan pertumbuhan pubertas sudah selesai; sisa pertumbuhan mandibula sedikit.`, growing: false };
  }
  if (age == null) return { text: "Status pertumbuhan belum diketahui: isi usia atau tahap CVM.", growing: null };
  const done = sex === "female" ? age >= 15 : age >= 17;
  const peak = sex === "female" ? age >= 10 && age < 13 : age >= 12 && age < 15;
  if (done) return { text: `Usia ${age.toFixed(1)} tahun: pertumbuhan hampir selesai untuk ${sex === "female" ? "perempuan" : "laki-laki"}. Konfirmasi dengan tahap CVM.`, growing: false };
  if (peak) return { text: `Usia ${age.toFixed(1)} tahun: kemungkinan dekat puncak pertumbuhan pubertas. Konfirmasi dengan tahap CVM.`, growing: true };
  return { text: `Usia ${age.toFixed(1)} tahun: masih ada sisa pertumbuhan. Konfirmasi dengan tahap CVM.`, growing: true };
}

function skeletalSagittal(a: Analysis, sex: Patient["sex"]): { cls: "I" | "II" | "III" | null; text: string; severe: boolean; findings: Finding[] } {
  const rule = a.anbRule ?? { low: 0, high: 4, eastmanCorrection: false };
  const corrected = rule.eastmanCorrection ? val(a, "ANB-corr") : null;
  const anb = corrected ?? val(a, "ANB");
  const wits = val(a, "Wits");
  const snfh = val(a, "SN-FH");
  const findings: Finding[] = [];
  const fromAnb = anb == null ? null : anb > rule.high ? "II" : anb < rule.low ? "III" : "I";
  const witsHigh = sex === "male" ? 1 : 2;
  const witsLow = sex === "male" ? -3 : -2;
  const fromWits = wits == null ? null : wits > witsHigh ? "II" : wits < witsLow ? "III" : "I";
  let cls: "I" | "II" | "III" | null = fromAnb ?? fromWits;
  const parts: string[] = [];
  if (anb != null) parts.push(`${corrected != null ? "ANB koreksi Eastman" : "ANB"} ${anb.toFixed(1)}°`);
  if (wits != null) parts.push(`Wits ${fmt(wits)} mm`);
  const snOff = snfh != null && (snfh < 4 || snfh > 10);
  if (fromAnb && fromWits && fromAnb !== fromWits) {
    cls = snOff ? fromWits : fromAnb;
    findings.push({
      domain: "Skeletal",
      level: "minor",
      text: `${corrected != null ? "ANB koreksi Eastman" : "ANB"} menunjukkan Kelas ${fromAnb} tetapi Wits menunjukkan Kelas ${fromWits}.${snOff ? ` SN–FH ${snfh!.toFixed(1)}°, sehingga ANB yang berbasis SN kurang dapat diandalkan; Wits dipakai.` : " Periksa bidang oklusal dan posisi N; ANB dipakai."}`,
    });
  }
  const severe = (anb != null && (anb > rule.high + 3 || anb < rule.low - 2)) || (wits != null && (wits > 6 || wits < -6));
  let origin = "";
  if (cls === "II" || cls === "III") {
    const sna = sev(a, "SNA");
    const snb = sev(a, "SNB");
    const bits: string[] = [];
    if (sna?.direction) bits.push(sna.direction === "high" ? "protrusi maksila" : "retrusi maksila");
    if (snb?.direction) bits.push(snb.direction === "high" ? "protrusi mandibula" : "retrusi mandibula");
    const aN = sev(a, "A-Nperp");
    const pN = sev(a, "Pog-Nperp");
    if (!bits.length && aN?.direction) bits.push(aN.direction === "high" ? "protrusi maksila (N-perp)" : "retrusi maksila (N-perp)");
    if (!bits.length && pN?.direction) bits.push(pN.direction === "high" ? "protrusi mandibula (N-perp)" : "retrusi mandibula (N-perp)");
    origin = bits.length ? `, karena ${bits.join(" dan ")}` : ", karena kombinasi kedua rahang yang masing-masing dalam batas normal";
  }
  const text = cls ? `Kelas ${cls} skeletal${severe ? " (berat)" : ""}${origin}${parts.length ? ` (${parts.join(", ")})` : ""}.` : "Relasi skeletal sagital belum dinilai: trace A, B, N, S dan bidang oklusal.";
  if (cls) findings.unshift({ domain: "Skeletal", level: cls === "I" ? "info" : severe ? "major" : "minor", text });
  return { cls, text, severe, findings };
}

function verticalPattern(a: Analysis): { pattern: Diagnosis["verticalPattern"]; finding: Finding | null } {
  let hyper = 0;
  let hypo = 0;
  const used: string[] = [];
  const fma = val(a, "FMA");
  const sngogn = val(a, "SN-GoGn");
  const jar = val(a, "Jarabak");
  if (fma != null) {
    const mean = sev(a, "FMA")?.norm?.mean ?? 25;
    used.push(`FMA ${fma.toFixed(1)}°`);
    if (fma > mean + 5) hyper++;
    else if (fma < mean - 5) hypo++;
  }
  const mmpa = a.anbRule?.eastmanCorrection ? val(a, "MMPA") : null;
  if (mmpa != null) {
    used.push(`MMPA ${mmpa.toFixed(1)}°`);
    if (mmpa > 32) hyper++;
    else if (mmpa < 22) hypo++;
  }
  if (sngogn != null) {
    used.push(`SN–GoGn ${sngogn.toFixed(1)}°`);
    if (sngogn > 37) hyper++;
    else if (sngogn < 27) hypo++;
  }
  if (jar != null) {
    used.push(`S-Go/N-Me ${jar.toFixed(1)}%`);
    if (jar < 59) hyper++;
    else if (jar > 65) hypo++;
  }
  if (!used.length) return { pattern: null, finding: null };
  const pattern = hyper > hypo && hyper >= Math.ceil(used.length / 2) ? "hyperdivergent" : hypo > hyper && hypo >= Math.ceil(used.length / 2) ? "hypodivergent" : "normodivergent";
  return {
    pattern,
    finding: {
      domain: "Vertical",
      level: pattern === "normodivergent" ? "info" : "minor",
      text: `Pola pertumbuhan ${VERTICAL_LABEL[pattern]} (${used.join(", ")}).`,
    },
  };
}

function dentalFindings(a: Analysis, c: Clinical): Finding[] {
  const out: Finding[] = [];
  const push = (id: string, label: string) => {
    const r = sev(a, id);
    if (r?.direction && r.value != null) {
      out.push({
        domain: "Dental",
        level: r.severity === "marked" ? "major" : "minor",
        text: `${label}: ${r.direction === "high" ? r.def.high : r.def.low} (${r.def.label} ${r.value.toFixed(1)}${r.def.unit}, norma ${r.norm!.mean}±${r.norm!.sd}).`,
      });
    }
  };
  if (sev(a, "U1-SN")?.value != null) push("U1-SN", "Insisif atas");
  else push("U1-NA-deg", "Insisif atas");
  if (sev(a, "IMPA")?.value != null) push("IMPA", "Insisif bawah");
  else push("L1-NB-deg", "Insisif bawah");
  push("Interincisal", "Sudut interinsisal");
  const u1na = val(a, "U1-NA-mm");
  const l1nb = val(a, "L1-NB-mm");
  const ii = val(a, "Interincisal");
  if (u1na != null && l1nb != null && u1na > 6 && l1nb > 6 && (ii == null || ii < 125)) {
    out.push({ domain: "Dental", level: "major", text: "Protrusi dentoalveolar bimaksiler: kedua insisif lebih ke depan dari basisnya." });
  }
  if (c.overjet != null) {
    if (c.overjet > 4) out.push({ domain: "Dental", level: c.overjet > 7 ? "major" : "minor", text: `Overjet bertambah ${c.overjet} mm (normal 2–3 mm).` });
    else if (c.overjet < 0) out.push({ domain: "Dental", level: "major", text: `Overjet terbalik ${c.overjet} mm (gigitan silang anterior).` });
    else if (c.overjet < 1) out.push({ domain: "Dental", level: "minor", text: `Insisif edge-to-edge (overjet ${c.overjet} mm).` });
  }
  if (c.overbite != null) {
    if (c.overbite > 4) out.push({ domain: "Dental", level: c.overbite > 6 ? "major" : "minor", text: `Gigitan dalam ${c.overbite} mm (normal 2–3 mm).` });
    else if (c.overbite < 0) out.push({ domain: "Dental", level: "major", text: `Gigitan terbuka anterior ${Math.abs(c.overbite)} mm.` });
  }
  const canine = [c.canineRight, c.canineLeft];
  if (canine.every(Boolean)) {
    out.push({ domain: "Dental", level: "info", text: `Relasi kaninus: kanan ${MOLAR_CLASS_LABEL[c.canineRight!]}, kiri ${MOLAR_CLASS_LABEL[c.canineLeft!]}.` });
  }
  if (c.upperMidline) out.push({ domain: "Dental", level: Math.abs(c.upperMidline) > 2 ? "minor" : "info", text: `Garis tengah atas bergeser ${Math.abs(c.upperMidline)} mm ke ${SIDE(c.upperMidline > 0)} dari garis tengah wajah.` });
  if (c.lowerMidline) out.push({ domain: "Dental", level: Math.abs(c.lowerMidline) > 2 ? "minor" : "info", text: `Garis tengah bawah bergeser ${Math.abs(c.lowerMidline)} mm ke ${SIDE(c.lowerMidline > 0)} dari garis tengah atas.` });
  return out;
}

function transverseFindings(a: Analysis, c: Clinical): Finding[] {
  const out: Finding[] = [];
  if (c.posteriorCrossbiteRight || c.posteriorCrossbiteLeft) {
    const side = c.posteriorCrossbiteRight && c.posteriorCrossbiteLeft ? "bilateral" : SIDE(!!c.posteriorCrossbiteRight);
    out.push({ domain: "Transverse", level: "major", text: `Gigitan silang posterior, ${side}${c.crossbiteTeeth ? ` (${c.crossbiteTeeth})` : ""}.` });
  }
  if (c.scissorBite) out.push({ domain: "Transverse", level: "major", text: "Terdapat scissor bite." });
  if (a.pont?.premolarDiff != null && a.pont.molarDiff != null) {
    const narrow = a.pont.premolarDiff < -3 && a.pont.molarDiff < -3;
    out.push({
      domain: "Transverse",
      level: narrow ? "minor" : "info",
      text: `Indeks Pont: lebar premolar ${fmt(a.pont.premolarDiff)} mm, lebar molar ${fmt(a.pont.molarDiff)} mm dari ideal${narrow ? " (lengkung sempit; ekspansi dapat menambah ruang)" : ""}. Indeks Pont bergantung pada populasi; pakai hanya sebagai panduan.`,
    });
  }
  for (const h of [a.howes.upper, a.howes.lower]) {
    if (!h?.verdict || h.basalIndex == null) continue;
    const label = h.arch === "upper" ? "rahang atas" : "rahang bawah";
    out.push({
      domain: "Transverse",
      level: h.verdict === "extraction" ? "major" : h.verdict === "borderline" ? "minor" : "info",
      text: `Analisis Howes ${label}: lebar basal ${h.basalIndex.toFixed(1)}% dari material gigi 6–6 (${fmt(h.toothMaterial)} mm)${
        h.verdict === "extraction" ? ", di bawah 37%: tulang basal tidak cukup untuk menampung gigi, cenderung ekstraksi" : h.verdict === "borderline" ? ", 37–44%: borderline" : ", 44% atau lebih: basal cukup, ekspansi premolar masih mungkin"
      }.`,
    });
  }
  return out;
}

function softTissueFindings(a: Analysis, c: Clinical): { findings: Finding[]; protrusive: boolean; retrusive: boolean } {
  const out: Finding[] = [];
  // the cephalogram decides when it has the value; the profile photo fills the gap when it does not
  const ul = pick(sev(a, "UL-E"), faceSev(a, "F-UL-E"));
  const ll = pick(sev(a, "LL-E"), faceSev(a, "F-LL-E"));
  const nl = pick(sev(a, "Nasolabial"), faceSev(a, "F-NLA"));
  const cv = pick(sev(a, "SoftConvexity"), faceSev(a, "F-Convexity"));
  const protrusive = (ul?.direction === "high" || ll?.direction === "high") && nl?.direction !== "high";
  const retrusive = (ul?.direction === "low" && ll?.direction === "low") || nl?.direction === "high" || cv?.direction === "low";
  for (const r of [ul, ll, nl, cv]) {
    if (r?.direction && r.value != null) {
      out.push({
        domain: "Soft tissue",
        level: r.severity === "marked" ? "major" : "minor",
        text: `${r.direction === "high" ? r.def.high : r.def.low} (${r.def.label} ${r.value.toFixed(1)}${r.def.unit}).`,
      });
    }
  }
  const used = new Set([ul, ll, nl, cv]);
  for (const [view, list] of [["Foto profil", a.face.profile], ["Foto frontal", a.face.frontal]] as const) {
    for (const r of list) {
      // hairline height is not an orthodontic finding
      if (used.has(r) || r.def.id === "F-Upper3" || !r.direction || r.value == null) continue;
      out.push({
        domain: "Soft tissue",
        level: r.severity === "marked" ? "major" : "minor",
        text: `${view}: ${r.direction === "high" ? r.def.high : r.def.low} (${r.def.label} ${r.value.toFixed(1)}${r.def.unit}).`,
      });
    }
  }
  if (c.lipCompetence === "incompetent") out.push({ domain: "Soft tissue", level: "minor", text: "Bibir tidak kompeten saat istirahat." });
  if (c.smileLine === "high") out.push({ domain: "Soft tissue", level: "minor", text: "Garis senyum tinggi (gingiva terlihat)." });
  if (c.profile) out.push({ domain: "Soft tissue", level: c.profile === "straight" ? "info" : "minor", text: `Profil klinis: ${CLINICAL_VALUE_LABEL[c.profile] ?? c.profile}.` });
  return { findings: out, protrusive, retrusive };
}

/** How each AI panoramic condition enters the problem list: level and advice. Order is the display order. */
const PANO_ADVICE: [PanoCondition, Level, string][] = [
  ["periapical lesion", "major", "konfirmasi dengan radiograf periapikal dan tes vitalitas; rawat (endodontik/bedah) sebelum gigi digerakkan."],
  ["fracture", "major", "konfirmasi klinis dan radiografis sebelum perawatan."],
  ["deep caries", "major", "rawat dan evaluasi vitalitas pulpa sebelum pemasangan alat."],
  ["caries", "minor", "rawat sebelum pemasangan alat."],
  ["root resorption", "minor", "risiko resorpsi bertambah; gaya ringan dan foto kontrol setelah 6–9 bulan."],
  ["short root", "minor", "gaya ringan; hindari pergerakan besar pada gigi ini."],
  ["dilacerated root", "minor", "pergerakan akar terbatas; pertimbangkan dalam rencana ekstraksi."],
  ["open apex", "info", "akar masih berkembang; gunakan gaya ringan."],
  ["periodontal bone loss", "minor", "evaluasi periodontal sebelum perawatan."],
  ["supernumerary", "minor", "rencanakan evaluasi atau pencabutan."],
  ["root canal treatment", "info", ""],
  ["crown", "info", ""],
  ["filling", "info", ""],
  ["implant", "info", "implan tidak dapat digerakkan; bisa dipakai sebagai penjangkaran."],
  ["retained deciduous", "minor", "evaluasi gigi pengganti dan rencanakan pencabutan."],
];

function radiographicFindings(p: Pano): { findings: Finding[]; compromised: number[]; missing: number[]; thirds: number[] } {
  const out: Finding[] = [];
  const compromised: number[] = [];
  const missing: number[] = [];
  const thirds: number[] = [];
  const by: Record<string, number[]> = {};
  for (const [k, s] of Object.entries(p.teeth)) {
    const t = Number(k);
    if (s === "present") continue;
    (by[s] ??= []).push(t);
    if (s === "root-treated" || s === "crowned" || s === "carious" || s === "restored") compromised.push(t);
    if (s === "missing" || s === "extracted") missing.push(t);
    if (t % 10 === 8 && (s === "impacted" || s === "unerupted")) thirds.push(t);
  }
  for (const [s, ts] of Object.entries(by)) {
    out.push({ domain: "Radiographic", level: s === "impacted" || s === "missing" ? "minor" : "info", text: `${TOOTH_STATUS_ID[s] ?? s}: ${ts.sort((x, y) => x - y).join(", ")}.` });
  }
  if (p.findings.trim()) out.push({ domain: "Radiographic", level: "info", text: p.findings.trim() });
  if (p.ai) {
    // skip what the chart already lists, and open apices of third molars, which are normal development
    const charted: Partial<Record<PanoCondition, ToothStatus>> = {
      "root canal treatment": "root-treated",
      crown: "crowned",
      filling: "restored",
      caries: "carious",
      "retained deciduous": "retained deciduous",
    };
    const teethWith = (c: PanoCondition) =>
      p.ai!.teeth
        .filter((f) => f.conditions.includes(c) && !(charted[c] && p.teeth[f.tooth] === charted[c]) && !(c === "open apex" && f.tooth % 10 === 8))
        .map((f) => `${f.tooth}${f.confidence === "low" ? "?" : ""}`);
    for (const [c, level, advice] of PANO_ADVICE) {
      const ts = teethWith(c);
      if (ts.length) out.push({ domain: "Radiographic", level, text: `${PANO_CONDITION_LABEL[c]} pada ${ts.join(", ")} (AI)${advice ? `: ${advice}` : "."}` });
    }
    for (const f of p.ai.teeth) {
      if (f.tooth < 50 && f.conditions.some((c) => COMPROMISING.includes(c)) && !compromised.includes(f.tooth)) compromised.push(f.tooth);
      if (f.tooth < 50 && f.conditions.includes("missing") && !missing.includes(f.tooth)) missing.push(f.tooth);
    }
    if (p.ai.general.trim()) out.push({ domain: "Radiographic", level: "info", text: `Temuan umum AI: ${p.ai.general.trim()}` });
  }
  return { findings: out, compromised, missing, thirds };
}

function archScore(
  s: ArchSpace,
  a: Analysis,
  arch: Arch,
  vertical: Diagnosis["verticalPattern"],
  soft: { protrusive: boolean; retrusive: boolean },
  c: Clinical,
): { score: number; reasons: string[] } | null {
  if (s.total == null) return null;
  const reasons: string[] = [];
  let score = 0;
  const need = -s.total;
  if (need >= 10) {
    score += 3;
    reasons.push(`kekurangan ruang berat (${need.toFixed(1)} mm)`);
  } else if (need >= 7) {
    score += 2;
    reasons.push(`kekurangan ruang sedang sampai berat (${need.toFixed(1)} mm)`);
  } else if (need >= 4) {
    score += 1;
    reasons.push(`kekurangan ruang sedang (${need.toFixed(1)} mm)`);
  } else if (need > 0) {
    reasons.push(`kekurangan ruang ringan (${need.toFixed(1)} mm), biasanya teratasi tanpa ekstraksi`);
  } else {
    score -= 1;
    reasons.push(`tidak ada kekurangan ruang (${fmt(s.total)} mm)`);
  }
  const incisor = arch === "upper" ? sev(a, "U1-NA-mm") ?? sev(a, "U1-SN") : sev(a, "IMPA") ?? sev(a, "L1-NB-mm");
  if (incisor?.direction === "high") {
    score += 1;
    reasons.push(`insisif ${arch === "upper" ? "atas" : "bawah"} proklinasi/protrusif`);
  } else if (incisor?.direction === "low") {
    score -= 1;
    reasons.push(`insisif ${arch === "upper" ? "atas" : "bawah"} retroklinasi: masih bisa diproklinasikan`);
  }
  if (soft.protrusive) {
    score += 1;
    reasons.push("bibir protrusif terhadap E-line");
  }
  if (soft.retrusive) {
    score -= 1;
    reasons.push("bibir retrusif atau sudut nasolabial tumpul: hindari profil menjadi datar");
  }
  if (vertical === "hyperdivergent") {
    score += 1;
    reasons.push("pola hiperdivergen menoleransi mekanika ekstraksi");
  } else if (vertical === "hypodivergent") {
    score -= 1;
    reasons.push("pola hipodivergen, ekstraksi dapat memperdalam gigitan");
  }
  if (c.overbite != null && c.overbite > 5) {
    score -= 1;
    reasons.push("gigitan dalam");
  }
  if (c.overbite != null && c.overbite < 0) {
    score += 1;
    reasons.push("kecenderungan gigitan terbuka menguntungkan retraksi insisif");
  }
  return { score, reasons };
}

function gained(a: Analysis, teeth: number[], arch: Arch): number | null {
  const ts = teeth.filter((t) => (arch === "upper" ? t < 30 : t > 30));
  if (!ts.length) return 0;
  let sum = 0;
  for (const t of ts) {
    const w = a.widths[t];
    if (w == null) return null;
    sum += w;
  }
  return sum;
}

function anchorage(need: number | null, gain: number | null): string {
  if (need == null || gain == null || gain <= 0) return "";
  const leftover = gain - Math.max(0, need);
  const frac = leftover / gain;
  if (leftover < -0.5) return `Ruang ekstraksi (${gain.toFixed(1)} mm) tidak menutup kekurangan ruang (${need.toFixed(1)} mm). Tambahkan IPR atau ekspansi.`;
  if (frac > 0.66) return `Penjangkaran maksimal: sisa ${leftover.toFixed(1)} mm setelah alignment harus ditutup dengan retraksi insisif (pertimbangkan TAD).`;
  if (frac > 0.33) return `Penjangkaran sedang: sisa ${leftover.toFixed(1)} mm setelah alignment.`;
  return `Penjangkaran minimal: sebagian besar ruang terpakai untuk alignment; sisa ${leftover.toFixed(1)} mm ditutup dengan protraksi gigi posterior.`;
}

/** Prefer a compromised tooth in the same region over a healthy premolar. */
function substitute(teeth: number[], compromised: number[], missing: number[]): { teeth: number[]; notes: string[] } {
  const notes: string[] = [];
  const out = teeth.map((t) => {
    const q = Math.floor(t / 10);
    if (missing.some((m) => Math.floor(m / 10) === q && [4, 5].includes(m % 10))) {
      notes.push(`Kuadran ${q} sudah kehilangan premolar (${missing.filter((m) => Math.floor(m / 10) === q).join(", ")}): tidak perlu ekstraksi lagi di kuadran itu.`);
      return null;
    }
    const alt = compromised.find((c) => Math.floor(c / 10) === q && [4, 5, 6].includes(c % 10) && c !== t);
    if (alt) notes.push(`${toothName(alt)} (${alt}) bermasalah; pertimbangkan mencabut gigi ini sebagai ganti ${t}.`);
    return t;
  });
  return { teeth: out.filter((t): t is number => t != null), notes };
}

export function diagnose(patient: Patient, visit: Visit, a: Analysis): Diagnosis {
  const c = visit.clinical;
  const dataGaps: DataGap[] = [];
  const gap = (text: string, tab: DataGap["tab"], focus?: DataGap["focus"]) => dataGaps.push({ text, tab, focus });
  const cephCount = Object.keys(visit.ceph.landmarks).length;
  if (cephCount < 10) gap("Tracing sefalometri belum lengkap.", "ceph");
  const hidden = visit.ceph.notVisible ?? [];
  if (hidden.length) {
    const skipped = a.ceph.filter((r) => r.hidden.length).map((r) => r.def.label);
    gap(`Titik tidak terlihat pada sefalogram: ${hidden.join(", ")}.${skipped.length ? ` Pengukuran yang dilewati: ${skipped.join(", ")}.` : ""}`, "ceph", { landmark: hidden[0] });
  }
  for (const w of a.cephWarnings) gap(`Periksa titik: ${w.text}`, "ceph", { landmark: w.ids[0] });
  if (!a.cephCalibrated && cephCount > 0) gap("Sefalogram belum dikalibrasi: ukuran milimeter (Wits, U1–NA mm, E-line, McNamara) belum ada.", "ceph", { calibrate: true });
  if (visit.ceph.aiUnreviewed.length) gap(`${visit.ceph.aiUnreviewed.length} titik hasil AI belum diperiksa.`, "ceph", { landmark: visit.ceph.aiUnreviewed[0] });
  if (a.upper.required == null) gap(`Lebar gigi rahang atas belum ada: ${a.upper.missingTeeth.join(", ")}.`, "models", { arch: "upper" });
  if (a.lower.required == null) gap(`Lebar gigi rahang bawah belum ada: ${a.lower.missingTeeth.join(", ")}.`, "models", { arch: "lower" });
  if (a.upper.available == null) gap("Perimeter lengkung rahang atas belum diukur.", "models", { arch: "upper" });
  if (a.lower.available == null) gap("Perimeter lengkung rahang bawah belum diukur.", "models", { arch: "lower" });
  if (!c.molarRight || !c.molarLeft) gap("Relasi molar belum dicatat.", "clinical", { field: c.molarRight ? "molarLeft" : "molarRight" });
  if (c.overjet == null || c.overbite == null) gap("Overjet atau overbite belum dicatat.", "clinical", { field: c.overjet == null ? "overjet" : "overbite" });

  const growth = growthStatus(visit.ceph.cvm, a.age, patient.sex);
  const sag = skeletalSagittal(a, patient.sex);
  const vert = verticalPattern(a);
  const soft = softTissueFindings(a, c);
  const rad = radiographicFindings(visit.pano);
  const angle = angleClassification(c, a);

  const findings: Finding[] = [...sag.findings];
  if (vert.finding) findings.push(vert.finding);
  if (angle) findings.push({ domain: "Dental", level: angle === ANGLE_I ? "info" : "major", text: `${angle}.` });
  findings.push(...dentalFindings(a, c), ...transverseFindings(a, c), ...soft.findings);

  for (const s of [a.upper, a.lower]) {
    if (s.total == null) continue;
    const label = s.arch === "upper" ? "Rahang atas" : "Rahang bawah";
    const detail = s.items.map((i) => `${i.label} ${fmt(i.mm)}`).join("; ");
    findings.push({
      domain: "Space",
      level: s.severity === "severe" || s.severity === "moderate" ? "major" : s.severity === "mild" ? "minor" : "info",
      text: `${label}: total ${fmt(s.total)} mm (${s.severity === "spacing" ? "kelebihan ruang" : s.severity === "none" ? "tidak ada diskrepansi" : CROWD[s.severity ?? ""] ?? s.severity}). ${detail}.`,
    });
  }
  if (a.mixed) {
    for (const m of [a.mixed.upper, a.mixed.lower]) {
      if (m?.discrepancy == null) continue;
      findings.push({
        domain: "Space",
        level: m.discrepancy < -4 ? "major" : m.discrepancy < 0 ? "minor" : "info",
        text: `Gigi bercampur (${a.mixed.method === "moyers" ? "Moyers 75%" : "Tanaka–Johnston"}), ${m.arch === "upper" ? "rahang atas" : "rahang bawah"}: prediksi 3+4+5 ${m.predictedQuadrant.toFixed(1)} mm per sisi, diskrepansi ${fmt(m.discrepancy)} mm.`,
      });
    }
  }
  for (const arch of ["upper", "lower"] as const) {
    const m = visit.models[arch];
    const forms = archFormsCached(arch, m.points, archScale(m)?.k ?? null);
    if (!forms) continue;
    const ranked = [...forms.fits].sort((x, y) => x.meanPx - y.meanPx);
    const dev = (f: (typeof ranked)[number]) => (f.meanMm != null ? `${f.meanMm.toFixed(1)} mm` : `${f.meanPx.toFixed(0)} px`);
    const [best, next] = ranked;
    const poor = best.meanMm != null && best.meanMm > 1.5;
    findings.push({
      domain: "Transverse",
      level: "info",
      text:
        `Bentuk lengkung ${arch === "upper" ? "rahang atas" : "rahang bawah"} paling mendekati ${ARCH_FORM_LABEL[best.id]} (rata-rata ${dev(best)} dari titik kontak` +
        (next ? `; berikutnya ${ARCH_FORM_LABEL[next.id]} ${dev(next)}` : "") +
        `).` +
        (poor ? " Tidak ada bentuk yang pas: lengkung asimetris atau gigi malposisi; nilai bentuk lengkung pada model studi." : ""),
    });
  }
  if (a.carey && a.carey.band !== "none") {
    findings.push({ domain: "Space", level: "info", text: `Analisis Carey: diskrepansi rahang bawah ${fmt(a.carey.discrepancy)} mm. ${a.carey.text}` });
  }
  for (const [k, part] of [["keseluruhan", a.bolton.overall], ["anterior", a.bolton.anterior]] as const) {
    if (!part) continue;
    findings.push({
      domain: "Space",
      level: part.significant ? "minor" : "info",
      text: `Rasio Bolton ${k} ${part.ratio.toFixed(1)}% (norma ${part.norm}%)${part.excessArch && part.excess > 0.5 ? `: kelebihan ${part.excessArch === "upper" ? "rahang atas" : "rahang bawah"} ${part.excess.toFixed(1)} mm` : ""}${part.significant ? ", bermakna klinis" : ""}.`,
    });
  }
  findings.push({ domain: "Growth", level: "info", text: growth.text });
  findings.push(...rad.findings);
  if (rad.thirds.length) findings.push({ domain: "Radiographic", level: "minor", text: `Molar ketiga impaksi atau belum erupsi (${rad.thirds.join(", ")}): rencanakan evaluasi atau pencabutan, terutama bila distalisasi dipertimbangkan.` });

  const archScores = {
    upper: archScore(a.upper, a, "upper", vert.pattern, soft, c),
    lower: archScore(a.lower, a, "lower", vert.pattern, soft, c),
  };

  const cautions: string[] = [
    "Hanya alat bantu keputusan. Ortodontis yang merawat mengonfirmasi setiap titik, pengukuran dan rencana akhir.",
  ];
  const alternatives: string[] = [];
  const options: ExtractionOption[] = [];
  const reasons: string[] = [];
  let decision: Decision = "insufficient data";

  const molarR = molarFamily(c.molarRight);
  const molarL = molarFamily(c.molarLeft);
  const dental = molarR && molarL ? (molarR === molarL ? molarR : molarR === "I" ? molarL : molarL === "I" ? molarR : "mixed") : null;

  if (sag.severe && growth.growing === false) {
    decision = "surgical opinion";
    reasons.push(`${sag.text} dengan pertumbuhan sudah selesai: kamuflase dapat merugikan profil; minta pendapat bedah ortognatik sebelum memutuskan ekstraksi.`);
  }

  const u = archScores.upper;
  const l = archScores.lower;
  if (decision !== "surgical opinion") {
    if (!u && !l) {
      decision = "insufficient data";
      reasons.push("Analisis ruang memerlukan lebar gigi dan perimeter lengkung untuk minimal satu rahang.");
    } else {
      const uExt = (u?.score ?? 0) >= 3;
      const lExt = (l?.score ?? 0) >= 3;
      const uBord = (u?.score ?? 0) === 2;
      const lBord = (l?.score ?? 0) === 2;
      if (u) reasons.push(`Skor rahang atas ${u.score}: ${u.reasons.join("; ")}.`);
      if (l) reasons.push(`Skor rahang bawah ${l.score}: ${l.reasons.join("; ")}.`);
      const classII = dental === "II" || (dental == null && sag.cls === "II");
      const classIII = dental === "III" || (dental == null && sag.cls === "III");
      const need = { upper: a.upper.total != null ? -a.upper.total : null, lower: a.lower.total != null ? -a.lower.total : null };
      const mkOption = (label: string, teeth: number[], rationale: string) => {
        const sub = substitute(teeth, rad.compromised, rad.missing);
        const g = { upper: gained(a, sub.teeth, "upper"), lower: gained(a, sub.teeth, "lower") };
        options.push({
          label,
          teeth: sub.teeth,
          rationale: rationale + (sub.notes.length ? ` ${sub.notes.join(" ")}` : ""),
          gained: g,
          anchorage: {
            upper: sub.teeth.some((t) => t < 30) ? anchorage(need.upper, g.upper) : undefined,
            lower: sub.teeth.some((t) => t > 30) ? anchorage(need.lower, g.lower) : undefined,
          },
        });
      };
      const severeNeed = Math.max(need.upper ?? 0, need.lower ?? 0);
      const firsts = severeNeed >= 8 || soft.protrusive;

      if (classII && growth.growing) {
        alternatives.push("Kelas II yang masih tumbuh: pertimbangkan modifikasi pertumbuhan dulu (alat fungsional seperti Twin Block atau Herbst, atau headgear untuk maksila berlebih), lalu evaluasi ulang ruang.");
      }
      if (classIII && growth.growing) {
        alternatives.push("Kelas III yang masih tumbuh dengan defisiensi maksila: pertimbangkan ekspansi maksila dengan protraksi facemask sebelum memutuskan ekstraksi.");
      }

      if (uExt || lExt) {
        decision = "extraction";
        if (classII) {
          if (!lExt) {
            makeII(false);
          } else {
            makeII(true);
          }
        } else if (classIII) {
          mkOption(
            "Kamuflase Kelas III",
            lExt && (uExt || uBord) ? [15, 25, 34, 44] : [34, 44],
            "Premolar pertama bawah memungkinkan retraksi insisif bawah untuk mengoreksi overjet terbalik; premolar kedua atas hanya bila rahang atas juga butuh ruang, dengan relasi kaninus Kelas I.",
          );
          if (a.bolton.anterior?.excessArch === "lower" && (need.lower ?? 0) < 6) {
            mkOption("Satu insisif bawah", [41], "Berjejal ringan anterior bawah dengan kelebihan Bolton anterior bawah: ekstraksi satu insisif bawah dapat mengatasi keduanya. Pilih insisif yang paling malposisi atau bermasalah.");
          }
        } else {
          if (firsts) {
            mkOption("Empat premolar pertama", [14, 24, 34, 44], "Berjejal berat atau protrusi: premolar pertama memberi ruang terbesar dekat segmen anterior untuk alignment dan retraksi insisif.");
            mkOption("Premolar pertama atas, premolar kedua bawah", [14, 24, 35, 45], "Alternatif bila rahang bawah butuh retraksi lebih sedikit daripada rahang atas.");
          } else {
            mkOption("Empat premolar kedua", [15, 25, 35, 45], "Berjejal sedang tanpa protrusi: premolar kedua memberi ruang dengan retraksi insisif lebih sedikit dan protraksi molar lebih mudah.");
            mkOption("Empat premolar pertama", [14, 24, 34, 44], "Pilih bila diinginkan retraksi insisif lebih besar setelah menilai profil.");
          }
          if (!uExt && lExt) cautions.push("Hanya rahang bawah yang skornya mengarah ke ekstraksi: ekstraksi di satu rahang pada kasus Kelas I mengubah relasi molar; ekstraksi di kedua rahang atau pakai IPR di rahang atas.");
          if (a.bolton.anterior?.excessArch === "lower" && (need.lower ?? 0) < 6 && !uExt) {
            mkOption("Satu insisif bawah", [41], "Berjejal anterior bawah dengan kelebihan Bolton anterior bawah dan rahang atas yang dapat diterima.");
          }
        }
      } else if (uBord || lBord) {
        decision = "borderline";
        alternatives.push(
          "Kasus borderline: pertimbangkan profil dan keinginan pasien. Pilihan non-ekstraksi: reduksi interproksimal (sampai sekitar 0,5 mm per kontak), ekspansi lengkung bila lebar transversal memungkinkan, dan distalisasi dengan TAD.",
        );
        if (classII) makeII(lBord);
        else mkOption("Bila ekstraksi", [15, 25, 35, 45], "Premolar kedua menjaga retraksi insisif tetap kecil pada kasus borderline.");
      } else {
        decision = "non-extraction";
        alternatives.push("Atasi ruang dengan alignment, leveling dan, bila perlu, IPR atau ekspansi ringan.");
        if (classII && !growth.growing) alternatives.push("Koreksi molar Kelas II tanpa ekstraksi memerlukan distalisasi (TAD atau elastik Kelas II); periksa molar ketiga pada panoramik.");
      }

      function makeII(lowerToo: boolean) {
        if (lowerToo) {
          mkOption(
            "Premolar pertama atas, premolar kedua bawah",
            [14, 24, 35, 45],
            "Kelas II dengan berjejal di kedua rahang: premolar pertama atas mengoreksi relasi kaninus dan overjet, premolar kedua bawah membantu molar bergerak ke mesial menjadi Kelas I.",
          );
        } else {
          mkOption(
            "Hanya premolar pertama atas",
            [14, 24],
            "Kamuflase Kelas II: premolar pertama atas untuk retraksi insisif atas dan mengurangi overjet. Molar berakhir Kelas II, kaninus Kelas I.",
          );
        }
        if (molarR !== molarL) {
          cautions.push("Relasi molar asimetris (subdivisi): pertimbangkan pola ekstraksi asimetris, misalnya premolar atas hanya di sisi Kelas II, setelah memeriksa garis tengah gigi dan wajah.");
        }
      }
    }
  }

  if (vert.pattern === "hypodivergent" && decision === "extraction") cautions.push("Pola sudut rendah: kontrol gigitan selama penutupan ruang.");
  if (soft.retrusive && decision === "extraction") cautions.push("Jaringan lunak retrusif: ekstraksi dengan retraksi maksimal dapat membuat profil datar.");

  const headlineParts = [sag.cls ? `Kelas ${sag.cls} skeletal` : null, vert.pattern ? VERTICAL_LABEL[vert.pattern] : null, angle].filter(Boolean);
  return {
    headline: headlineParts.length ? headlineParts.join(", ") : "Data belum cukup untuk diagnosis",
    skeletalClass: sag.cls,
    skeletalText: sag.text,
    verticalPattern: vert.pattern,
    angle,
    growth: growth.text,
    growing: growth.growing,
    findings,
    decision,
    decisionReasons: reasons,
    options,
    alternatives,
    cautions,
    dataGaps,
    archScores,
  };
}
