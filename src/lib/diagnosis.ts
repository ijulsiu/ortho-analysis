import type { Analysis } from "./derive";
import type { ArchSpace } from "./space";
import { type Arch, toothName } from "./teeth";
import type { CVMStage, Clinical, MolarClass, Pano, Patient, Visit } from "./types";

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
  dataGaps: string[];
  archScores: Record<Arch, { score: number; reasons: string[] } | null>;
}

const fmt = (n: number, d = 1) => (n > 0 ? "+" : "") + n.toFixed(d);

function val(a: Analysis, id: string): number | null {
  return a.cephValues[id] ?? null;
}

function sev(a: Analysis, id: string) {
  return a.ceph.find((r) => r.def.id === id);
}

function molarFamily(m?: MolarClass): "I" | "II" | "III" | null {
  if (!m) return null;
  if (m === "I") return "I";
  return m.startsWith("II-") ? "II" : "III";
}

export function angleClassification(c: Clinical, a: Analysis): string | null {
  const r = molarFamily(c.molarRight);
  const l = molarFamily(c.molarLeft);
  if (!r || !l) return null;
  const u1sn = val(a, "U1-SN");
  const div = (): string => {
    const retro = (u1sn != null && u1sn < 95) || (c.overjet != null && c.overjet < 3 && (c.overbite ?? 0) > 4);
    return retro ? "division 2" : "division 1";
  };
  if (r === l) {
    if (r === "I") return "Angle Class I";
    if (r === "II") return `Angle Class II ${div()}`;
    return "Angle Class III";
  }
  const abnormal = r !== "I" ? r : l;
  const side = r !== "I" ? "right" : "left";
  if (r !== "I" && l !== "I") return `Angle Class II/III mixed (right ${r}, left ${l})`;
  return abnormal === "II" ? `Angle Class II ${div()}, subdivision ${side}` : `Angle Class III, subdivision ${side}`;
}

function growthStatus(cvm: CVMStage | undefined, age: number | null, sex: Patient["sex"]): { text: string; growing: boolean | null } {
  if (cvm) {
    if (cvm === "CS1" || cvm === "CS2") return { text: `${cvm}: pubertal peak still ahead (about 1–2 years).`, growing: true };
    if (cvm === "CS3" || cvm === "CS4") return { text: `${cvm}: at or just past the pubertal growth peak.`, growing: true };
    return { text: `${cvm}: pubertal growth spurt completed; little mandibular growth remains.`, growing: false };
  }
  if (age == null) return { text: "Growth status unknown: add age or CVM stage.", growing: null };
  const done = sex === "female" ? age >= 15 : age >= 17;
  const peak = sex === "female" ? age >= 10 && age < 13 : age >= 12 && age < 15;
  if (done) return { text: `Age ${age.toFixed(1)}: growth largely complete for a ${sex}. Confirm with CVM stage.`, growing: false };
  if (peak) return { text: `Age ${age.toFixed(1)}: likely near the pubertal growth peak. Confirm with CVM stage.`, growing: true };
  return { text: `Age ${age.toFixed(1)}: growth remaining. Confirm with CVM stage.`, growing: true };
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
  if (anb != null) parts.push(`${corrected != null ? "Eastman-corrected ANB" : "ANB"} ${anb.toFixed(1)}°`);
  if (wits != null) parts.push(`Wits ${fmt(wits)} mm`);
  const snOff = snfh != null && (snfh < 4 || snfh > 10);
  if (fromAnb && fromWits && fromAnb !== fromWits) {
    cls = snOff ? fromWits : fromAnb;
    findings.push({
      domain: "Skeletal",
      level: "minor",
      text: `${corrected != null ? "Eastman-corrected ANB" : "ANB"} suggests Class ${fromAnb} but Wits suggests Class ${fromWits}.${snOff ? ` SN–FH is ${snfh!.toFixed(1)}°, so the SN-based ANB is less reliable; Wits used.` : " Check occlusal plane and N position; ANB used."}`,
    });
  }
  const severe = (anb != null && (anb > rule.high + 3 || anb < rule.low - 2)) || (wits != null && (wits > 6 || wits < -6));
  let origin = "";
  if (cls === "II" || cls === "III") {
    const sna = sev(a, "SNA");
    const snb = sev(a, "SNB");
    const bits: string[] = [];
    if (sna?.direction) bits.push(sna.direction === "high" ? "maxillary protrusion" : "maxillary retrusion");
    if (snb?.direction) bits.push(snb.direction === "high" ? "mandibular protrusion" : "mandibular retrusion");
    const aN = sev(a, "A-Nperp");
    const pN = sev(a, "Pog-Nperp");
    if (!bits.length && aN?.direction) bits.push(aN.direction === "high" ? "maxillary protrusion (N-perp)" : "maxillary retrusion (N-perp)");
    if (!bits.length && pN?.direction) bits.push(pN.direction === "high" ? "mandibular protrusion (N-perp)" : "mandibular retrusion (N-perp)");
    origin = bits.length ? `, from ${bits.join(" and ")}` : ", from a combination of both jaws within individual norms";
  }
  const text = cls ? `Skeletal Class ${cls}${severe ? " (severe)" : ""}${origin}${parts.length ? ` (${parts.join(", ")})` : ""}.` : "Skeletal sagittal relation not assessed: trace A, B, N, S and the occlusal plane.";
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
      text: `${pattern[0].toUpperCase()}${pattern.slice(1)} growth pattern (${used.join(", ")}).`,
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
        text: `${label}: ${r.direction === "high" ? r.def.high : r.def.low} (${r.def.label} ${r.value.toFixed(1)}${r.def.unit}, norm ${r.norm!.mean}±${r.norm!.sd}).`,
      });
    }
  };
  if (sev(a, "U1-SN")?.value != null) push("U1-SN", "Upper incisor");
  else push("U1-NA-deg", "Upper incisor");
  if (sev(a, "IMPA")?.value != null) push("IMPA", "Lower incisor");
  else push("L1-NB-deg", "Lower incisor");
  push("Interincisal", "Interincisal angle");
  const u1na = val(a, "U1-NA-mm");
  const l1nb = val(a, "L1-NB-mm");
  const ii = val(a, "Interincisal");
  if (u1na != null && l1nb != null && u1na > 6 && l1nb > 6 && (ii == null || ii < 125)) {
    out.push({ domain: "Dental", level: "major", text: "Bimaxillary dentoalveolar protrusion: both incisors forward of their bases." });
  }
  if (c.overjet != null) {
    if (c.overjet > 4) out.push({ domain: "Dental", level: c.overjet > 7 ? "major" : "minor", text: `Increased overjet ${c.overjet} mm (norm 2–3 mm).` });
    else if (c.overjet < 0) out.push({ domain: "Dental", level: "major", text: `Reverse overjet ${c.overjet} mm (anterior crossbite).` });
    else if (c.overjet < 1) out.push({ domain: "Dental", level: "minor", text: `Edge-to-edge incisors (overjet ${c.overjet} mm).` });
  }
  if (c.overbite != null) {
    if (c.overbite > 4) out.push({ domain: "Dental", level: c.overbite > 6 ? "major" : "minor", text: `Deep bite ${c.overbite} mm (norm 2–3 mm).` });
    else if (c.overbite < 0) out.push({ domain: "Dental", level: "major", text: `Anterior open bite ${Math.abs(c.overbite)} mm.` });
  }
  const canine = [c.canineRight, c.canineLeft];
  if (canine.every(Boolean)) {
    out.push({ domain: "Dental", level: "info", text: `Canine relation: right ${c.canineRight}, left ${c.canineLeft}.` });
  }
  if (c.upperMidline) out.push({ domain: "Dental", level: Math.abs(c.upperMidline) > 2 ? "minor" : "info", text: `Upper midline ${Math.abs(c.upperMidline)} mm to the ${c.upperMidline > 0 ? "right" : "left"} of the facial midline.` });
  if (c.lowerMidline) out.push({ domain: "Dental", level: Math.abs(c.lowerMidline) > 2 ? "minor" : "info", text: `Lower midline ${Math.abs(c.lowerMidline)} mm to the ${c.lowerMidline > 0 ? "right" : "left"} of the upper midline.` });
  return out;
}

function transverseFindings(a: Analysis, c: Clinical): Finding[] {
  const out: Finding[] = [];
  if (c.posteriorCrossbiteRight || c.posteriorCrossbiteLeft) {
    const side = c.posteriorCrossbiteRight && c.posteriorCrossbiteLeft ? "bilateral" : c.posteriorCrossbiteRight ? "right" : "left";
    out.push({ domain: "Transverse", level: "major", text: `Posterior crossbite, ${side}${c.crossbiteTeeth ? ` (${c.crossbiteTeeth})` : ""}.` });
  }
  if (c.scissorBite) out.push({ domain: "Transverse", level: "major", text: "Scissor bite present." });
  if (a.pont?.premolarDiff != null && a.pont.molarDiff != null) {
    const narrow = a.pont.premolarDiff < -3 && a.pont.molarDiff < -3;
    out.push({
      domain: "Transverse",
      level: narrow ? "minor" : "info",
      text: `Pont's index: premolar width ${fmt(a.pont.premolarDiff)} mm, molar width ${fmt(a.pont.molarDiff)} mm from ideal${narrow ? " (narrow arch; expansion may contribute space)" : ""}. Pont's index is population-dependent; use as a guide only.`,
    });
  }
  return out;
}

function softTissueFindings(a: Analysis, c: Clinical): { findings: Finding[]; protrusive: boolean; retrusive: boolean } {
  const out: Finding[] = [];
  const ul = sev(a, "UL-E");
  const ll = sev(a, "LL-E");
  const nl = sev(a, "Nasolabial");
  const cv = sev(a, "SoftConvexity");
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
  if (c.lipCompetence === "incompetent") out.push({ domain: "Soft tissue", level: "minor", text: "Lips incompetent at rest." });
  if (c.smileLine === "high") out.push({ domain: "Soft tissue", level: "minor", text: "High smile line (gingival display)." });
  if (c.profile) out.push({ domain: "Soft tissue", level: c.profile === "straight" ? "info" : "minor", text: `Clinical profile: ${c.profile}.` });
  return { findings: out, protrusive, retrusive };
}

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
    out.push({ domain: "Radiographic", level: s === "impacted" || s === "missing" ? "minor" : "info", text: `${s[0].toUpperCase()}${s.slice(1)}: ${ts.sort((x, y) => x - y).join(", ")}.` });
  }
  if (p.findings.trim()) out.push({ domain: "Radiographic", level: "info", text: p.findings.trim() });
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
    reasons.push(`severe space deficiency (${need.toFixed(1)} mm)`);
  } else if (need >= 7) {
    score += 2;
    reasons.push(`moderate-to-severe space deficiency (${need.toFixed(1)} mm)`);
  } else if (need >= 4) {
    score += 1;
    reasons.push(`moderate space deficiency (${need.toFixed(1)} mm)`);
  } else if (need > 0) {
    reasons.push(`mild space deficiency (${need.toFixed(1)} mm), usually resolved without extraction`);
  } else {
    score -= 1;
    reasons.push(`no space deficiency (${fmt(s.total)} mm)`);
  }
  const incisor = arch === "upper" ? sev(a, "U1-NA-mm") ?? sev(a, "U1-SN") : sev(a, "IMPA") ?? sev(a, "L1-NB-mm");
  if (incisor?.direction === "high") {
    score += 1;
    reasons.push(`${arch} incisors proclined/protrusive`);
  } else if (incisor?.direction === "low") {
    score -= 1;
    reasons.push(`${arch} incisors retroclined: room to procline`);
  }
  if (soft.protrusive) {
    score += 1;
    reasons.push("protrusive lips relative to the E-line");
  }
  if (soft.retrusive) {
    score -= 1;
    reasons.push("retrusive lips or obtuse nasolabial angle: avoid flattening the profile");
  }
  if (vertical === "hyperdivergent") {
    score += 1;
    reasons.push("hyperdivergent pattern tolerates extraction mechanics");
  } else if (vertical === "hypodivergent") {
    score -= 1;
    reasons.push("hypodivergent pattern, extraction can deepen the bite");
  }
  if (c.overbite != null && c.overbite > 5) {
    score -= 1;
    reasons.push("deep bite");
  }
  if (c.overbite != null && c.overbite < 0) {
    score += 1;
    reasons.push("open bite tendency favours incisor retraction");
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
  if (leftover < -0.5) return `Extraction space (${gain.toFixed(1)} mm) does not cover the deficiency (${need.toFixed(1)} mm). Add IPR or expansion.`;
  if (frac > 0.66) return `Maximum anchorage: ${leftover.toFixed(1)} mm left after alignment must close by incisor retraction (consider TADs).`;
  if (frac > 0.33) return `Moderate anchorage: ${leftover.toFixed(1)} mm left after alignment.`;
  return `Minimum anchorage: most of the space is used for alignment; ${leftover.toFixed(1)} mm left to close by protraction of posterior teeth.`;
}

/** Prefer a compromised tooth in the same region over a healthy premolar. */
function substitute(teeth: number[], compromised: number[], missing: number[]): { teeth: number[]; notes: string[] } {
  const notes: string[] = [];
  const out = teeth.map((t) => {
    const q = Math.floor(t / 10);
    if (missing.some((m) => Math.floor(m / 10) === q && [4, 5].includes(m % 10))) {
      notes.push(`Quadrant ${q} already lacks a premolar (${missing.filter((m) => Math.floor(m / 10) === q).join(", ")}): no further extraction there.`);
      return null;
    }
    const alt = compromised.find((c) => Math.floor(c / 10) === q && [4, 5, 6].includes(c % 10) && c !== t);
    if (alt) notes.push(`${toothName(alt)} (${alt}) is compromised; consider extracting it instead of ${t}.`);
    return t;
  });
  return { teeth: out.filter((t): t is number => t != null), notes };
}

export function diagnose(patient: Patient, visit: Visit, a: Analysis): Diagnosis {
  const c = visit.clinical;
  const dataGaps: string[] = [];
  const cephCount = Object.keys(visit.ceph.landmarks).length;
  if (cephCount < 10) dataGaps.push("Cephalometric tracing incomplete.");
  if (!a.cephCalibrated && cephCount > 0) dataGaps.push("Cephalogram not calibrated: millimetre measurements (Wits, U1–NA mm, E-line, McNamara) are missing.");
  if (visit.ceph.aiUnreviewed.length) dataGaps.push(`${visit.ceph.aiUnreviewed.length} AI-placed landmarks are not yet reviewed.`);
  if (a.upper.required == null) dataGaps.push(`Upper tooth widths missing: ${a.upper.missingTeeth.join(", ")}.`);
  if (a.lower.required == null) dataGaps.push(`Lower tooth widths missing: ${a.lower.missingTeeth.join(", ")}.`);
  if (a.upper.available == null) dataGaps.push("Upper arch perimeter not measured.");
  if (a.lower.available == null) dataGaps.push("Lower arch perimeter not measured.");
  if (!c.molarRight || !c.molarLeft) dataGaps.push("Molar relationship not recorded.");
  if (c.overjet == null || c.overbite == null) dataGaps.push("Overjet or overbite not recorded.");

  const growth = growthStatus(visit.ceph.cvm, a.age, patient.sex);
  const sag = skeletalSagittal(a, patient.sex);
  const vert = verticalPattern(a);
  const soft = softTissueFindings(a, c);
  const rad = radiographicFindings(visit.pano);
  const angle = angleClassification(c, a);

  const findings: Finding[] = [...sag.findings];
  if (vert.finding) findings.push(vert.finding);
  if (angle) findings.push({ domain: "Dental", level: angle === "Angle Class I" ? "info" : "major", text: `${angle}.` });
  findings.push(...dentalFindings(a, c), ...transverseFindings(a, c), ...soft.findings);

  for (const s of [a.upper, a.lower]) {
    if (s.total == null) continue;
    const label = s.arch === "upper" ? "Upper" : "Lower";
    const detail = s.items.map((i) => `${i.label} ${fmt(i.mm)}`).join("; ");
    findings.push({
      domain: "Space",
      level: s.severity === "severe" || s.severity === "moderate" ? "major" : s.severity === "mild" ? "minor" : "info",
      text: `${label} arch: total ${fmt(s.total)} mm (${s.severity === "spacing" ? "excess space" : s.severity === "none" ? "no discrepancy" : `${s.severity} crowding`}). ${detail}.`,
    });
  }
  for (const [k, part] of [["Overall", a.bolton.overall], ["Anterior", a.bolton.anterior]] as const) {
    if (!part) continue;
    findings.push({
      domain: "Space",
      level: part.significant ? "minor" : "info",
      text: `Bolton ${k.toLowerCase()} ratio ${part.ratio.toFixed(1)}% (norm ${part.norm}%)${part.excessArch && part.excess > 0.5 ? `: ${part.excessArch} excess ${part.excess.toFixed(1)} mm` : ""}${part.significant ? ", clinically significant" : ""}.`,
    });
  }
  findings.push({ domain: "Growth", level: "info", text: growth.text });
  findings.push(...rad.findings);
  if (rad.thirds.length) findings.push({ domain: "Radiographic", level: "minor", text: `Impacted or unerupted third molars (${rad.thirds.join(", ")}): plan assessment or removal, especially if distalisation is considered.` });

  const archScores = {
    upper: archScore(a.upper, a, "upper", vert.pattern, soft, c),
    lower: archScore(a.lower, a, "lower", vert.pattern, soft, c),
  };

  const cautions: string[] = [
    "Decision support only. The treating orthodontist confirms every landmark, measurement and the final plan.",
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
    reasons.push(`${sag.text} with growth complete: camouflage may compromise the profile; obtain an orthognathic surgery opinion before deciding on extractions.`);
  }

  const u = archScores.upper;
  const l = archScores.lower;
  if (decision !== "surgical opinion") {
    if (!u && !l) {
      decision = "insufficient data";
      reasons.push("Space analysis needs tooth widths and arch perimeter for at least one arch.");
    } else {
      const uExt = (u?.score ?? 0) >= 3;
      const lExt = (l?.score ?? 0) >= 3;
      const uBord = (u?.score ?? 0) === 2;
      const lBord = (l?.score ?? 0) === 2;
      if (u) reasons.push(`Upper arch score ${u.score}: ${u.reasons.join("; ")}.`);
      if (l) reasons.push(`Lower arch score ${l.score}: ${l.reasons.join("; ")}.`);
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
        alternatives.push("Growing Class II: consider growth modification first (functional appliance such as Twin Block or Herbst, or headgear for maxillary excess), then reassess space.");
      }
      if (classIII && growth.growing) {
        alternatives.push("Growing Class III with maxillary deficiency: consider maxillary expansion with facemask protraction before deciding on extractions.");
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
            "Class III camouflage",
            lExt && (uExt || uBord) ? [15, 25, 34, 44] : [34, 44],
            "Lower first premolars allow lower incisor retraction to correct the reverse overjet; upper second premolars only if the upper arch also needs space, keeping a Class I canine relation.",
          );
          if (a.bolton.anterior?.excessArch === "lower" && (need.lower ?? 0) < 6) {
            mkOption("Single lower incisor", [41], "Mild lower anterior crowding with a lower anterior Bolton excess: a single lower incisor extraction can resolve both. Choose the most displaced or compromised incisor.");
          }
        } else {
          if (firsts) {
            mkOption("Four first premolars", [14, 24, 34, 44], "Severe crowding or protrusion: first premolars give the most space close to the anterior segment for alignment and incisor retraction.");
            mkOption("Upper first, lower second premolars", [14, 24, 35, 45], "Alternative when the lower arch needs less retraction than the upper.");
          } else {
            mkOption("Four second premolars", [15, 25, 35, 45], "Moderate crowding without protrusion: second premolars give space with less incisor retraction and easier molar protraction.");
            mkOption("Four first premolars", [14, 24, 34, 44], "Choose if more incisor retraction is wanted after review of the profile.");
          }
          if (!uExt && lExt) cautions.push("Only the lower arch scores for extraction: extracting in one arch of a Class I case changes the molar relation; extract in both arches or use IPR in the upper.");
          if (a.bolton.anterior?.excessArch === "lower" && (need.lower ?? 0) < 6 && !uExt) {
            mkOption("Single lower incisor", [41], "Lower anterior crowding with a lower anterior Bolton excess and an acceptable upper arch.");
          }
        }
      } else if (uBord || lBord) {
        decision = "borderline";
        alternatives.push(
          "Borderline case: weigh profile and patient preference. Non-extraction options: interproximal reduction (up to about 0.5 mm per contact), arch expansion where the transverse width allows, and distalisation with TADs.",
        );
        if (classII) makeII(lBord);
        else mkOption("If extracting", [15, 25, 35, 45], "Second premolars keep incisor retraction small in a borderline case.");
      } else {
        decision = "non-extraction";
        alternatives.push("Resolve the space with alignment, levelling and, as needed, IPR or modest expansion.");
        if (classII && !growth.growing) alternatives.push("Class II molar correction without extraction needs distalisation (TADs or Class II elastics); check third molars on the panoramic.");
      }

      function makeII(lowerToo: boolean) {
        if (lowerToo) {
          mkOption(
            "Upper first, lower second premolars",
            [14, 24, 35, 45],
            "Class II with crowding in both arches: upper first premolars correct the canine relation and overjet, lower second premolars help the molar move mesially into Class I.",
          );
        } else {
          mkOption(
            "Upper first premolars only",
            [14, 24],
            "Class II camouflage: upper first premolars to retract the upper incisors and reduce overjet. Molars finish in Class II, canines in Class I.",
          );
        }
        if (molarR !== molarL) {
          cautions.push("Asymmetric molar relation (subdivision): consider an asymmetric extraction pattern, for example an upper premolar on the Class II side only, after checking the dental and facial midlines.");
        }
      }
    }
  }

  if (vert.pattern === "hypodivergent" && decision === "extraction") cautions.push("Low-angle pattern: control the bite during space closure.");
  if (soft.retrusive && decision === "extraction") cautions.push("Retrusive soft tissue: extraction with maximum retraction may flatten the profile.");

  const headlineParts = [sag.cls ? `Skeletal Class ${sag.cls}` : null, vert.pattern, angle].filter(Boolean);
  return {
    headline: headlineParts.length ? headlineParts.join(", ") : "Not enough data for a diagnosis yet",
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
