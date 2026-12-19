import { useEffect, useMemo, useState } from "react";
import { type Lang, PatientSummary } from "../components/PatientSummary";
import { MeasureTable } from "../components/MeasureTable";
import { PhotoMontage } from "../components/PhotoMontage";
import { SpaceSummary } from "../components/SpaceSummary";
import { useCsvStyle, useStore, useTask } from "../hooks";
import { CsvStyleSelect } from "../components/CsvStyleSelect";
import { downloadBlob, downloadCsv, fileStem, renderTracingPng, visitRows } from "../lib/export";
import { getImage } from "../lib/storage";
import { aiErrorMessage, aiReport } from "../lib/ai";
import { analyse, mmPerPx, type Analysis } from "../lib/derive";
import { type DataGap, type Diagnosis, type Finding, diagnose } from "../lib/diagnosis";
import { toothName } from "../lib/teeth";
import { presetOf } from "../lib/ceph/norms";
import type { Patient, Visit } from "../lib/types";

const DOMAINS: Finding["domain"][] = ["Skeletal", "Vertical", "Dental", "Transverse", "Soft tissue", "Space", "Growth", "Radiographic"];

const DOMAIN_LABEL: Record<Finding["domain"], string> = {
  Skeletal: "Skeletal",
  Vertical: "Vertikal",
  Dental: "Dental",
  Transverse: "Transversal",
  "Soft tissue": "Jaringan lunak",
  Space: "Ruang",
  Growth: "Pertumbuhan",
  Radiographic: "Radiografis",
};

const LEVEL_LABEL: Record<Finding["level"], string> = { info: "info", minor: "ringan", major: "utama" };

const DECISION_LABEL: Record<Diagnosis["decision"], string> = {
  "insufficient data": "Data belum cukup",
  "non-extraction": "Non-ekstraksi",
  borderline: "Borderline",
  extraction: "Indikasi ekstraksi",
  "surgical opinion": "Disarankan konsultasi bedah ortognatik",
};

/** Plain-text case summary for the AI report. No name or record number is included. */
function caseSummary(p: Patient, v: Visit, a: Analysis, d: Diagnosis): string {
  const lines: string[] = [];
  lines.push(`Sex: ${p.sex}. Age: ${a.age != null ? a.age.toFixed(1) : "unknown"}. CVM: ${v.ceph.cvm ?? "not assessed"}.`);
  if (p.chiefComplaint) lines.push(`Chief complaint: ${p.chiefComplaint}`);
  if (p.medicalHistory) lines.push(`History: ${p.medicalHistory}`);
  lines.push("", "Cephalometric values (value | norm mean ± SD):");
  for (const r of a.ceph) if (r.value != null) lines.push(`- ${r.def.label}: ${r.value.toFixed(1)}${r.def.unit}${r.norm ? ` | ${r.norm.mean.toFixed(1)} ± ${r.norm.sd}` : ""}`);
  if (!a.cephCalibrated) lines.push("(Cephalogram not calibrated: millimetre values unavailable.)");
  const face = [...a.face.profile, ...a.face.frontal].filter((r) => r.value != null);
  if (face.length) {
    lines.push("", "Extraoral photo soft tissue values (value | norm mean ± SD):");
    for (const r of face) lines.push(`- ${r.def.label}: ${r.value!.toFixed(1)}${r.def.unit}${r.norm ? ` | ${r.norm.mean.toFixed(1)} ± ${r.norm.sd}` : ""}`);
  }
  lines.push("", "Clinical:", JSON.stringify(v.clinical));
  lines.push("", "Space analysis:");
  for (const s of [a.upper, a.lower]) {
    lines.push(`- ${s.arch}: required ${s.required?.toFixed(1) ?? "?"} mm, available ${s.available?.toFixed(1) ?? "?"} mm, total ${s.total?.toFixed(1) ?? "?"} mm (${s.items.map((i) => `${i.label} ${i.mm.toFixed(1)}`).join("; ")})`);
  }
  const bw = Object.entries(a.widths).filter(([, w]) => w != null).map(([t, w]) => `${t}:${w!.toFixed(1)}`).join(", ");
  lines.push(`Tooth widths (mm): ${bw || "none"}`);
  if (a.bolton.overall) lines.push(`Bolton overall ${a.bolton.overall.ratio.toFixed(1)}%`);
  if (a.bolton.anterior) lines.push(`Bolton anterior ${a.bolton.anterior.ratio.toFixed(1)}%`);
  lines.push("", "Panoramic chart (non-present teeth):", JSON.stringify(v.pano.teeth), v.pano.findings);
  lines.push("", "Rule-based assessment:", d.headline, `Decision: ${d.decision}`, ...d.decisionReasons);
  for (const o of d.options) lines.push(`Option ${o.label}: ${o.teeth.join(", ")}. ${o.rationale}`);
  lines.push(...d.dataGaps.map((g) => `Data gap: ${g.text}`));
  return lines.join("\n");
}

/** The traced cephalogram as a PNG, redrawn when the landmarks change. */
function useTracingPng(visit: Visit): { blob: Blob | null; url: string | null } {
  const [out, setOut] = useState<{ blob: Blob | null; url: string | null }>({ blob: null, url: null });
  const imgId = visit.ceph.imageId ?? visit.images.find((i) => i.kind === "ceph")?.id;
  const lm = visit.ceph.landmarks;
  useEffect(() => {
    let alive = true;
    let url: string | null = null;
    if (!imgId || Object.keys(lm).length === 0) {
      setOut({ blob: null, url: null });
      return;
    }
    (async () => {
      const img = await getImage(imgId);
      if (!img || !alive) return;
      const blob = await renderTracingPng(img, lm, 1800, mmPerPx(visit.ceph.calibration));
      if (!alive) return;
      url = URL.createObjectURL(blob);
      setOut({ blob, url });
    })().catch(() => alive && setOut({ blob: null, url: null }));
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [imgId, lm, visit.ceph.calibration]);
  return out;
}

/** short fingerprint of a text (FNV-1a), to notice when the data behind the AI review changed */
function fingerprint(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export function AnalysisTab({ onGo }: { onGo?: (g: DataGap) => void }) {
  const { patient, visit, settings, apiKey, updateVisit } = useStore();
  const a = useMemo(() => analyse(patient, visit, settings), [patient, visit, settings]);
  const d = useMemo(() => diagnose(patient, visit, a), [patient, visit, a]);
  const ai = useTask();
  const [view, setView] = useState<"clinician" | "patient" | "montage">("clinician");
  const [lang, setLang] = useState<Lang>("id");

  const [csvStyle, setCsvStyle] = useCsvStyle();
  const tracing = useTracingPng(visit);

  const decisionClass = d.decision === "extraction" || d.decision === "surgical opinion" ? "bad" : d.decision === "borderline" ? "warn" : "";

  const summary = useMemo(() => caseSummary(patient, visit, a, d), [patient, visit, a, d]);
  const basis = fingerprint(summary);
  const report = visit.aiReport;
  // the AI text is written once; the rule-based diagnosis above follows every change
  const stale: "no" | "changed" | "unknown" = !report ? "no" : !report.basis ? "unknown" : report.basis !== basis ? "changed" : "no";
  const showReview = () => {
    setView("clinician");
    setTimeout(() => document.getElementById("ai-review")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };
  const runReport = () => {
    showReview();
    return ai.run(async () => {
      const text = await aiReport(apiKey, settings.model, summary);
      updateVisit((v) => void (v.aiReport = { text, createdAt: new Date().toISOString(), model: settings.model, basis }));
    }, aiErrorMessage);
  };

  return (
    <div className="stack report">
      <div className="row noprint" style={{ justifyContent: "space-between" }}>
        <div className="row" role="group" aria-label="Jenis laporan">
          <button type="button" aria-pressed={view === "clinician"} className={view === "clinician" ? "primary" : ""} onClick={() => setView("clinician")}>Laporan klinisi</button>
          <button type="button" aria-pressed={view === "patient"} className={view === "patient" ? "primary" : ""} onClick={() => setView("patient")}>Ringkasan untuk pasien</button>
          <button type="button" aria-pressed={view === "montage"} className={view === "montage" ? "primary" : ""} onClick={() => setView("montage")}>Montase foto</button>
          {view === "patient" && (
            <select aria-label="Bahasa ringkasan" value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
              <option value="id">Bahasa Indonesia</option>
              <option value="en">Bahasa Inggris</option>
            </select>
          )}
        </div>
        <div className="row">
          <button
            type="button"
            className="ai"
            disabled={ai.busy || (!apiKey && !report)}
            title={!apiKey ? "Tambahkan API key di Pengaturan" : undefined}
            onClick={report && stale === "no" ? showReview : runReport}
          >
            {ai.busy ? "Menulis telaah…" : !report ? "Telaah AI" : stale === "no" ? "Lihat telaah AI" : "Perbarui telaah AI"}
          </button>
          <CsvStyleSelect value={csvStyle} onChange={setCsvStyle} />
          <button type="button" onClick={() => downloadCsv(`${fileStem(patient, visit)}_pengukuran.csv`, visitRows(patient, visit, a), csvStyle)}>Unduh CSV pengukuran</button>
          <button type="button" disabled={!tracing.blob} title={tracing.blob ? undefined : "Butuh sefalogram dengan titik tracing"} onClick={() => tracing.blob && downloadBlob(`${fileStem(patient, visit)}_tracing.png`, tracing.blob)}>Unduh gambar tracing</button>
          <button type="button" className="primary" onClick={() => window.print()}>Cetak atau simpan PDF</button>
        </div>
      </div>
      {view === "montage" ? (
        <PhotoMontage patient={patient} visit={visit} a={a} tracingUrl={tracing.url} />
      ) : view === "patient" ? (
        <PatientSummary patient={patient} visit={visit} a={a} d={d} lang={lang} />
      ) : (
      <>

      <section className="panel stack">
        <h4>Diagnosis</h4>
        <h1>{d.headline}</h1>
        <p className="muted">{patient.name} · {visit.label} · {visit.date} · {d.growth}</p>
        {d.dataGaps.length > 0 && (
          <div className="callout warn">
            <b>Data belum lengkap.</b> Kesimpulan di bawah hanya memakai data yang tersedia.
            <ul>
              {d.dataGaps.map((g) => (
                <li key={g.text}>
                  {onGo ? <button type="button" className="link gap-link" onClick={() => onGo(g)}>{g.text}</button> : g.text}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="panel stack">
        <h2>Penilaian ekstraksi</h2>
        <div className={`callout ${decisionClass}`}>
          <b>{DECISION_LABEL[d.decision]}</b>
          <ul>{d.decisionReasons.map((r) => <li key={r}>{r}</li>)}</ul>
        </div>
        {d.options.length > 0 && (
          <div className="grid2">
            {d.options.map((o) => (
              <div key={o.label} className="option stack">
                <h3>{o.label}</h3>
                <div className="teeth">{o.teeth.join(" · ")}</div>
                <div className="small muted">{o.teeth.map((t) => `${t} ${toothName(t)}`).join(", ")}</div>
                <p className="small">{o.rationale}</p>
                {(["upper", "lower"] as const).map((arch) =>
                  o.anchorage[arch] ? (
                    <p key={arch} className="small">
                      <b>{arch === "upper" ? "Rahang atas" : "Rahang bawah"}:</b> ruang yang didapat {o.gained[arch] != null ? `${o.gained[arch]!.toFixed(1)} mm` : "belum diketahui (lebar gigi belum ada)"}. {o.anchorage[arch]}
                    </p>
                  ) : null,
                )}
              </div>
            ))}
          </div>
        )}
        {d.alternatives.length > 0 && (
          <div>
            <h4>Alternatif dan urutan perawatan</h4>
            <ul>{d.alternatives.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        )}
        <div>
          <h4>Perhatian</h4>
          <ul>{d.cautions.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      </section>

      <section className="panel stack">
        <h2>Daftar masalah</h2>
        {DOMAINS.map((dom) => {
          const fs = d.findings.filter((f) => f.domain === dom);
          if (!fs.length) return null;
          return (
            <div key={dom}>
              <h4>{DOMAIN_LABEL[dom]}</h4>
              <ul>
                {fs.map((f) => (
                  <li key={f.text}>
                    {f.level !== "info" && <span className={`tag ${f.level}`}>{LEVEL_LABEL[f.level]}</span>} {f.text}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>

      {tracing.url && (
        <section className="panel stack tracing-figure">
          <h2>Tracing sefalogram</h2>
          <img src={tracing.url} alt={`Sefalogram ${visit.label} dengan ${Object.keys(visit.ceph.landmarks).length} titik tracing dan garis referensi`} />
        </section>
      )}

      <div className="grid2">
        <section className="panel">
          <h2>Analisis sefalometri</h2>
          <p className="small muted">
            Norma: {presetOf(settings).label}
            {Object.keys(settings.normOverrides).length > 0 && `, ${Object.keys(settings.normOverrides).length} penimpaan Anda`}. Ubah di Pengaturan.
          </p>
          <MeasureTable results={a.ceph} />
        </section>
        <section className="panel">
          <SpaceSummary analysis={a} />
        </section>
      </div>

      {[...a.face.profile, ...a.face.frontal].some((r) => r.value != null) && (
        <section className="panel">
          <h2>Analisis foto wajah</h2>
          <MeasureTable results={[...a.face.profile, ...a.face.frontal]} compact />
        </section>
      )}

      <section className="panel stack" id="ai-review">
        <div className="row noprint" style={{ justifyContent: "space-between" }}>
          <h2>Telaah kasus oleh AI</h2>
          <button type="button" className="ai" disabled={ai.busy || !apiKey} onClick={runReport}>
            {ai.busy ? "Menulis telaah…" : report ? "Buat ulang" : "Buat telaah AI"}
          </button>
        </div>
        <p className="small muted noprint">Mengirim nilai hasil hitung di atas, tanpa nama pasien, ke model yang dipilih. AI memeriksa silang rencana berbasis aturan dan menandai nilai yang tidak masuk akal.</p>
        {!apiKey && <p className="small muted noprint">Tambahkan API key di Pengaturan untuk mengaktifkan.</p>}
        {ai.error && <p className="error" role="alert">{ai.error}</p>}
        {report ? (
          <>
            {stale !== "no" && (
              <div className="callout warn" role="status">
                {stale === "changed" ? (
                  <><b>Data sudah berubah sejak telaah ini dibuat.</b> Telaah di bawah masih memakai angka lama; diagnosis di atas sudah memakai data terbaru.</>
                ) : (
                  <><b>Telaah ini mungkin memakai data lama.</b> Dibuat sebelum aplikasi mencatat data yang dipakai; buat ulang bila tracing atau pemeriksaan sudah diubah.</>
                )}{" "}
                {apiKey && <button type="button" className="link noprint" disabled={ai.busy} onClick={runReport}>Buat ulang sekarang</button>}
              </div>
            )}
            <p className="small muted">Dibuat {new Date(report.createdAt).toLocaleString("id-ID")} oleh {report.model}. Periksa sebelum dipakai.</p>
            <pre className={stale === "changed" ? "stale" : undefined}>{report.text}</pre>
          </>
        ) : (
          <p className="muted">Belum ada telaah AI untuk kunjungan ini.</p>
        )}
      </section>
      </>
      )}
    </div>
  );
}
