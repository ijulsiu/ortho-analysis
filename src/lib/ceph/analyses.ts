import {
  type Pt,
  angleAt,
  angleBetween,
  dist,
  dot,
  lineAngle,
  projectPoint,
  projectScalar,
  sub,
  unit,
} from "../geometry";

export type Sex = "female" | "male";
export type Landmarks = Record<string, Pt | undefined>;

export interface CephContext {
  lm: Landmarks;
  /** millimetres per image pixel after calibration and magnification correction; null when not calibrated */
  mmPerPx: number | null;
  sex: Sex;
  ageYears: number | null;
  /** landmarks marked as not visible on the image */
  notVisible?: string[];
}

export interface Norm {
  mean: number;
  sd: number;
}

export type AnalysisGroup = "Steiner" | "Eastman" | "Downs" | "Tweed" | "McNamara" | "Wits" | "Jarabak / vertical" | "Dental" | "Soft tissue" | "Face profile" | "Face frontal";

export const GROUP_LABEL: Record<AnalysisGroup, string> = {
  Steiner: "Steiner",
  Eastman: "Eastman",
  Downs: "Downs",
  Tweed: "Tweed",
  McNamara: "McNamara",
  Wits: "Wits",
  "Jarabak / vertical": "Jarabak / vertikal",
  Dental: "Dental",
  "Soft tissue": "Jaringan lunak",
  "Face profile": "Foto profil",
  "Face frontal": "Foto frontal",
};

export interface MeasureDef {
  id: string;
  label: string;
  group: AnalysisGroup;
  unit: "°" | "mm" | "%";
  requires: string[];
  /** null when the measurement has no population norm (descriptive only) */
  norm: (ctx: CephContext) => Norm | null;
  compute: (ctx: CephContext) => number | null;
  low: string;
  high: string;
  note?: string;
}

const fixed = (mean: number, sd: number) => () => ({ mean, sd });

/** +1 when the patient faces image-right (N is to the right of S), -1 otherwise. */
export function facing(lm: Landmarks): number {
  if (!lm.S || !lm.N) return 1;
  return lm.N.x >= lm.S.x ? 1 : -1;
}

/** Perpendicular distance of p from line a-b, positive when p lies anterior to the line. */
export function anteriorDistance(lm: Landmarks, p: Pt, a: Pt, b: Pt): number {
  const foot = projectPoint(p, a, b);
  const d = dist(p, foot);
  return (p.x - foot.x) * facing(lm) >= 0 ? d : -d;
}

/** Unit vector pointing anteriorly along Frankfort horizontal. */
function fhAnterior(lm: Landmarks): Pt {
  return unit(sub(lm.Or!, lm.Po!));
}

const mm = (ctx: CephContext, px: number) => (ctx.mmPerPx == null ? null : px * ctx.mmPerPx);

/** McNamara composite norms: Co-A (effective midface length) predicts Co-Gn and LAFH. */
const MCNAMARA_TABLE: { coA: number; coGn: number; lafh: number }[] = [
  { coA: 80, coGn: 98.5, lafh: 57.5 },
  { coA: 85, coGn: 106.5, lafh: 61 },
  { coA: 90, coGn: 114.5, lafh: 63.5 },
  { coA: 95, coGn: 123.5, lafh: 68 },
  { coA: 100, coGn: 131.5, lafh: 72 },
];

export function mcnamaraExpected(coA: number): { coGn: number; lafh: number } {
  const t = MCNAMARA_TABLE;
  if (coA <= t[0].coA) {
    const k = (t[1].coGn - t[0].coGn) / 5;
    const kl = (t[1].lafh - t[0].lafh) / 5;
    return { coGn: t[0].coGn - (t[0].coA - coA) * k, lafh: t[0].lafh - (t[0].coA - coA) * kl };
  }
  for (let i = 1; i < t.length; i++) {
    if (coA <= t[i].coA) {
      const f = (coA - t[i - 1].coA) / (t[i].coA - t[i - 1].coA);
      return {
        coGn: t[i - 1].coGn + f * (t[i].coGn - t[i - 1].coGn),
        lafh: t[i - 1].lafh + f * (t[i].lafh - t[i - 1].lafh),
      };
    }
  }
  const last = t[t.length - 1];
  const prev = t[t.length - 2];
  const f = (coA - last.coA) / 5;
  return { coGn: last.coGn + f * (last.coGn - prev.coGn), lafh: last.lafh + f * (last.lafh - prev.lafh) };
}

function coA(ctx: CephContext) {
  const { lm } = ctx;
  return lm.Co && lm.A ? mm(ctx, dist(lm.Co, lm.A)) : null;
}

/** Eastman correction of ANB for the SNA reading; valid only when SN to maxillary plane is 5-11 degrees. */
export function eastmanAnb({ lm }: CephContext): number | null {
  const snpp = lineAngle(lm.S!, lm.N!, lm.ANS!, lm.PNS!);
  if (snpp < 5 || snpp > 11) return null;
  const sna = angleAt(lm.S!, lm.N!, lm.A!);
  const anb = sna - angleAt(lm.S!, lm.N!, lm.B!);
  return anb - 0.5 * (sna - 81);
}

export const MEASURES: MeasureDef[] = [
  // Steiner
  {
    id: "SNA", label: "SNA", group: "Steiner", unit: "°", requires: ["S", "N", "A"], norm: fixed(82, 2),
    compute: ({ lm }) => angleAt(lm.S!, lm.N!, lm.A!),
    low: "Maksila retrusif terhadap basis kranii", high: "Maksila protrusif terhadap basis kranii",
  },
  {
    id: "SNB", label: "SNB", group: "Steiner", unit: "°", requires: ["S", "N", "B"], norm: fixed(80, 2),
    compute: ({ lm }) => angleAt(lm.S!, lm.N!, lm.B!),
    low: "Mandibula retrusif terhadap basis kranii", high: "Mandibula protrusif terhadap basis kranii",
  },
  {
    id: "ANB", label: "ANB", group: "Steiner", unit: "°", requires: ["S", "N", "A", "B"], norm: fixed(2, 2),
    compute: ({ lm }) => angleAt(lm.S!, lm.N!, lm.A!) - angleAt(lm.S!, lm.N!, lm.B!),
    low: "Kecenderungan skeletal Kelas III", high: "Kecenderungan skeletal Kelas II",
  },
  {
    id: "SN-GoGn", label: "SN–GoGn", group: "Steiner", unit: "°", requires: ["S", "N", "Go", "Gn"], norm: fixed(32, 5),
    compute: ({ lm }) => lineAngle(lm.S!, lm.N!, lm.Go!, lm.Gn!),
    low: "Bidang mandibula landai (hipodivergen)", high: "Bidang mandibula curam (hiperdivergen)",
  },
  {
    id: "SN-OP", label: "SN–Bidang oklusal", group: "Steiner", unit: "°", requires: ["S", "N", "OPm", "OPp"], norm: fixed(14, 4),
    compute: ({ lm }) => lineAngle(lm.S!, lm.N!, lm.OPm!, lm.OPp!),
    low: "Bidang oklusal datar", high: "Bidang oklusal curam",
  },
  {
    id: "U1-NA-deg", label: "U1–NA (sudut)", group: "Steiner", unit: "°", requires: ["N", "A", "UIT", "UIA"], norm: fixed(22, 5),
    compute: ({ lm }) => lineAngle(lm.N!, lm.A!, lm.UIA!, lm.UIT!),
    low: "Insisif atas retroklinasi", high: "Insisif atas proklinasi",
  },
  {
    id: "U1-NA-mm", label: "U1–NA (jarak)", group: "Steiner", unit: "mm", requires: ["N", "A", "UIT"], norm: fixed(4, 2),
    compute: (ctx) => mm(ctx, anteriorDistance(ctx.lm, ctx.lm.UIT!, ctx.lm.N!, ctx.lm.A!)),
    low: "Insisif atas retrusif", high: "Insisif atas protrusif",
  },
  {
    id: "L1-NB-deg", label: "L1–NB (sudut)", group: "Steiner", unit: "°", requires: ["N", "B", "LIT", "LIA"], norm: fixed(25, 5),
    compute: ({ lm }) => lineAngle(lm.N!, lm.B!, lm.LIA!, lm.LIT!),
    low: "Insisif bawah retroklinasi", high: "Insisif bawah proklinasi",
  },
  {
    id: "L1-NB-mm", label: "L1–NB (jarak)", group: "Steiner", unit: "mm", requires: ["N", "B", "LIT"], norm: fixed(4, 2),
    compute: (ctx) => mm(ctx, anteriorDistance(ctx.lm, ctx.lm.LIT!, ctx.lm.N!, ctx.lm.B!)),
    low: "Insisif bawah retrusif", high: "Insisif bawah protrusif",
  },
  {
    id: "Pog-NB", label: "Pog–NB (Holdaway)", group: "Steiner", unit: "mm", requires: ["N", "B", "Pog"], norm: () => null,
    compute: (ctx) => mm(ctx, anteriorDistance(ctx.lm, ctx.lm.Pog!, ctx.lm.N!, ctx.lm.B!)),
    low: "", high: "", note: "Rasio Holdaway: idealnya L1–NB ≈ Pog–NB.",
  },
  {
    id: "Interincisal", label: "Sudut interinsisal", group: "Steiner", unit: "°", requires: ["UIT", "UIA", "LIT", "LIA"], norm: fixed(131, 6),
    compute: ({ lm }) => angleBetween(sub(lm.UIA!, lm.UIT!), sub(lm.LIA!, lm.LIT!)),
    low: "Insisif proklinasi (protrusi bimaksiler)", high: "Insisif tegak (kecenderungan gigitan dalam)",
  },
  // Downs
  {
    id: "FacialAngle", label: "Sudut fasial (FH–NPog)", group: "Downs", unit: "°", requires: ["Po", "Or", "N", "Pog"], norm: fixed(87.8, 3.6),
    compute: ({ lm }) => angleBetween(sub(lm.Po!, lm.Or!), sub(lm.Pog!, lm.N!)),
    low: "Dagu retrusif", high: "Dagu menonjol",
  },
  {
    id: "Convexity", label: "Sudut konveksitas (N-A-Pog)", group: "Downs", unit: "°", requires: ["N", "A", "Pog"], norm: fixed(0, 5.1),
    compute: ({ lm }) => {
      const a = 180 - angleAt(lm.N!, lm.A!, lm.Pog!);
      return anteriorDistance(lm, lm.A!, lm.N!, lm.Pog!) >= 0 ? a : -a;
    },
    low: "Profil skeletal cekung", high: "Profil skeletal cembung",
  },
  {
    id: "AB-plane", label: "Sudut bidang A-B", group: "Downs", unit: "°", requires: ["N", "Pog", "A", "B"], norm: fixed(-4.6, 3.7),
    compute: ({ lm }) => {
      const a = lineAngle(lm.A!, lm.B!, lm.N!, lm.Pog!);
      const dA = anteriorDistance(lm, lm.A!, lm.N!, lm.Pog!);
      const dB = anteriorDistance(lm, lm.B!, lm.N!, lm.Pog!);
      return dA > dB ? -a : a;
    },
    low: "Relasi basis apikal Kelas II", high: "Relasi basis apikal Kelas III",
  },
  {
    id: "Y-axis", label: "Sumbu Y (FH–SGn)", group: "Downs", unit: "°", requires: ["Po", "Or", "S", "Gn"], norm: fixed(59.4, 3.8),
    compute: ({ lm }) => angleBetween(sub(lm.Or!, lm.Po!), sub(lm.Gn!, lm.S!)),
    low: "Pola pertumbuhan horizontal", high: "Pola pertumbuhan vertikal",
  },
  {
    id: "FH-OP", label: "Kemiringan bidang oklusal (FH–OP)", group: "Downs", unit: "°", requires: ["Po", "Or", "OPm", "OPp"], norm: fixed(9.3, 3.8),
    compute: ({ lm }) => lineAngle(lm.Po!, lm.Or!, lm.OPm!, lm.OPp!),
    low: "Bidang oklusal datar", high: "Bidang oklusal curam",
  },
  {
    id: "U1-APog", label: "U1–APog", group: "Downs", unit: "mm", requires: ["A", "Pog", "UIT"], norm: fixed(2.7, 1.8),
    compute: (ctx) => mm(ctx, anteriorDistance(ctx.lm, ctx.lm.UIT!, ctx.lm.A!, ctx.lm.Pog!)),
    low: "Insisif atas retrusif", high: "Insisif atas protrusif",
  },
  // Eastman
  {
    id: "MMPA", label: "MMPA (bidang maksila–mandibula)", group: "Eastman", unit: "°", requires: ["ANS", "PNS", "Go", "Me"], norm: fixed(27, 5),
    compute: ({ lm }) => lineAngle(lm.ANS!, lm.PNS!, lm.Go!, lm.Me!),
    low: "Sudut rendah (hipodivergen)", high: "Sudut tinggi (hiperdivergen)",
  },
  {
    id: "ANB-corr", label: "ANB, koreksi Eastman", group: "Eastman", unit: "°", requires: ["S", "N", "A", "B", "ANS", "PNS"], norm: fixed(3, 2),
    compute: eastmanAnb,
    low: "Kecenderungan skeletal Kelas III", high: "Kecenderungan skeletal Kelas II",
    note: "ANB dikurangi 0,5° untuk tiap derajat SNA di atas 81° (ditambah 0,5° untuk tiap derajat di bawahnya). Hanya ditampilkan bila SN–bidang maksila 5–11°.",
  },
  // Tweed
  {
    id: "FMA", label: "FMA (FH–MP)", group: "Tweed", unit: "°", requires: ["Po", "Or", "Go", "Me"], norm: fixed(25, 4),
    compute: ({ lm }) => lineAngle(lm.Po!, lm.Or!, lm.Go!, lm.Me!),
    low: "Sudut rendah (hipodivergen)", high: "Sudut tinggi (hiperdivergen)",
  },
  {
    id: "IMPA", label: "IMPA (L1–MP)", group: "Tweed", unit: "°", requires: ["Go", "Me", "LIT", "LIA"], norm: fixed(90, 5),
    compute: ({ lm }) => angleBetween(sub(lm.LIT!, lm.LIA!), sub(lm.Go!, lm.Me!)),
    low: "Insisif bawah retroklinasi", high: "Insisif bawah proklinasi",
  },
  {
    id: "FMIA", label: "FMIA (L1–FH)", group: "Tweed", unit: "°", requires: ["Po", "Or", "Go", "Me", "LIT", "LIA"], norm: fixed(65, 5),
    compute: ({ lm }) =>
      180 - lineAngle(lm.Po!, lm.Or!, lm.Go!, lm.Me!) - angleBetween(sub(lm.LIT!, lm.LIA!), sub(lm.Go!, lm.Me!)),
    low: "Insisif bawah proklinasi terhadap FH", high: "Insisif bawah tegak terhadap FH",
  },
  // Dental (additional)
  {
    id: "U1-SN", label: "U1–SN", group: "Dental", unit: "°", requires: ["S", "N", "UIT", "UIA"], norm: fixed(103, 6),
    compute: ({ lm }) => angleBetween(sub(lm.UIT!, lm.UIA!), sub(lm.S!, lm.N!)),
    low: "Insisif atas retroklinasi", high: "Insisif atas proklinasi",
  },
  {
    id: "U1-PP", label: "U1–Bidang palatal", group: "Dental", unit: "°", requires: ["ANS", "PNS", "UIT", "UIA"], norm: fixed(110, 5),
    compute: ({ lm }) => angleBetween(sub(lm.UIT!, lm.UIA!), sub(lm.PNS!, lm.ANS!)),
    low: "Insisif atas retroklinasi", high: "Insisif atas proklinasi",
  },
  {
    id: "Molar-OP", label: "Relasi molar pada sefalogram (U6–L6 sepanjang OP)", group: "Dental", unit: "mm", requires: ["U6", "L6", "OPm", "OPp"], norm: fixed(-2.5, 1.5),
    compute: (ctx) => {
      const { lm } = ctx;
      return mm(ctx, projectScalar(lm.U6!, lm.OPm!, lm.OPp!) - projectScalar(lm.L6!, lm.OPm!, lm.OPp!));
    },
    low: "Molar atas di distal molar bawah (kecenderungan molar Kelas III)", high: "Molar atas di mesial molar bawah (kecenderungan molar Kelas II)",
    note: "Kelas I: tonjol mesiobukal atas sekitar 2–3 mm di distal tonjol mesiobukal bawah. Konfirmasi secara klinis.",
  },
  // McNamara
  {
    id: "A-Nperp", label: "A ke N-perpendikular", group: "McNamara", unit: "mm", requires: ["Po", "Or", "N", "A"], norm: fixed(1, 2),
    compute: (ctx) => mm(ctx, dot(sub(ctx.lm.A!, ctx.lm.N!), fhAnterior(ctx.lm))),
    low: "Maksila retrusif", high: "Maksila protrusif",
  },
  {
    id: "Pog-Nperp", label: "Pog ke N-perpendikular", group: "McNamara", unit: "mm", requires: ["Po", "Or", "N", "Pog"],
    // McNamara 1984: mixed dentition -8 to -6 mm, adult female -4 to 0 mm, adult male -2 to +2 mm
    norm: (ctx) => (ctx.ageYears != null && ctx.ageYears < 12 ? { mean: -7, sd: 2 } : ctx.sex === "male" ? { mean: 0, sd: 2 } : { mean: -2, sd: 2 }),
    compute: (ctx) => mm(ctx, dot(sub(ctx.lm.Pog!, ctx.lm.N!), fhAnterior(ctx.lm))),
    low: "Mandibula retrusif", high: "Mandibula protrusif",
  },
  {
    id: "Co-A", label: "Panjang midface efektif (Co–A)", group: "McNamara", unit: "mm", requires: ["Co", "A"], norm: () => null,
    compute: coA, low: "", high: "", note: "Nilai acuan untuk norma panjang mandibula dan LAFH di bawah.",
  },
  {
    id: "Co-Gn", label: "Panjang mandibula efektif (Co–Gn)", group: "McNamara", unit: "mm", requires: ["Co", "Gn", "A"],
    norm: (ctx) => {
      const ca = coA(ctx);
      return ca == null ? null : { mean: mcnamaraExpected(ca).coGn, sd: 3 };
    },
    compute: (ctx) => (ctx.lm.Co && ctx.lm.Gn ? mm(ctx, dist(ctx.lm.Co, ctx.lm.Gn)) : null),
    low: "Mandibula pendek dibanding midface", high: "Mandibula panjang dibanding midface",
    note: "Norma adalah nilai McNamara yang diharapkan untuk Co–A pasien ini.",
  },
  {
    id: "MMdiff", label: "Selisih maksilomandibular", group: "McNamara", unit: "mm", requires: ["Co", "Gn", "A"],
    norm: (ctx) => {
      const ca = coA(ctx);
      return ca == null ? null : { mean: mcnamaraExpected(ca).coGn - ca, sd: 3 };
    },
    compute: (ctx) => {
      const { lm } = ctx;
      return mm(ctx, dist(lm.Co!, lm.Gn!) - dist(lm.Co!, lm.A!));
    },
    low: "Selisih kecil (kecenderungan Kelas II)", high: "Selisih besar (kecenderungan Kelas III)",
  },
  {
    id: "LAFH", label: "Tinggi wajah anterior bawah (ANS–Me)", group: "McNamara", unit: "mm", requires: ["ANS", "Me", "Co", "A"],
    norm: (ctx) => {
      const ca = coA(ctx);
      return ca == null ? null : { mean: mcnamaraExpected(ca).lafh, sd: 3 };
    },
    compute: (ctx) => mm(ctx, dist(ctx.lm.ANS!, ctx.lm.Me!)),
    low: "Wajah bawah pendek", high: "Wajah bawah panjang",
  },
  {
    id: "U1-Avert", label: "U1 ke A-vertikal", group: "McNamara", unit: "mm", requires: ["Po", "Or", "A", "UIT"], norm: fixed(5, 1),
    compute: (ctx) => mm(ctx, dot(sub(ctx.lm.UIT!, ctx.lm.A!), fhAnterior(ctx.lm))),
    low: "Insisif atas retrusif", high: "Insisif atas protrusif",
  },
  {
    id: "L1-APog", label: "L1 ke APog", group: "McNamara", unit: "mm", requires: ["A", "Pog", "LIT"], norm: fixed(2, 1.5),
    compute: (ctx) => mm(ctx, anteriorDistance(ctx.lm, ctx.lm.LIT!, ctx.lm.A!, ctx.lm.Pog!)),
    low: "Insisif bawah retrusif", high: "Insisif bawah protrusif",
  },
  // Wits
  {
    id: "Wits", label: "Analisis Wits (AO–BO)", group: "Wits", unit: "mm", requires: ["A", "B", "OPm", "OPp"],
    norm: (ctx) => (ctx.sex === "male" ? { mean: -1, sd: 2 } : { mean: 0, sd: 2 }),
    compute: (ctx) => {
      const { lm } = ctx;
      return mm(ctx, projectScalar(lm.A!, lm.OPm!, lm.OPp!) - projectScalar(lm.B!, lm.OPm!, lm.OPp!));
    },
    low: "Relasi rahang skeletal Kelas III", high: "Relasi rahang skeletal Kelas II",
  },
  // Jarabak / vertical
  {
    id: "SN-FH", label: "SN–FH", group: "Jarabak / vertical", unit: "°", requires: ["S", "N", "Po", "Or"], norm: fixed(7, 3),
    compute: ({ lm }) => lineAngle(lm.S!, lm.N!, lm.Po!, lm.Or!),
    low: "SN datar: sudut berbasis SN terbaca rendah", high: "SN curam: sudut berbasis SN terbaca tinggi",
    note: "Bila di luar norma, percayai nilai berbasis FH dan Wits dibanding SNA/SNB/ANB.",
  },
  {
    id: "SN-PP", label: "SN–Bidang palatal", group: "Jarabak / vertical", unit: "°", requires: ["S", "N", "ANS", "PNS"], norm: fixed(8, 3),
    compute: ({ lm }) => lineAngle(lm.S!, lm.N!, lm.ANS!, lm.PNS!),
    low: "Bidang palatal berotasi berlawanan jarum jam", high: "Bidang palatal berotasi searah jarum jam",
  },
  {
    id: "Saddle", label: "Sudut sela (N-S-Ar)", group: "Jarabak / vertical", unit: "°", requires: ["N", "S", "Ar"], norm: fixed(123, 5),
    compute: ({ lm }) => angleAt(lm.N!, lm.S!, lm.Ar!),
    low: "Posisi fossa glenoidalis ke anterior", high: "Posisi fossa glenoidalis ke posterior",
  },
  {
    id: "Articular", label: "Sudut artikular (S-Ar-Go)", group: "Jarabak / vertical", unit: "°", requires: ["S", "Ar", "Go"], norm: fixed(143, 6),
    compute: ({ lm }) => angleAt(lm.S!, lm.Ar!, lm.Go!),
    low: "Posisi mandibula ke depan", high: "Posisi mandibula ke belakang",
  },
  {
    id: "Gonial", label: "Sudut gonial (Ar-Go-Me)", group: "Jarabak / vertical", unit: "°", requires: ["Ar", "Go", "Me"], norm: fixed(130, 7),
    compute: ({ lm }) => angleAt(lm.Ar!, lm.Go!, lm.Me!),
    low: "Bentuk mandibula horizontal", high: "Bentuk mandibula vertikal",
  },
  {
    id: "BjorkSum", label: "Jumlah Björk", group: "Jarabak / vertical", unit: "°", requires: ["N", "S", "Ar", "Go", "Me"], norm: fixed(396, 6),
    compute: ({ lm }) => angleAt(lm.N!, lm.S!, lm.Ar!) + angleAt(lm.S!, lm.Ar!, lm.Go!) + angleAt(lm.Ar!, lm.Go!, lm.Me!),
    low: "Pertumbuhan berlawanan jarum jam (horizontal)", high: "Pertumbuhan searah jarum jam (vertikal)",
  },
  {
    id: "Jarabak", label: "Rasio tinggi wajah (S-Go / N-Me)", group: "Jarabak / vertical", unit: "%", requires: ["S", "Go", "N", "Me"], norm: fixed(63.5, 2),
    compute: ({ lm }) => (dist(lm.S!, lm.Go!) / dist(lm.N!, lm.Me!)) * 100,
    low: "Hiperdivergen (wajah anterior panjang)", high: "Hipodivergen (wajah anterior pendek)",
  },
  {
    id: "LAFH%", label: "Proporsi wajah bawah (ANS-Me / N-Me)", group: "Jarabak / vertical", unit: "%", requires: ["N", "ANS", "Me"], norm: fixed(55, 2),
    compute: ({ lm }) => (dist(lm.ANS!, lm.Me!) / dist(lm.N!, lm.Me!)) * 100,
    low: "Wajah bawah pendek", high: "Wajah bawah panjang",
  },
  // Soft tissue
  {
    id: "UL-E", label: "Bibir atas ke E-line", group: "Soft tissue", unit: "mm", requires: ["Prn", "Pgs", "Ls"], norm: fixed(-4, 2),
    compute: (ctx) => mm(ctx, anteriorDistance(ctx.lm, ctx.lm.Ls!, ctx.lm.Prn!, ctx.lm.Pgs!)),
    low: "Bibir atas retrusif", high: "Bibir atas protrusif",
  },
  {
    id: "LL-E", label: "Bibir bawah ke E-line", group: "Soft tissue", unit: "mm", requires: ["Prn", "Pgs", "Li"], norm: fixed(-2, 2),
    compute: (ctx) => mm(ctx, anteriorDistance(ctx.lm, ctx.lm.Li!, ctx.lm.Prn!, ctx.lm.Pgs!)),
    low: "Bibir bawah retrusif", high: "Bibir bawah protrusif",
  },
  {
    id: "Nasolabial", label: "Sudut nasolabial", group: "Soft tissue", unit: "°", requires: ["Cm", "Sn", "Ls"], norm: fixed(102, 8),
    compute: ({ lm }) => angleAt(lm.Cm!, lm.Sn!, lm.Ls!),
    low: "Sudut nasolabial lancip (protrusi bibir): retraksi menguntungkan", high: "Sudut nasolabial tumpul: hindari retraksi bibir lebih lanjut",
  },
  {
    id: "SoftConvexity", label: "Konveksitas jaringan lunak (G'-Sn-Pog')", group: "Soft tissue", unit: "°", requires: ["Gs", "Sn", "Pgs"], norm: fixed(12, 4),
    compute: ({ lm }) => {
      const a = 180 - angleAt(lm.Gs!, lm.Sn!, lm.Pgs!);
      return anteriorDistance(lm, lm.Sn!, lm.Gs!, lm.Pgs!) >= 0 ? a : -a;
    },
    low: "Profil jaringan lunak lurus sampai cekung", high: "Profil jaringan lunak cembung",
  },
];

export const MEASURE_BY_ID: Record<string, MeasureDef> = Object.fromEntries(MEASURES.map((m) => [m.id, m]));

export type Severity = "normal" | "mild" | "marked";

export interface MeasureResult {
  def: MeasureDef;
  value: number | null;
  norm: Norm | null;
  /** (value - mean) / sd */
  z: number | null;
  severity: Severity | null;
  direction: "low" | "high" | null;
  missing: string[];
  /** required landmarks the clinician marked as not visible; the measurement is skipped */
  hidden: string[];
  needsCalibration: boolean;
}

export function evaluate(ctx: CephContext, overrides: Record<string, Norm> = {}, defs: MeasureDef[] = MEASURES): MeasureResult[] {
  return defs.map((def) => {
    const missing = def.requires.filter((id) => !ctx.lm[id]);
    const hidden = missing.filter((id) => ctx.notVisible?.includes(id));
    const needsCalibration = def.unit === "mm" && ctx.mmPerPx == null;
    let value: number | null = null;
    if (missing.length === 0 && !needsCalibration) {
      const v = def.compute(ctx);
      value = v != null && Number.isFinite(v) ? v : null;
    }
    const norm = overrides[def.id] ?? (missing.length === 0 ? def.norm(ctx) : null);
    let z: number | null = null;
    let severity: Severity | null = null;
    let direction: "low" | "high" | null = null;
    if (value != null && norm) {
      z = (value - norm.mean) / norm.sd;
      const az = Math.abs(z);
      severity = az <= 1 ? "normal" : az <= 2 ? "mild" : "marked";
      direction = severity === "normal" ? null : z < 0 ? "low" : "high";
    }
    return { def, value, norm, z, severity, direction, missing, hidden, needsCalibration };
  });
}

export function resultMap(results: MeasureResult[]): Record<string, number | null> {
  return Object.fromEntries(results.map((r) => [r.def.id, r.value]));
}
