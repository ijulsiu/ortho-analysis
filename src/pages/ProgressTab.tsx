import { Fragment, useMemo, useState } from "react";
import { useCsvStyle, useImageUrl, useStore } from "../hooks";
import { CsvStyleSelect } from "../components/CsvStyleSelect";
import { compareCsvRows, compareRows, downloadCsv, fileStem } from "../lib/export";
import { analyse, mmPerPx } from "../lib/derive";
import { cephContours } from "../lib/ceph/overlay";
import { diagnose } from "../lib/diagnosis";
import { type Pt, sub } from "../lib/geometry";
import { IMAGE_KIND_LABEL, STAGE_LABEL, type ImageKind, type TreatmentLog, type Visit } from "../lib/types";

const METRICS: { id: string; label: string; unit: string; get: (r: Row) => number | null | undefined }[] = [
  { id: "ANB", label: "ANB", unit: "°", get: (r) => r.v.ANB },
  { id: "Wits", label: "Wits", unit: "mm", get: (r) => r.v.Wits },
  { id: "FMA", label: "FMA", unit: "°", get: (r) => r.v.FMA },
  { id: "U1-SN", label: "U1–SN", unit: "°", get: (r) => r.v["U1-SN"] },
  { id: "IMPA", label: "IMPA", unit: "°", get: (r) => r.v.IMPA },
  { id: "Interincisal", label: "Interinsisal", unit: "°", get: (r) => r.v.Interincisal },
  { id: "UL-E", label: "Bibir atas–E", unit: "mm", get: (r) => r.v["UL-E"] },
  { id: "LL-E", label: "Bibir bawah–E", unit: "mm", get: (r) => r.v["LL-E"] },
  { id: "overjet", label: "Overjet", unit: "mm", get: (r) => r.visit.clinical.overjet },
  { id: "overbite", label: "Overbite", unit: "mm", get: (r) => r.visit.clinical.overbite },
  { id: "upperSpace", label: "Ruang RA", unit: "mm", get: (r) => r.upperTotal },
  { id: "lowerSpace", label: "Ruang RB", unit: "mm", get: (r) => r.lowerTotal },
];

interface Row {
  visit: Visit;
  v: Record<string, number | null>;
  upperTotal: number | null;
  lowerTotal: number | null;
  headline: string;
}

/** visit colours come from the theme (--s1 … --s6) so they keep contrast in light and dark */
const COLORS = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s6)"];

function Sparkline({ rows, metric }: { rows: Row[]; metric: (typeof METRICS)[number] }) {
  const pts = rows.map((r, i) => ({ i, y: metric.get(r), label: r.visit.label })).filter((p): p is { i: number; y: number; label: string } => p.y != null);
  if (pts.length < 2) return null;
  const W = 260;
  const H = 90;
  const pad = 22;
  const ys = pts.map((p) => p.y);
  const lo = Math.min(...ys);
  const hi = Math.max(...ys);
  const span = hi - lo || 1;
  const x = (i: number) => pad + (i / Math.max(rows.length - 1, 1)) * (W - pad * 2);
  const y = (v: number) => H - pad - ((v - lo) / span) * (H - pad * 2);
  return (
    <figure style={{ margin: 0 }}>
      <figcaption className="small"><b>{metric.label}</b> ({metric.unit})</figcaption>
      <svg width={W} height={H} role="img" aria-label={`${metric.label}: ${pts.map((p) => `${p.label} ${p.y.toFixed(1)}`).join(", ")}`}>
        <polyline points={pts.map((p) => `${x(p.i)},${y(p.y)}`).join(" ")} fill="none" stroke="var(--accent)" strokeWidth={2} />
        {pts.map((p) => (
          <g key={p.i}>
            <circle cx={x(p.i)} cy={y(p.y)} r={3} fill="var(--accent)" />
            <text x={x(p.i)} y={y(p.y) - 6} fontSize={10} textAnchor="middle" fill="var(--text)">{p.y.toFixed(1)}</text>
            <text x={x(p.i)} y={H - 4} fontSize={10} textAnchor="middle" fill="var(--muted)">{p.label}</text>
          </g>
        ))}
      </svg>
    </figure>
  );
}


/** Sella–Nasion superimposition: S at origin, SN along +x, millimetre units. */
function Superimposition({ visits }: { visits: Visit[] }) {
  const usable = visits.filter((v) => v.ceph.landmarks.S && v.ceph.landmarks.N && mmPerPx(v.ceph.calibration));
  if (usable.length < 2) return <p className="muted small">Perlu dua atau lebih tracing terkalibrasi dengan S dan N.</p>;
  const transformed = usable.map((v) => {
    const { S, N } = v.ceph.landmarks;
    const k = mmPerPx(v.ceph.calibration)!;
    const d = sub(N, S);
    const ang = Math.atan2(d.y, d.x);
    const flip = N.x >= S.x ? 1 : -1;
    const tf = (p: Pt) => {
      const q = sub(p, S);
      const c = Math.cos(-ang);
      const s = Math.sin(-ang);
      const x = (q.x * c - q.y * s) * k;
      const y = (q.x * s + q.y * c) * k;
      return { x, y: flip === 1 ? y : -y };
    };
    return { v, lm: Object.fromEntries(Object.entries(v.ceph.landmarks).map(([id, p]) => [id, tf(p)])) as Record<string, Pt> };
  });
  const all = transformed.flatMap((t) => Object.values(t.lm));
  const minX = Math.min(...all.map((p) => p.x)) - 10;
  const maxX = Math.max(...all.map((p) => p.x)) + 10;
  const minY = Math.min(...all.map((p) => p.y)) - 10;
  const maxY = Math.max(...all.map((p) => p.y)) + 10;
  return (
    <div>
      <svg viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`} style={{ width: "100%", maxHeight: 520, background: "var(--panel)" }} role="img" aria-label="Superimposisi sefalometri pada SN dengan registrasi di S">
        <line x1={minX} y1={0} x2={maxX} y2={0} stroke="var(--line)" strokeWidth={0.4} strokeDasharray="2 2" />
        {transformed.map((t, i) => (
          <g key={t.v.id} stroke={COLORS[i % COLORS.length]} fill="none" strokeWidth={0.6}>
            {cephContours(t.lm, 1).map((c, j) => (
              <polyline key={j} points={c.pts.map((p) => `${p.x},${p.y}`).join(" ")} strokeLinejoin="round" />
            ))}
            {Object.values(t.lm).map((p, j) => <circle key={j} cx={p.x} cy={p.y} r={0.7} fill={COLORS[i % COLORS.length]} />)}
          </g>
        ))}
      </svg>
      <div className="row small">
        {transformed.map((t, i) => (
          <span key={t.v.id}><span className="dot" style={{ background: COLORS[i % COLORS.length] }} /> {t.v.label} ({t.v.date})</span>
        ))}
      </div>
      <p className="small muted">Registrasi di S, orientasi pada SN. Cocok untuk perubahan keseluruhan; pakai superimposisi struktural untuk menilai pertumbuhan.</p>
    </div>
  );
}

function CompareImage({ visit, kind }: { visit: Visit | undefined; kind: ImageKind }) {
  const img = visit?.images.find((i) => i.kind === kind);
  const url = useImageUrl(img?.id);
  if (!visit) return <div className="muted small">Pilih kunjungan</div>;
  return (
    <figure style={{ margin: 0 }}>
      {url ? <img src={url} alt={`${IMAGE_KIND_LABEL[kind]} pada ${visit.label}`} /> : <div className="panel muted small">Tidak ada {IMAGE_KIND_LABEL[kind].toLowerCase()} pada {visit.label}</div>}
      <figcaption className="small muted">{visit.label} · {visit.date}</figcaption>
    </figure>
  );
}

/**
 * Before and after stacked in one frame; the before image covers the left part up to the slider.
 * Both images are fitted to the same frame, so photos taken with the same framing line up best.
 */
function WipeCompare({ before, after, kind }: { before: Visit | undefined; after: Visit | undefined; kind: ImageKind }) {
  const a = before?.images.find((i) => i.kind === kind);
  const b = after?.images.find((i) => i.kind === kind);
  const ua = useImageUrl(a?.id);
  const ub = useImageUrl(b?.id);
  const [pos, setPos] = useState(50);
  if (!before || !after) return <p className="muted small">Pilih dua kunjungan.</p>;
  if (!ua || !ub) return <p className="muted small">Kedua kunjungan perlu {IMAGE_KIND_LABEL[kind].toLowerCase()} untuk perbandingan geser.</p>;
  const ratio = (a?.width ?? 4) / (a?.height ?? 3);
  return (
    <figure className="wipe" style={{ margin: 0 }}>
      <div className="wipe-frame" style={{ aspectRatio: String(ratio) }}>
        <img src={ub} alt={`${IMAGE_KIND_LABEL[kind]} ${after.label}`} />
        <img src={ua} alt={`${IMAGE_KIND_LABEL[kind]} ${before.label}`} style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} />
        <div className="wipe-line" style={{ left: `${pos}%` }} aria-hidden="true" />
        <span className="wipe-tag left">{before.label}</span>
        <span className="wipe-tag right">{after.label}</span>
      </div>
      <label className="field">
        <span>Geser: kiri {before.label} ({before.date}), kanan {after.label} ({after.date})</span>
        <input type="range" min={0} max={100} value={pos} onChange={(e) => setPos(+e.target.value)} />
      </label>
    </figure>
  );
}

export function ProgressTab({ onOpenVisit }: { onOpenVisit: (id: string) => void }) {
  const { patient, visit, visits, settings, updateVisit } = useStore();
  const analyses = useMemo(() => visits.map((v) => analyse(patient, v, settings)), [visits, patient, settings]);
  const rows: Row[] = useMemo(
    () => visits.map((v, i) => {
      const a = analyses[i];
      return { visit: v, v: a.cephValues, upperTotal: a.upper.total, lowerTotal: a.lower.total, headline: diagnose(patient, v, a).headline };
    }),
    [visits, analyses, patient],
  );
  const compare = useMemo(() => compareRows(visits, analyses), [visits, analyses]);
  const [csvStyle, setCsvStyle] = useCsvStyle();
  const kinds = Array.from(new Set(visits.flatMap((v) => v.images.map((i) => i.kind))));
  const [kind, setKind] = useState<ImageKind>(kinds[0] ?? "intraoral-front");
  const [leftId, setLeftId] = useState(visits[0]?.id);
  const [rightId, setRightId] = useState(visits[visits.length - 1]?.id);
  const [compareMode, setCompareMode] = useState<"side" | "wipe">("side");
  const log = visit.log;
  const setLog = (k: keyof TreatmentLog, val: string) => updateVisit((v) => void (v.log[k] = val || undefined));

  return (
    <div className="stack">
      <section className="panel stack">
        <h2>Catatan kunjungan {visit.label}</h2>
        <div className="formgrid">
          <label className="field"><span>Alat</span><input value={log.appliance ?? ""} onChange={(e) => setLog("appliance", e.target.value)} placeholder="Braket MBT 0.022" /></label>
          <label className="field"><span>Kawat RA</span><input value={log.upperWire ?? ""} onChange={(e) => setLog("upperWire", e.target.value)} placeholder="0.014 NiTi" /></label>
          <label className="field"><span>Kawat RB</span><input value={log.lowerWire ?? ""} onChange={(e) => setLog("lowerWire", e.target.value)} /></label>
          <label className="field"><span>Elastik</span><input value={log.elastics ?? ""} onChange={(e) => setLog("elastics", e.target.value)} placeholder="Kelas II 3/16 in, 4,5 oz" /></label>
          <label className="field"><span>Kunjungan berikutnya</span><input type="date" value={log.nextVisit ?? ""} onChange={(e) => setLog("nextVisit", e.target.value)} /></label>
        </div>
        <label className="field"><span>Tindakan yang dilakukan</span><input value={log.procedures ?? ""} onChange={(e) => setLog("procedures", e.target.value)} placeholder="Bonding, ekstraksi 14 24, IPR 0,3 mm 32/33" /></label>
        <label className="field"><span>Catatan</span><textarea value={log.notes ?? ""} onChange={(e) => setLog("notes", e.target.value)} /></label>
      </section>

      <section className="panel stack">
        <h2>Linimasa</h2>
        <div style={{ overflowX: "auto" }}>
          <table>
            <thead>
              <tr>
                <th>Kunjungan</th>
                <th>Tanggal</th>
                <th>Tahap</th>
                {METRICS.map((m) => <th key={m.id} className="r">{m.label}</th>)}
                <th>Kawat / elastik</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.visit.id} className={r.visit.id === visit.id ? "mild" : ""}>
                  <td><button type="button" className="link" onClick={() => onOpenVisit(r.visit.id)}>{r.visit.label}</button></td>
                  <td className="num">{r.visit.date}</td>
                  <td>{STAGE_LABEL[r.visit.stage]}</td>
                  {METRICS.map((m) => {
                    const val = m.get(r);
                    return <td key={m.id} className="r num">{val != null ? val.toFixed(1) : "–"}</td>;
                  })}
                  <td className="small">{[r.visit.log.upperWire && `RA ${r.visit.log.upperWire}`, r.visit.log.lowerWire && `RB ${r.visit.log.lowerWire}`, r.visit.log.elastics].filter(Boolean).join(" · ") || "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {rows.length < 2 ? (
          <p className="muted small">Tambahkan kunjungan kontrol (Kunjungan baru, kanan atas) untuk melihat grafik perubahan dari waktu ke waktu.</p>
        ) : (
          <div className="row" style={{ alignItems: "flex-start", gap: 16 }}>
            {METRICS.map((m) => <Sparkline key={m.id} rows={rows} metric={m} />)}
          </div>
        )}
      </section>

      <section className="panel stack">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2>Tabel perbandingan {visits.length > 1 ? `${visits[0].label}–${visits[visits.length - 1].label}` : ""}</h2>
          <div className="row noprint">
            <CsvStyleSelect value={csvStyle} onChange={setCsvStyle} />
            <button type="button" disabled={!compare.length} onClick={() => downloadCsv(`${fileStem(patient)}_perbandingan.csv`, compareCsvRows(visits, compare), csvStyle)}>Unduh CSV perbandingan</button>
          </div>
        </div>
        {compare.length === 0 ? (
          <p className="muted small">Belum ada nilai terukur. Tempatkan titik sefalometri atau isi data klinis dulu.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="compare-table">
              <thead>
                <tr>
                  <th>Pengukuran</th>
                  {visits.map((v) => <th key={v.id} className="r">{v.label}<div className="small muted">{v.date}</div></th>)}
                  {visits.length > 1 && <th className="r">Selisih</th>}
                </tr>
              </thead>
              <tbody>
                {compare.map((r, i) => (
                  <Fragment key={r.id}>
                    {(i === 0 || compare[i - 1].group !== r.group) && (
                      <tr key={`g-${r.group}`} className="group-row"><th colSpan={visits.length + 2}>{r.group}</th></tr>
                    )}
                    <tr>
                      <td>{r.label} <span className="muted small">({r.unit})</span></td>
                      {r.values.map((x, j) => <td key={j} className="r num">{x != null ? x.toFixed(1) : "–"}</td>)}
                      {visits.length > 1 && <td className="r num"><b>{r.delta != null ? `${r.delta > 0 ? "+" : ""}${r.delta.toFixed(1)}` : "–"}</b></td>}
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {visits.length < 2 && <p className="muted small">Selisih muncul setelah ada kunjungan kontrol dengan pengukuran ulang.</p>}
      </section>

      <section className="panel stack">
        <h2>Superimposisi sefalometri</h2>
        <Superimposition visits={visits} />
      </section>

      <section className="panel stack">
        <h2>Perbandingan foto</h2>
        <div className="row">
          <label className="field">
            <span>Jenis gambar</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as ImageKind)}>
              {(Object.keys(IMAGE_KIND_LABEL) as ImageKind[]).map((k) => <option key={k} value={k}>{IMAGE_KIND_LABEL[k]}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Sebelum</span>
            <select value={leftId} onChange={(e) => setLeftId(e.target.value)}>
              {visits.map((v) => <option key={v.id} value={v.id}>{v.label} · {v.date}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Sesudah</span>
            <select value={rightId} onChange={(e) => setRightId(e.target.value)}>
              {visits.map((v) => <option key={v.id} value={v.id}>{v.label} · {v.date}</option>)}
            </select>
          </label>
        </div>
        <div className="row" role="group" aria-label="Tampilan perbandingan">
          <button type="button" aria-pressed={compareMode === "side"} className={compareMode === "side" ? "primary" : ""} onClick={() => setCompareMode("side")}>Berdampingan</button>
          <button type="button" aria-pressed={compareMode === "wipe"} className={compareMode === "wipe" ? "primary" : ""} onClick={() => setCompareMode("wipe")}>Geser sebelum–sesudah</button>
        </div>
        {compareMode === "side" ? (
          <div className="compare">
            <CompareImage visit={visits.find((v) => v.id === leftId)} kind={kind} />
            <CompareImage visit={visits.find((v) => v.id === rightId)} kind={kind} />
          </div>
        ) : (
          <WipeCompare before={visits.find((v) => v.id === leftId)} after={visits.find((v) => v.id === rightId)} kind={kind} />
        )}
      </section>
    </div>
  );
}
