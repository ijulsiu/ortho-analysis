/**
 * Soft tissue analysis on extraoral photographs: the profile photo and the frontal (en face) photo.
 * Angles and proportions need no scale. Millimetre values need a ruler in the photo, or for the frontal
 * photo an estimate from the average intercanthal width.
 */
import { type CephContext, type MeasureDef, type MeasureResult, evaluate } from "./ceph/analyses";
import { type Pt, angleAt, dist, dot, projectPoint, sub, unit } from "./geometry";
import type { Calibration, ImageKind, Visit } from "./types";

export type FaceView = "profile" | "frontal";

export interface FacePhoto {
  imageId?: string;
  landmarks: Record<string, Pt>;
  calibration: Calibration;
  notVisible?: string[];
  /** frontal only: take the scale from an average intercanthal width when there is no ruler */
  estimateScale?: boolean;
}

export interface FaceTracing {
  profile: FacePhoto;
  frontal: FacePhoto;
}

export const emptyFace = (): FaceTracing => ({
  profile: { landmarks: {}, calibration: {} },
  frontal: { landmarks: {}, calibration: {} },
});

export const FACE_IMAGE_KINDS: Record<FaceView, ImageKind[]> = {
  profile: ["extraoral-profile"],
  frontal: ["extraoral-front", "extraoral-smile"],
};

/** Average adult intercanthal width, mm, used only for the frontal scale estimate. */
export const INTERCANTHAL_MM = 33;

export interface FaceLandmarkDef {
  id: string;
  name: string;
  hint: string;
  tip: string;
  /** position on the schematic: profile in a 220 × 300 box facing right, frontal in a 240 × 300 box */
  at: Pt;
  optional?: boolean;
}

export const PROFILE_LANDMARKS: FaceLandmarkDef[] = [
  { id: "Tr", name: "Trichion", hint: "Batas rambut di garis tengah dahi.", tip: "Pada garis rambut yang mundur, taruh di batas kulit dahi yang biasa berkerut saat alis diangkat.", at: { x: 118, y: 32 } },
  { id: "Gs", name: "Glabella jaringan lunak", hint: "Titik paling menonjol dahi di antara alis.", tip: "Cari titik paling depan dahi setinggi alis, bukan pangkal hidung.", at: { x: 150, y: 86 } },
  { id: "Ns", name: "Nasion jaringan lunak", hint: "Titik paling cekung di pangkal hidung.", tip: "Lekuk terdalam antara dahi dan batang hidung, biasanya setinggi lipatan kelopak atas.", at: { x: 146, y: 106 } },
  { id: "Prn", name: "Pronasale", hint: "Ujung hidung, titik paling depan.", tip: "Titik paling depan hidung pada foto profil. Penting untuk E-line.", at: { x: 192, y: 150 } },
  { id: "Cm", name: "Columella", hint: "Titik paling depan columella, kulit di bawah ujung hidung.", tip: "Ikuti tepi bawah hidung dari ujung ke belakang; taruh pada garis singgung columella, sebelum melengkung ke Subnasale.", at: { x: 177, y: 162 } },
  { id: "Sn", name: "Subnasale", hint: "Titik pertemuan columella dengan bibir atas.", tip: "Sudut terdalam di bawah hidung, tempat columella bertemu filtrum.", at: { x: 160, y: 168 } },
  { id: "Ls", name: "Labrale superius", hint: "Titik paling depan bibir atas.", tip: "Biasanya di batas merah bibir (vermilion) atas. Bibir harus rileks, tidak dikatupkan paksa.", at: { x: 167, y: 186 } },
  { id: "Stm", name: "Stomion", hint: "Titik pertemuan bibir atas dan bawah.", tip: "Pada bibir yang tidak menutup, pakai titik tengah celah antar bibir.", at: { x: 158, y: 197 } },
  { id: "Li", name: "Labrale inferius", hint: "Titik paling depan bibir bawah.", tip: "Batas vermilion bibir bawah yang paling menonjol.", at: { x: 164, y: 208 } },
  { id: "Sm", name: "Sulkus mentolabial", hint: "Titik paling cekung antara bibir bawah dan dagu.", tip: "Lekuk terdalam di bawah bibir bawah (supramentale jaringan lunak).", at: { x: 151, y: 226 } },
  { id: "Pgs", name: "Pogonion jaringan lunak", hint: "Titik paling depan dagu.", tip: "Titik paling menonjol dagu. Kepala harus pada posisi natural, pandangan lurus ke depan.", at: { x: 161, y: 246 } },
  { id: "Mes", name: "Menton jaringan lunak", hint: "Titik paling bawah dagu.", tip: "Titik terendah kontur dagu, sebelum kulit berbelok ke leher.", at: { x: 141, y: 268 } },
];

export const FRONTAL_LANDMARKS: FaceLandmarkDef[] = [
  { id: "Tr", name: "Trichion", hint: "Batas rambut di garis tengah dahi.", tip: "Bila tertutup poni, minta pasien menyibak rambut atau tandai tidak terlihat.", at: { x: 120, y: 28 } },
  { id: "G", name: "Glabella", hint: "Titik tengah di antara alis.", tip: "Titik tengah antara kedua alis, setinggi tepi atas alis.", at: { x: 120, y: 92 } },
  { id: "ExR", name: "Exocanthion kanan", hint: "Sudut luar mata kanan pasien (di kiri foto).", tip: "Sudut tempat kelopak atas dan bawah bertemu di sisi luar mata kanan pasien.", at: { x: 72, y: 114 } },
  { id: "EnR", name: "Endocanthion kanan", hint: "Sudut dalam mata kanan pasien.", tip: "Sudut mata dekat hidung, sisi kanan pasien (kiri foto).", at: { x: 104, y: 114 } },
  { id: "EnL", name: "Endocanthion kiri", hint: "Sudut dalam mata kiri pasien (di kanan foto).", tip: "Sudut mata dekat hidung, sisi kiri pasien.", at: { x: 136, y: 114 } },
  { id: "ExL", name: "Exocanthion kiri", hint: "Sudut luar mata kiri pasien.", tip: "Sudut luar mata kiri pasien (kanan foto).", at: { x: 168, y: 114 } },
  { id: "AlR", name: "Alare kanan", hint: "Titik paling lateral cuping hidung kanan pasien.", tip: "Titik terluar sayap hidung kanan pasien.", at: { x: 103, y: 164 } },
  { id: "AlL", name: "Alare kiri", hint: "Titik paling lateral cuping hidung kiri pasien.", tip: "Titik terluar sayap hidung kiri pasien.", at: { x: 137, y: 164 } },
  { id: "Sn", name: "Subnasale", hint: "Titik tengah di dasar hidung.", tip: "Pertemuan columella dengan filtrum, di garis tengah.", at: { x: 120, y: 172 } },
  { id: "ChR", name: "Cheilion kanan", hint: "Sudut mulut kanan pasien.", tip: "Sudut bibir kanan pasien dengan bibir rileks.", at: { x: 97, y: 206 } },
  { id: "Stm", name: "Stomion", hint: "Titik tengah pertemuan bibir.", tip: "Di garis tengah, pada garis kontak bibir atas dan bawah.", at: { x: 120, y: 206 } },
  { id: "ChL", name: "Cheilion kiri", hint: "Sudut mulut kiri pasien.", tip: "Sudut bibir kiri pasien.", at: { x: 143, y: 206 } },
  { id: "UDM", name: "Garis tengah gigi atas", hint: "Titik kontak insisif sentral atas, di tepi insisal.", tip: "Hanya pada foto senyum yang menampakkan gigi. Bila tidak tampak, tandai tidak terlihat.", at: { x: 120, y: 200 }, optional: true },
  { id: "Mes", name: "Menton jaringan lunak", hint: "Titik paling bawah dagu di garis tengah.", tip: "Titik terendah dagu. Pakai titik tengah dagu, bukan sisi yang lebih rendah.", at: { x: 120, y: 272 } },
];

export const FACE_LANDMARKS: Record<FaceView, FaceLandmarkDef[]> = { profile: PROFILE_LANDMARKS, frontal: FRONTAL_LANDMARKS };

/** Lines drawn over each photo, between landmarks that are placed. */
export const FACE_LINES: Record<FaceView, [string, string, string][]> = {
  profile: [
    ["Prn", "Pgs", "E-line"],
    ["Sn", "Pgs", "Sn–Pg'"],
    ["Cm", "Sn", ""],
    ["Sn", "Ls", ""],
    ["Gs", "Sn", ""],
    ["Li", "Sm", ""],
    ["Sm", "Pgs", ""],
  ],
  frontal: [
    ["ExR", "ExL", "Garis interkantal"],
    ["ChR", "ChL", "Garis komisura"],
  ],
};

/** +1 when the profile faces image-right: the nose tip lies ahead of subnasale and glabella. */
export function profileFacing(lm: Record<string, Pt | undefined>): number {
  const tip = lm.Prn ?? lm.Pgs ?? lm.Ls;
  const back = lm.Sn ?? lm.Gs ?? lm.Ns ?? lm.Tr ?? lm.Mes;
  if (!tip || !back || tip === back) return 1;
  return tip.x >= back.x ? 1 : -1;
}

/** Perpendicular distance of p from line a-b, positive when p lies in front of the line (toward the face). */
function ahead(lm: Record<string, Pt | undefined>, p: Pt, a: Pt, b: Pt): number {
  const foot = projectPoint(p, a, b);
  const d = dist(p, foot);
  return (p.x - foot.x) * profileFacing(lm) >= 0 ? d : -d;
}

/** Horizontal (patient right to left, i.e. image left to right) and vertical (downward) axes of a frontal photo. */
export function frontalAxes(lm: Record<string, Pt | undefined>): { h: Pt; v: Pt; mid: Pt | null } {
  const pair: [Pt, Pt] | null = lm.ExR && lm.ExL ? [lm.ExR, lm.ExL] : lm.EnR && lm.EnL ? [lm.EnR, lm.EnL] : null;
  const h = pair ? unit(sub(pair[1], pair[0])) : { x: 1, y: 0 };
  const v = { x: -h.y, y: h.x };
  const inner: [Pt, Pt] | null = lm.EnR && lm.EnL ? [lm.EnR, lm.EnL] : pair;
  const mid = inner ? { x: (inner[0].x + inner[1].x) / 2, y: (inner[0].y + inner[1].y) / 2 } : null;
  return { h, v, mid };
}

const mm = (ctx: CephContext, px: number) => (ctx.mmPerPx == null ? null : px * ctx.mmPerPx);
const fixed = (mean: number, sd: number) => () => ({ mean, sd });
const DEG = 180 / Math.PI;

/** vertical extent between two points along the facial vertical axis */
const span = (lm: Record<string, Pt | undefined>, a: Pt, b: Pt) => Math.abs(dot(sub(b, a), frontalAxes(lm).v));

/** horizontal offset of p from the facial midline; positive is toward the patient's left */
const offset = (lm: Record<string, Pt | undefined>, p: Pt) => {
  const { h, mid } = frontalAxes(lm);
  return mid ? dot(sub(p, mid), h) : null;
};

export const PROFILE_MEASURES: MeasureDef[] = [
  {
    id: "F-NLA", label: "Sudut nasolabial (Cm–Sn–Ls)", group: "Face profile", unit: "°", requires: ["Cm", "Sn", "Ls"], norm: fixed(102, 8),
    compute: ({ lm }) => angleAt(lm.Cm!, lm.Sn!, lm.Ls!),
    low: "Sudut nasolabial tajam: bibir atas protrusif atau ujung hidung turun", high: "Sudut nasolabial tumpul: bibir atas retrusif; hati-hati retraksi insisif atas",
    note: "Rentang klinis 90–110°. Dipengaruhi bentuk hidung, bukan hanya posisi gigi.",
  },
  {
    id: "F-Convexity", label: "Konveksitas wajah (G'–Sn–Pg')", group: "Face profile", unit: "°", requires: ["Gs", "Sn", "Pgs"], norm: fixed(12, 4),
    compute: ({ lm }) => {
      const a = 180 - angleAt(lm.Gs!, lm.Sn!, lm.Pgs!);
      return ahead(lm, lm.Sn!, lm.Gs!, lm.Pgs!) >= 0 ? a : -a;
    },
    low: "Profil lurus sampai cekung, sesuai pola Kelas III", high: "Profil cembung, sesuai pola Kelas II",
  },
  {
    id: "F-Mentolabial", label: "Sudut mentolabial (Li–Sm–Pg')", group: "Face profile", unit: "°", requires: ["Li", "Sm", "Pgs"], norm: fixed(122, 11),
    compute: ({ lm }) => angleAt(lm.Li!, lm.Sm!, lm.Pgs!),
    low: "Sulkus mentolabial dalam: bibir bawah terlipat ke luar, sering pada Kelas II atau overbite dalam", high: "Sulkus mentolabial dangkal: otot mentalis tegang atau bibir bawah retrusif",
    note: "Norma bervariasi antar penulis (sekitar 110–130°).",
  },
  {
    id: "F-MidLow", label: "Rasio sepertiga tengah : bawah (G'–Sn : Sn–Me')", group: "Face profile", unit: "%", requires: ["Gs", "Sn", "Mes"], norm: fixed(100, 10),
    compute: ({ lm }) => (dist(lm.Gs!, lm.Sn!) / dist(lm.Sn!, lm.Mes!)) * 100,
    low: "Sepertiga bawah lebih panjang dari tengah (wajah bawah panjang)", high: "Sepertiga bawah lebih pendek dari tengah (wajah bawah pendek)",
    note: "100% berarti tinggi sepertiga tengah sama dengan sepertiga bawah.",
  },
  {
    id: "F-LowerLip", label: "Proporsi bibir atas (Sn–Stm / Sn–Me')", group: "Face profile", unit: "%", requires: ["Sn", "Stm", "Mes"], norm: fixed(33, 3),
    compute: ({ lm }) => (dist(lm.Sn!, lm.Stm!) / dist(lm.Sn!, lm.Mes!)) * 100,
    low: "Bibir atas pendek relatif terhadap sepertiga bawah", high: "Bibir atas panjang relatif terhadap sepertiga bawah",
    note: "Idealnya Sn–Stm : Stm–Me' = 1 : 2.",
  },
  {
    id: "F-UL-E", label: "Bibir atas ke E-line (foto)", group: "Face profile", unit: "mm", requires: ["Prn", "Pgs", "Ls"], norm: fixed(-4, 2),
    compute: (ctx) => mm(ctx, ahead(ctx.lm, ctx.lm.Ls!, ctx.lm.Prn!, ctx.lm.Pgs!)),
    low: "Bibir atas retrusif terhadap E-line", high: "Bibir atas protrusif terhadap E-line",
    note: "Ricketts. Negatif berarti di belakang garis. Orang Asia cenderung lebih protrusif.",
  },
  {
    id: "F-LL-E", label: "Bibir bawah ke E-line (foto)", group: "Face profile", unit: "mm", requires: ["Prn", "Pgs", "Li"], norm: fixed(-2, 2),
    compute: (ctx) => mm(ctx, ahead(ctx.lm, ctx.lm.Li!, ctx.lm.Prn!, ctx.lm.Pgs!)),
    low: "Bibir bawah retrusif terhadap E-line", high: "Bibir bawah protrusif terhadap E-line",
  },
  {
    id: "F-UL-SnPg", label: "Bibir atas ke Sn–Pg' (Burstone)", group: "Face profile", unit: "mm", requires: ["Sn", "Pgs", "Ls"], norm: fixed(3.5, 1.4),
    compute: (ctx) => mm(ctx, ahead(ctx.lm, ctx.lm.Ls!, ctx.lm.Sn!, ctx.lm.Pgs!)),
    low: "Bibir atas retrusif", high: "Bibir atas protrusif",
  },
  {
    id: "F-LL-SnPg", label: "Bibir bawah ke Sn–Pg' (Burstone)", group: "Face profile", unit: "mm", requires: ["Sn", "Pgs", "Li"], norm: fixed(2.2, 1.6),
    compute: (ctx) => mm(ctx, ahead(ctx.lm, ctx.lm.Li!, ctx.lm.Sn!, ctx.lm.Pgs!)),
    low: "Bibir bawah retrusif", high: "Bibir bawah protrusif",
  },
];

export const FRONTAL_MEASURES: MeasureDef[] = [
  {
    id: "F-Upper3", label: "Sepertiga atas (Tr–G)", group: "Face frontal", unit: "%", requires: ["Tr", "G", "Sn", "Mes"], norm: fixed(33.3, 3),
    compute: ({ lm }) => (span(lm, lm.Tr!, lm.G!) / span(lm, lm.Tr!, lm.Mes!)) * 100,
    low: "Sepertiga atas pendek", high: "Sepertiga atas panjang",
    note: "Tergantung garis rambut; jarang menjadi dasar keputusan ortodonti.",
  },
  {
    id: "F-Mid3", label: "Sepertiga tengah (G–Sn)", group: "Face frontal", unit: "%", requires: ["Tr", "G", "Sn", "Mes"], norm: fixed(33.3, 3),
    compute: ({ lm }) => (span(lm, lm.G!, lm.Sn!) / span(lm, lm.Tr!, lm.Mes!)) * 100,
    low: "Sepertiga tengah pendek", high: "Sepertiga tengah panjang",
  },
  {
    id: "F-Low3", label: "Sepertiga bawah (Sn–Me')", group: "Face frontal", unit: "%", requires: ["Tr", "G", "Sn", "Mes"], norm: fixed(33.3, 3),
    compute: ({ lm }) => (span(lm, lm.Sn!, lm.Mes!) / span(lm, lm.Tr!, lm.Mes!)) * 100,
    low: "Sepertiga bawah pendek, sesuai pola hipodivergen", high: "Sepertiga bawah panjang, sesuai pola hiperdivergen",
  },
  {
    id: "F-MidLowF", label: "Rasio sepertiga tengah : bawah (G–Sn : Sn–Me')", group: "Face frontal", unit: "%", requires: ["G", "Sn", "Mes"], norm: fixed(100, 10),
    compute: ({ lm }) => (span(lm, lm.G!, lm.Sn!) / span(lm, lm.Sn!, lm.Mes!)) * 100,
    low: "Sepertiga bawah lebih panjang dari tengah", high: "Sepertiga bawah lebih pendek dari tengah",
    note: "Dipakai bila garis rambut tidak dapat ditentukan.",
  },
  {
    id: "F-UpperLipF", label: "Proporsi bibir atas (Sn–Stm / Sn–Me')", group: "Face frontal", unit: "%", requires: ["Sn", "Stm", "Mes"], norm: fixed(33, 3),
    compute: ({ lm }) => (span(lm, lm.Sn!, lm.Stm!) / span(lm, lm.Sn!, lm.Mes!)) * 100,
    low: "Bibir atas pendek (sering menampakkan gusi saat senyum)", high: "Bibir atas panjang",
  },
  {
    id: "F-Fifths", label: "Lebar interkantal / lebar mata", group: "Face frontal", unit: "%", requires: ["ExR", "EnR", "EnL", "ExL"], norm: fixed(100, 10),
    compute: ({ lm }) => (dist(lm.EnR!, lm.EnL!) / ((dist(lm.ExR!, lm.EnR!) + dist(lm.ExL!, lm.EnL!)) / 2)) * 100,
    low: "Jarak antar mata sempit", high: "Jarak antar mata lebar",
    note: "Aturan seperlima wajah: jarak antar mata sama dengan lebar satu mata. Pada populasi Asia jarak antar mata wajar sedikit lebih lebar.",
  },
  {
    id: "F-Alar", label: "Lebar alar / lebar interkantal", group: "Face frontal", unit: "%", requires: ["AlR", "AlL", "EnR", "EnL"], norm: fixed(100, 10),
    compute: ({ lm }) => (dist(lm.AlR!, lm.AlL!) / dist(lm.EnR!, lm.EnL!)) * 100,
    low: "Hidung sempit", high: "Hidung lebar",
    note: "Pada populasi Asia dan Afrika lebar alar wajar melebihi lebar interkantal.",
  },
  {
    id: "F-Chin", label: "Deviasi dagu dari garis tengah", group: "Face frontal", unit: "mm", requires: ["EnR", "EnL", "Mes"], norm: fixed(0, 2),
    compute: (ctx) => {
      const o = offset(ctx.lm, ctx.lm.Mes!);
      return o == null ? null : mm(ctx, o);
    },
    low: "Dagu bergeser ke kanan pasien", high: "Dagu bergeser ke kiri pasien",
    note: "Positif ke kiri pasien. Garis tengah tegak lurus garis mata, melalui titik tengah kedua endocanthion.",
  },
  {
    id: "F-UDM", label: "Deviasi garis tengah gigi atas", group: "Face frontal", unit: "mm", requires: ["EnR", "EnL", "UDM"], norm: fixed(0, 1),
    compute: (ctx) => {
      const o = offset(ctx.lm, ctx.lm.UDM!);
      return o == null ? null : mm(ctx, o);
    },
    low: "Garis tengah gigi atas bergeser ke kanan pasien", high: "Garis tengah gigi atas bergeser ke kiri pasien",
    note: "Positif ke kiri pasien. Deviasi sampai 2 mm umumnya tidak terlihat oleh orang awam.",
  },
  {
    id: "F-Cant", label: "Kemiringan garis komisura terhadap garis mata", group: "Face frontal", unit: "°", requires: ["ExR", "ExL", "ChR", "ChL"], norm: fixed(0, 2),
    compute: ({ lm }) => {
      const e = sub(lm.ExL!, lm.ExR!);
      const c = sub(lm.ChL!, lm.ChR!);
      return (Math.atan2(c.y, c.x) - Math.atan2(e.y, e.x)) * DEG;
    },
    low: "Sudut mulut kanan pasien lebih rendah (cant)", high: "Sudut mulut kiri pasien lebih rendah (cant)",
    note: "Kemiringan bidang oklusal sering tampak sebagai kemiringan garis komisura.",
  },
];

export const FACE_MEASURES: Record<FaceView, MeasureDef[]> = { profile: PROFILE_MEASURES, frontal: FRONTAL_MEASURES };

/** Millimetres per pixel of a face photo, and where it came from. */
export function faceScale(photo: FacePhoto, view: FaceView): { mmPerPx: number; source: "ruler" | "estimate" } | null {
  const c = photo.calibration;
  if (c.p1 && c.p2 && c.mm && c.mm > 0) {
    const px = dist(c.p1, c.p2);
    if (px > 0) return { mmPerPx: c.mm / px, source: "ruler" };
  }
  const { EnR, EnL } = photo.landmarks;
  if (view === "frontal" && photo.estimateScale && EnR && EnL) {
    const px = dist(EnR, EnL);
    if (px > 0) return { mmPerPx: INTERCANTHAL_MM / px, source: "estimate" };
  }
  return null;
}

export function faceOf(v: Visit): FaceTracing {
  return v.face ?? emptyFace();
}

export function evaluateFace(visit: Visit, view: FaceView, sex: CephContext["sex"], ageYears: number | null): MeasureResult[] {
  const photo = faceOf(visit)[view];
  const ctx: CephContext = { lm: photo.landmarks, mmPerPx: faceScale(photo, view)?.mmPerPx ?? null, sex, ageYears, notVisible: photo.notVisible };
  return evaluate(ctx, {}, FACE_MEASURES[view]);
}
