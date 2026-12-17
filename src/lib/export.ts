import { GROUP_LABEL, MEASURES } from "./ceph/analyses";
import { CONTOUR_COLOR, cephContours, extendSegment, tracingSegments } from "./ceph/overlay";
import type { Analysis } from "./derive";
import { FRONTAL_MEASURES, PROFILE_MEASURES } from "./face";
import type { Pt } from "./geometry";
import { ARCH_ORDER } from "./teeth";
import type { Patient, Visit } from "./types";

export type Cell = string | number | null | undefined;

/**
 * Excel opens a CSV with the separator of the computer's region. Indonesian Windows uses a decimal comma,
 * so it expects ";" between fields; English Windows expects "," with a decimal point.
 */
export type CsvStyle = "id" | "intl";

export function toCsv(rows: Cell[][], style: CsvStyle): string {
  const sep = style === "id" ? ";" : ",";
  const cell = (c: Cell): string => {
    if (c == null) return "";
    let s = typeof c === "number" ? (Number.isFinite(c) ? +c.toFixed(2) + "" : "") : c;
    if (typeof c === "number" && style === "id") s = s.replace(".", ",");
    return s.includes(sep) || /["\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // the BOM makes Excel read the file as UTF-8 (°, ±, –); "sep=" pins the separator whatever the region
  return "\uFEFF" + `sep=${sep}\r\n` + rows.map((r) => r.map(cell).join(sep)).join("\r\n") + "\r\n";
}

export function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsv(name: string, rows: Cell[][], style: CsvStyle) {
  downloadBlob(name, new Blob([toCsv(rows, style)], { type: "text/csv;charset=utf-8" }));
}

/** A file name from the patient and visit, without characters that file systems refuse. */
export function fileStem(p: Patient, v?: Visit): string {
  return [p.name || "pasien", v?.label, v?.date].filter(Boolean).join("_").replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, "-");
}

const ARCH_LABEL = { upper: "Rahang atas", lower: "Rahang bawah" } as const;
const STATUS = (z: number | null, dir: "low" | "high" | null) => (z == null ? "" : dir == null ? "normal" : dir === "high" ? "di atas norma" : "di bawah norma");

/** Every number of one visit, as rows for a spreadsheet. */
export function visitRows(p: Patient, v: Visit, a: Analysis): Cell[][] {
  const rows: Cell[][] = [];
  rows.push(["Pasien", p.name], ["No. rekam medis", p.recordNo ?? ""], ["Kunjungan", v.label], ["Tanggal", v.date], ["Usia (tahun)", a.age]);
  rows.push([]);
  rows.push(["SEFALOMETRI"]);
  rows.push(["Kelompok", "Pengukuran", "Nilai", "Satuan", "Norma rata-rata", "SD", "Skor z", "Status", "Catatan"]);
  for (const r of a.ceph) {
    const note = r.hidden.length ? `dilewati: ${r.hidden.join(", ")} tidak terlihat` : r.value == null && r.missing.length ? `belum ditempatkan: ${r.missing.join(", ")}` : r.needsCalibration ? "butuh kalibrasi" : "";
    rows.push([GROUP_LABEL[r.def.group], r.def.label, r.value, r.def.unit, r.norm?.mean, r.norm?.sd, r.z, STATUS(r.z, r.direction), note]);
  }
  for (const [title, list] of [["FOTO PROFIL", a.face.profile], ["FOTO FRONTAL", a.face.frontal]] as const) {
    if (!list.some((r) => r.value != null)) continue;
    rows.push([]);
    rows.push([title]);
    rows.push(["Kelompok", "Pengukuran", "Nilai", "Satuan", "Norma rata-rata", "SD", "Skor z", "Status", "Catatan"]);
    for (const r of list) rows.push([GROUP_LABEL[r.def.group], r.def.label, r.value, r.def.unit, r.norm?.mean, r.norm?.sd, r.z, STATUS(r.z, r.direction), r.def.note ?? ""]);
  }
  rows.push([]);
  rows.push(["LEBAR MESIODISTAL (mm)"]);
  rows.push(["Gigi", "Lebar"]);
  for (const t of [...ARCH_ORDER.upper, ...ARCH_ORDER.lower]) rows.push([t, a.widths[t]]);
  rows.push([]);
  rows.push(["ANALISIS RUANG (mm, negatif = butuh ruang)"]);
  rows.push(["Rahang", "Butuh", "Tersedia", "Diskrepansi lengkung", "Komponen", "Total"]);
  for (const s of [a.upper, a.lower]) {
    rows.push([ARCH_LABEL[s.arch], s.required, s.available, s.archDiscrepancy, s.items.map((i) => `${i.label} ${i.mm.toFixed(1)}`).join("; "), s.total]);
  }
  rows.push([]);
  rows.push(["BOLTON", "Rasio (%)", "Norma (%)", "Kelebihan (mm)", "Pada"]);
  for (const [k, part] of [["Keseluruhan", a.bolton.overall], ["Anterior", a.bolton.anterior]] as const) {
    rows.push([k, part?.ratio, part?.norm, part?.excess, part?.excessArch ? ARCH_LABEL[part.excessArch] : ""]);
  }
  rows.push([]);
  rows.push(["LEBAR LENGKUNG (mm)", "3–3", "4–4", "6–6"]);
  for (const arch of ["upper", "lower"] as const) {
    const w = a.archWidths[arch];
    rows.push([ARCH_LABEL[arch], w.canine, w.premolar, w.molar]);
  }
  if (a.pont) {
    rows.push([]);
    rows.push(["PONT (rahang atas)", "Ideal", "Terukur", "Selisih"]);
    rows.push(["Jumlah insisif", a.pont.incisorSum]);
    rows.push(["Interpremolar", a.pont.premolarIdeal, a.pont.premolarMeasured, a.pont.premolarDiff]);
    rows.push(["Intermolar", a.pont.molarIdeal, a.pont.molarMeasured, a.pont.molarDiff]);
  }
  if (a.howes.upper || a.howes.lower) {
    rows.push([]);
    rows.push(["HOWES", "TM 6–6 (mm)", "PMD (mm)", "PMD/TM (%)", "Basal (mm)", "Basal/TM (%)", "Kesimpulan"]);
    for (const arch of ["upper", "lower"] as const) {
      const h = a.howes[arch];
      if (h) rows.push([ARCH_LABEL[arch], h.toothMaterial, h.premolarWidth, h.premolarIndex, h.basalWidth, h.basalIndex, h.verdict ?? ""]);
    }
  }
  if (a.carey) {
    rows.push([]);
    rows.push(["CAREY (rahang bawah)", "Diskrepansi (mm)", "Saran"]);
    rows.push(["", a.carey.discrepancy, a.carey.text]);
  }
  const c = v.clinical;
  rows.push([]);
  rows.push(["KLINIS", "Nilai"]);
  rows.push(["Overjet (mm)", c.overjet], ["Overbite (mm)", c.overbite]);
  return rows;
}

export interface CompareRow {
  id: string;
  group: string;
  label: string;
  unit: string;
  values: (number | null)[];
  /** last measured value minus the first measured value */
  delta: number | null;
}

/** One row per measurement, one column per visit, for the T0/T1 comparison. */
export function compareRows(visits: Visit[], analyses: Analysis[]): CompareRow[] {
  const rows: CompareRow[] = [];
  const delta = (vals: (number | null)[]) => {
    const seen = vals.filter((x): x is number => x != null);
    return seen.length >= 2 ? seen[seen.length - 1] - seen[0] : null;
  };
  const faceValue = (a: Analysis, id: string) => [...a.face.profile, ...a.face.frontal].find((r) => r.def.id === id)?.value ?? null;
  for (const def of [...MEASURES, ...PROFILE_MEASURES, ...FRONTAL_MEASURES]) {
    const values = analyses.map((a) => (def.id.startsWith("F-") ? faceValue(a, def.id) : a.cephValues[def.id] ?? null));
    if (values.every((x) => x == null)) continue;
    rows.push({ id: def.id, group: GROUP_LABEL[def.group], label: def.label, unit: def.unit, values, delta: delta(values) });
  }
  const extra: [string, string, string, (v: Visit, a: Analysis) => number | null | undefined][] = [
    ["overjet", "Overjet", "mm", (v) => v.clinical.overjet],
    ["overbite", "Overbite", "mm", (v) => v.clinical.overbite],
    ["upperSpace", "Total ruang rahang atas", "mm", (_, a) => a.upper.total],
    ["lowerSpace", "Total ruang rahang bawah", "mm", (_, a) => a.lower.total],
    ["w33u", "Lebar 3–3 rahang atas", "mm", (_, a) => a.archWidths.upper.canine],
    ["w66u", "Lebar 6–6 rahang atas", "mm", (_, a) => a.archWidths.upper.molar],
    ["w33l", "Lebar 3–3 rahang bawah", "mm", (_, a) => a.archWidths.lower.canine],
    ["w66l", "Lebar 6–6 rahang bawah", "mm", (_, a) => a.archWidths.lower.molar],
  ];
  for (const [id, label, unit, get] of extra) {
    const values = visits.map((v, i) => get(v, analyses[i]) ?? null);
    if (values.every((x) => x == null)) continue;
    rows.push({ id, group: "Klinis dan model", label, unit, values, delta: delta(values) });
  }
  return rows;
}

export function compareCsvRows(visits: Visit[], rows: CompareRow[]): Cell[][] {
  return [
    ["Kelompok", "Pengukuran", "Satuan", ...visits.map((v) => `${v.label} (${v.date})`), "Selisih awal–akhir"],
    ...rows.map((r) => [r.group, r.label, r.unit, ...r.values, r.delta]),
  ];
}

/**
 * Draw the cephalogram with its landmarks and reference lines into a PNG.
 * The image is scaled down to at most maxSide pixels on its long side.
 */
export async function renderTracingPng(image: Blob, landmarks: Record<string, Pt | undefined>, maxSide = 1800, mmPerPx: number | null = null): Promise<Blob> {
  const bmp = await createImageBitmap(image);
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const W = Math.round(bmp.width * k);
  const H = Math.round(bmp.height * k);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  g.drawImage(bmp, 0, 0, W, H);
  bmp.close();
  const P = (p: Pt) => ({ x: p.x * k, y: p.y * k });
  const unit = Math.max(W, H) / 1000;
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const c of cephContours(landmarks, mmPerPx)) {
    g.strokeStyle = CONTOUR_COLOR[c.kind];
    g.lineWidth = 2 * unit;
    g.beginPath();
    c.pts.forEach((p, i) => (i ? g.lineTo(p.x * k, p.y * k) : g.moveTo(p.x * k, p.y * k)));
    g.stroke();
  }
  for (const s of tracingSegments(landmarks)) {
    const [a, b] = s.extend ? extendSegment(s.a, s.b, Math.max(bmp.width, bmp.height)) : [s.a, s.b];
    const pa = P(a);
    const pb = P(b);
    g.strokeStyle = s.color ?? "#5ec8d1";
    g.lineWidth = 1.6 * unit;
    g.setLineDash(s.dashed ? [6 * unit, 4 * unit] : []);
    g.beginPath();
    g.moveTo(pa.x, pa.y);
    g.lineTo(pb.x, pb.y);
    g.stroke();
  }
  g.setLineDash([]);
  g.font = `600 ${Math.round(13 * unit)}px system-ui, sans-serif`;
  g.textBaseline = "middle";
  for (const [id, p] of Object.entries(landmarks)) {
    if (!p) continue;
    const q = P(p);
    g.fillStyle = "#ff6b5e";
    g.strokeStyle = "#111";
    g.lineWidth = 1.2 * unit;
    g.beginPath();
    g.arc(q.x, q.y, 3.6 * unit, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    // dark outline under the label keeps it readable on bright bone and on dark air
    g.lineWidth = 3 * unit;
    g.strokeStyle = "rgba(0,0,0,0.85)";
    g.strokeText(id, q.x + 6 * unit, q.y - 6 * unit);
    g.fillStyle = "#fff";
    g.fillText(id, q.x + 6 * unit, q.y - 6 * unit);
  }
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG gagal dibuat."))), "image/png"));
}
