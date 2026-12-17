import { useImageUrl } from "../hooks";
import type { Analysis } from "../lib/derive";
import type { Diagnosis } from "../lib/diagnosis";
import { boltonPlans, type ArchSpace } from "../lib/space";
import { toothNameEn } from "../lib/teeth";
import type { Patient, Visit } from "../lib/types";

export type Lang = "en" | "id";

const ID_QUADRANT: Record<number, string> = { 1: "kanan atas", 2: "kiri atas", 3: "kiri bawah", 4: "kanan bawah" };
const ID_TYPE: Record<number, string> = {
  1: "gigi seri tengah",
  2: "gigi seri samping",
  3: "gigi taring",
  4: "gigi geraham kecil pertama",
  5: "gigi geraham kecil kedua",
  6: "gigi geraham besar pertama",
  7: "gigi geraham besar kedua",
  8: "gigi geraham bungsu",
};

const tooth = (t: number, lang: Lang) => (lang === "id" ? `${ID_TYPE[t % 10]} ${ID_QUADRANT[Math.floor(t / 10)]} (${t})` : `${toothNameEn(t)} (${t})`);

const T = {
  en: {
    title: "Your orthodontic assessment",
    found: "What we found",
    plan: "What we recommend",
    expect: "What to expect",
    care: "Looking after your teeth during treatment",
    questions: "Questions",
    jaw: {
      I: "Your upper and lower jaws are in a balanced position, front to back.",
      II: "Your lower jaw sits further back than your upper jaw.",
      III: "Your lower jaw sits further forward than your upper jaw.",
    },
    vertical: {
      hyperdivergent: "The lower part of your face is longer than average. This affects how the teeth can be moved safely.",
      hypodivergent: "The lower part of your face is shorter than average, which often comes with a deep bite.",
      normodivergent: null as string | null,
    },
    overjet: (mm: number) =>
      mm > 4
        ? `Your upper front teeth sit ${mm.toFixed(0)} mm in front of the lower front teeth (2 to 3 mm is typical).`
        : mm < 0
          ? "Your lower front teeth bite in front of the upper front teeth (reverse bite)."
          : null,
    overbite: (mm: number) =>
      mm > 4
        ? `Your upper front teeth cover the lower ones by ${mm.toFixed(0)} mm, which is a deep bite.`
        : mm < 0
          ? "Your front teeth do not meet when you bite together (open bite)."
          : null,
    arch: (upper: boolean, s: ArchSpace) => {
      const where = upper ? "upper" : "lower";
      if (s.total == null) return null;
      if (s.total < -1) {
        const sev = { mild: "mild", moderate: "moderate", severe: "severe" }[s.severity as "mild" | "moderate" | "severe"] ?? "";
        return `Your ${where} teeth need about ${(-s.total).toFixed(0)} mm more room to line up straight (${sev} crowding).`;
      }
      if (s.total > 1) return `Your ${where} teeth have about ${s.total.toFixed(0)} mm of extra space (gaps).`;
      return `Your ${where} teeth have about the right amount of room.`;
    },
    lipsForward: "Your lips sit further forward than average.",
    lipsBack: "Your lips sit further back than average.",
    decision: {
      "non-extraction": "We recommend straightening your teeth without taking any teeth out.",
      extraction: "To make enough room, we recommend taking out these teeth:",
      borderline: "Your teeth can be treated either with or without taking teeth out. We will go through the advantages of each option with you. If teeth are taken out, the usual choice is:",
      "surgical opinion":
        "The difference between your jaws may be too large to correct with braces alone. We recommend seeing an oral and maxillofacial surgeon to compare braces alone with braces combined with jaw surgery.",
      "insufficient data": "We need a few more records before we can recommend a plan.",
    },
    ipr: "Very small amounts of enamel (less than half a millimetre) may be polished from between some teeth so they fit together well. This is painless and does not harm the teeth.",
    growing: "You are still growing. Starting treatment at the right time can use this growth to help correct the bite.",
    expectList: [
      "Braces or aligners are adjusted about every 4 to 8 weeks.",
      "Teeth often feel sore for a few days after each adjustment. Soft food and normal pain relief help.",
      "After treatment you will wear retainers to keep the teeth in place. Teeth can move again without them.",
      "Your orthodontist will tell you how long your treatment is expected to take.",
    ],
    careList: [
      "Brush after every meal, and clean between the teeth and around the braces with an interdental brush.",
      "Avoid hard and sticky food that can break the braces.",
      "Keep every appointment, and call us if anything breaks or hurts.",
      "Keep seeing your dentist for check-ups during treatment.",
    ],
    footer: "Your orthodontist prepared this summary from your records. Please ask about anything that is not clear at your next visit.",
    photos: "Your photos at the start",
    name: "Name",
    date: "Date",
  },
  id: {
    title: "Hasil pemeriksaan ortodonti Anda",
    found: "Hasil pemeriksaan",
    plan: "Rencana yang kami sarankan",
    expect: "Selama perawatan",
    care: "Merawat gigi selama perawatan",
    questions: "Pertanyaan",
    jaw: {
      I: "Posisi rahang atas dan rahang bawah Anda seimbang dari depan ke belakang.",
      II: "Rahang bawah Anda terletak lebih ke belakang dibanding rahang atas.",
      III: "Rahang bawah Anda terletak lebih ke depan dibanding rahang atas.",
    },
    vertical: {
      hyperdivergent: "Wajah bagian bawah Anda lebih panjang dari rata-rata. Hal ini memengaruhi cara gigi digerakkan dengan aman.",
      hypodivergent: "Wajah bagian bawah Anda lebih pendek dari rata-rata, biasanya disertai gigitan dalam.",
      normodivergent: null as string | null,
    },
    overjet: (mm: number) =>
      mm > 4
        ? `Gigi depan atas Anda berada ${mm.toFixed(0)} mm di depan gigi depan bawah (normalnya 2 sampai 3 mm).`
        : mm < 0
          ? "Gigi depan bawah Anda menggigit di depan gigi depan atas (gigitan terbalik)."
          : null,
    overbite: (mm: number) =>
      mm > 4
        ? `Gigi depan atas menutupi gigi depan bawah sebanyak ${mm.toFixed(0)} mm (gigitan dalam).`
        : mm < 0
          ? "Gigi depan Anda tidak bertemu saat menggigit (gigitan terbuka)."
          : null,
    arch: (upper: boolean, s: ArchSpace) => {
      const where = upper ? "atas" : "bawah";
      if (s.total == null) return null;
      if (s.total < -1) {
        const sev = { mild: "ringan", moderate: "sedang", severe: "berat" }[s.severity as "mild" | "moderate" | "severe"] ?? "";
        return `Gigi ${where} Anda kekurangan ruang sekitar ${(-s.total).toFixed(0)} mm agar bisa tersusun rapi (gigi berjejal ${sev}).`;
      }
      if (s.total > 1) return `Gigi ${where} Anda memiliki kelebihan ruang sekitar ${s.total.toFixed(0)} mm (ada celah).`;
      return `Ruang untuk gigi ${where} Anda sudah cukup.`;
    },
    lipsForward: "Bibir Anda lebih maju dari rata-rata.",
    lipsBack: "Bibir Anda lebih mundur dari rata-rata.",
    decision: {
      "non-extraction": "Kami menyarankan perawatan untuk merapikan gigi tanpa pencabutan.",
      extraction: "Agar ruangnya cukup, kami menyarankan pencabutan gigi berikut:",
      borderline: "Gigi Anda dapat dirawat dengan atau tanpa pencabutan. Kami akan menjelaskan kelebihan masing-masing pilihan. Bila dilakukan pencabutan, pilihan yang biasa adalah:",
      "surgical opinion":
        "Perbedaan posisi rahang Anda mungkin terlalu besar untuk dikoreksi hanya dengan kawat gigi. Kami menyarankan konsultasi ke dokter gigi spesialis bedah mulut untuk membandingkan perawatan kawat gigi saja dengan kawat gigi disertai operasi rahang.",
      "insufficient data": "Kami memerlukan beberapa data pemeriksaan lagi sebelum dapat menyarankan rencana perawatan.",
    },
    ipr: "Sedikit email gigi (kurang dari setengah milimeter) mungkin akan dikikis di antara beberapa gigi agar gigi dapat tersusun pas. Tindakan ini tidak sakit dan tidak merusak gigi.",
    growing: "Anda masih dalam masa pertumbuhan. Memulai perawatan pada waktu yang tepat dapat memanfaatkan pertumbuhan ini untuk membantu memperbaiki gigitan.",
    expectList: [
      "Kawat gigi atau aligner disesuaikan kira-kira setiap 4 sampai 8 minggu.",
      "Gigi biasanya terasa ngilu selama beberapa hari setelah kontrol. Makanan lunak dan obat pereda nyeri biasa dapat membantu.",
      "Setelah perawatan selesai, Anda akan memakai retainer agar gigi tetap di tempatnya. Tanpa retainer, gigi dapat bergeser kembali.",
      "Dokter gigi ortodontis Anda akan menjelaskan perkiraan lama perawatan.",
    ],
    careList: [
      "Sikat gigi setiap selesai makan, dan bersihkan sela gigi serta sekitar kawat dengan sikat interdental.",
      "Hindari makanan keras dan lengket yang dapat merusak kawat gigi.",
      "Datang ke setiap jadwal kontrol, dan hubungi kami bila ada bagian yang lepas atau terasa sakit.",
      "Tetap periksa ke dokter gigi umum secara rutin selama perawatan.",
    ],
    footer: "Ringkasan ini disusun oleh dokter gigi ortodontis Anda berdasarkan data pemeriksaan. Silakan tanyakan hal yang kurang jelas pada kunjungan berikutnya.",
    photos: "Foto Anda sebelum perawatan",
    name: "Nama",
    date: "Tanggal",
  },
};

function Photo({ id, alt }: { id?: string; alt: string }) {
  const url = useImageUrl(id);
  return url ? <img src={url} alt={alt} style={{ width: "100%", maxHeight: 220, objectFit: "contain", borderRadius: 6, background: "var(--bg)" }} /> : null;
}

export function PatientSummary({ patient, visit, a, d, lang }: { patient: Patient; visit: Visit; a: Analysis; d: Diagnosis; lang: Lang }) {
  const t = T[lang];
  const found: string[] = [];
  if (d.skeletalClass) found.push(t.jaw[d.skeletalClass]);
  if (d.verticalPattern && t.vertical[d.verticalPattern]) found.push(t.vertical[d.verticalPattern]!);
  const c = visit.clinical;
  if (c.overjet != null) { const s = t.overjet(c.overjet); if (s) found.push(s); }
  if (c.overbite != null) { const s = t.overbite(c.overbite); if (s) found.push(s); }
  for (const [upper, s] of [[true, a.upper], [false, a.lower]] as const) {
    const line = t.arch(upper, s);
    if (line) found.push(line);
  }
  const lip = ["UL-E", "LL-E"].map((id) => a.ceph.find((r) => r.def.id === id)).filter((r) => r && r.severity && r.severity !== "normal");
  if (lip.some((r) => r!.direction === "high")) found.push(t.lipsForward);
  else if (lip.some((r) => r!.direction === "low")) found.push(t.lipsBack);

  const option = d.options[0];
  const showTeeth = (d.decision === "extraction" || d.decision === "borderline") && option;
  const ipr = boltonPlans(a.widths, a.bolton).length > 0;
  const photoIds = ["extraoral-smile", "extraoral-front", "extraoral-profile", "intraoral-front"]
    .map((k) => visit.images.find((i) => i.kind === k)?.id)
    .filter(Boolean) as string[];

  return (
    <article className="panel stack patient-summary" lang={lang}>
      {d.dataGaps.length > 0 && (
        <div className="callout warn noprint" lang="en">
          <b>Records incomplete.</b> This summary uses only what is recorded. Complete these before giving it to the patient: {d.dataGaps.map((g) => g.text).join(" ")}
        </div>
      )}
      <h1>{t.title}</h1>
      <p className="muted">
        {t.name}: {patient.name} · {t.date}: {visit.date}
      </p>
      {photoIds.length > 0 && (
        <div>
          <h2>{t.photos}</h2>
          <div className="compare" style={{ gridTemplateColumns: `repeat(${Math.min(photoIds.length, 3)}, 1fr)` }}>
            {photoIds.slice(0, 3).map((id) => <Photo key={id} id={id} alt="" />)}
          </div>
        </div>
      )}
      <section>
        <h2>{t.found}</h2>
        {found.length ? <ul>{found.map((f) => <li key={f}>{f}</li>)}</ul> : <p className="muted">{t.decision["insufficient data"]}</p>}
      </section>
      <section>
        <h2>{t.plan}</h2>
        <p>{t.decision[d.decision]}</p>
        {showTeeth && <ul>{option.teeth.map((n) => <li key={n}>{tooth(n, lang)}</li>)}</ul>}
        {ipr && <p>{t.ipr}</p>}
        {d.growing && <p>{t.growing}</p>}
      </section>
      <section>
        <h2>{t.expect}</h2>
        <ul>{t.expectList.map((x) => <li key={x}>{x}</li>)}</ul>
      </section>
      <section>
        <h2>{t.care}</h2>
        <ul>{t.careList.map((x) => <li key={x}>{x}</li>)}</ul>
      </section>
      <p className="small muted">{t.footer}</p>
    </article>
  );
}
