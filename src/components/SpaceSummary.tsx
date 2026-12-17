import type { Analysis } from "../lib/derive";
import { type ArchSpace, type BoltonPart, boltonPlans } from "../lib/space";

const sign = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}`;
const ARCH = (a: string) => (a === "upper" ? "rahang atas" : "rahang bawah");
const CROWD: Record<string, string> = { mild: "berjejal ringan", moderate: "berjejal sedang", severe: "berjejal berat" };

const ARCHES = ["upper", "lower"] as const;
const HOWES_LABEL = { extraction: "basal sempit, cenderung ekstraksi", borderline: "borderline", adequate: "basal cukup" } as const;
const fmtMm = (v?: number) => (v != null ? `${v.toFixed(1)} mm` : "–");
const fmtPct = (v?: number) => (v != null ? `${v.toFixed(1)}%` : "–");

function ArchBlock({ s }: { s: ArchSpace }) {
  const label = s.arch === "upper" ? "Rahang atas" : "Rahang bawah";
  return (
    <div>
      <h4>{label}</h4>
      <table>
        <tbody>
          <tr><td>Jumlah lebar gigi 5–5</td><td className="r num">{s.required != null ? `${s.required.toFixed(1)} mm` : <span className="muted small">perlu {s.missingTeeth.join(", ")}</span>}</td></tr>
          <tr><td>Ruang tersedia (perimeter)</td><td className="r num">{s.available != null ? `${s.available.toFixed(1)} mm` : <span className="muted small">belum diukur</span>}</td></tr>
          {s.items.map((i) => (
            <tr key={i.label}>
              <td title={i.note}>{i.label}<div className="small muted">{i.note}</div></td>
              <td className="r num">{sign(i.mm)} mm</td>
            </tr>
          ))}
          {s.total != null && (
            <tr className={s.severity === "severe" ? "marked" : s.severity === "moderate" ? "mild" : ""}>
              <td><b>Total ruang</b></td>
              <td className="r num v"><b>{sign(s.total)} mm</b> <span className={`tag ${s.severity === "severe" ? "marked" : s.severity === "moderate" ? "mild" : ""}`}>{s.severity === "spacing" ? "diastema" : s.severity === "none" ? "seimbang" : CROWD[s.severity ?? ""] ?? s.severity}</span></td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function BoltonRow({ name, p, blocked }: { name: string; p: BoltonPart | null; blocked?: string }) {
  if (!p) return <tr><td>{name}</td><td className="r muted small" colSpan={2}>{blocked ? "perlu skala nyata" : "lebar gigi belum lengkap"}</td></tr>;
  return (
    <tr className={p.significant ? "mild" : ""}>
      <td>{name}</td>
      <td className="r num v">{p.ratio.toFixed(1)}% <span className="muted">(norma {p.norm})</span></td>
      <td className="r small">{p.excessArch && p.excess > 0.2 ? `kelebihan ${ARCH(p.excessArch)} ${p.excess.toFixed(1)} mm` : "seimbang"}</td>
    </tr>
  );
}

export function SpaceSummary({ analysis }: { analysis: Analysis }) {
  const { upper, lower, bolton, pont } = analysis;
  const plans = boltonPlans(analysis.widths, bolton);
  return (
    <div className="stack">
      <h3>Analisis ruang</h3>
      {(analysis.scaleSource.upper === "estimate" || analysis.scaleSource.lower === "estimate") && (
        <div className="callout warn small">
          Skala foto {[analysis.scaleSource.upper === "estimate" && "rahang atas", analysis.scaleSource.lower === "estimate" && "rahang bawah"].filter(Boolean).join(" dan ")} diestimasi
          dari ukuran gigi rata-rata. Diskrepansi panjang lengkung bersifat perkiraan (lebar gigi dan perimeter memakai skala yang sama, sehingga galatnya kira-kira
          proporsional); lebar tiap gigi tidak dapat diandalkan.
        </div>
      )}
      <ArchBlock s={upper} />
      <ArchBlock s={lower} />
      <div>
        <h4>Rasio ukuran gigi Bolton</h4>
        <table>
          <tbody>
            <BoltonRow name="Keseluruhan (6–6)" p={bolton.overall} blocked={bolton.blocked} />
            <BoltonRow name="Anterior (3–3)" p={bolton.anterior} blocked={bolton.blocked} />
          </tbody>
        </table>
        {bolton.blocked && <p className="small muted">{bolton.blocked}</p>}
        {plans.map((pl) => (
          <div key={pl.part} className="callout stack" style={{ marginTop: 8 }}>
            <b>
              Koreksi {pl.part === "anterior" ? "anterior" : "keseluruhan"}: kelebihan {ARCH(pl.arch)} {pl.excess.toFixed(1)} mm
            </b>
            <div className="small">Saran IPR di {ARCH(pl.arch)}, total {pl.iprTotal.toFixed(2)} mm:</div>
            <ul className="small" style={{ margin: 0 }}>
              {pl.contacts.map((c) => (
                <li key={c.teeth.join("-")} className="num">{c.teeth.join("/")}: {c.mm.toFixed(2)} mm</li>
              ))}
            </ul>
            {pl.buildUp && <div className="small">{pl.buildUp.text}</div>}
            {pl.notes.map((n) => <div key={n} className="small muted">{n}</div>)}
          </div>
        ))}
      </div>
      {pont && (
        <div>
          <h4>Indeks Pont (rahang atas)</h4>
          <table>
            <tbody>
              <tr><td>Jumlah lebar insisif</td><td className="r num">{pont.incisorSum.toFixed(1)} mm</td></tr>
              <tr><td>Lebar 4–4 ideal</td><td className="r num">{pont.premolarIdeal.toFixed(1)} mm{pont.premolarDiff != null && ` (terukur ${sign(pont.premolarDiff)})`}</td></tr>
              <tr><td>Lebar 6–6 ideal</td><td className="r num">{pont.molarIdeal.toFixed(1)} mm{pont.molarDiff != null && ` (terukur ${sign(pont.molarDiff)})`}</td></tr>
            </tbody>
          </table>
        </div>
      )}
      {analysis.mixed && (
        <div>
          <h4>Analisis gigi bercampur ({analysis.mixed.method === "moyers" ? "Moyers 75%" : "Tanaka–Johnston"})</h4>
          <p className="small">Jumlah lebar insisif bawah <b className="num">{analysis.mixed.lowerIncisorSum.toFixed(1)} mm</b>.</p>
          <table>
            <thead>
              <tr><th></th><th className="r">Rahang atas</th><th className="r">Rahang bawah</th></tr>
            </thead>
            <tbody>
              <tr><td>Prediksi 3+4+5 per sisi</td>{ARCHES.map((a) => <td key={a} className="r num">{fmtMm(analysis.mixed![a]?.predictedQuadrant)}</td>)}</tr>
              <tr><td>Ruang dibutuhkan</td>{ARCHES.map((a) => <td key={a} className="r num">{fmtMm(analysis.mixed![a]?.required)}</td>)}</tr>
              <tr><td>Ruang tersedia</td>{ARCHES.map((a) => <td key={a} className="r num">{fmtMm(analysis.mixed![a]?.available ?? undefined)}</td>)}</tr>
              <tr><td>Diskrepansi</td>{ARCHES.map((a) => { const d = analysis.mixed![a]?.discrepancy; return <td key={a} className="r num"><b>{d != null ? `${sign(d)} mm` : "–"}</b></td>; })}</tr>
            </tbody>
          </table>
          {analysis.mixed.note && <p className="small muted">{analysis.mixed.note}</p>}
          <p className="small muted">Pada gigi bercampur, pakai diskrepansi ini; analisis ruang di atas menghitung gigi yang belum erupsi sebagai belum terukur.</p>
        </div>
      )}
      {(analysis.howes.upper || analysis.howes.lower) && (
        <div>
          <h4>Analisis Howes</h4>
          <table>
            <thead>
              <tr><th></th><th className="r">Rahang atas</th><th className="r">Rahang bawah</th></tr>
            </thead>
            <tbody>
              <tr><td>Material gigi 6–6 (TM)</td>{ARCHES.map((a) => <td key={a} className="r num">{analysis.howes[a] ? `${analysis.howes[a]!.toothMaterial.toFixed(1)} mm` : "–"}</td>)}</tr>
              <tr><td>Lebar premolar (PMD)</td>{ARCHES.map((a) => <td key={a} className="r num">{fmtMm(analysis.howes[a]?.premolarWidth)}{analysis.howes[a]?.premolarFromPont ? "*" : ""}</td>)}</tr>
              <tr><td>PMD / TM (normal ±43%)</td>{ARCHES.map((a) => <td key={a} className="r num">{fmtPct(analysis.howes[a]?.premolarIndex)}</td>)}</tr>
              <tr><td>Lebar basal (PMBAW)</td>{ARCHES.map((a) => <td key={a} className="r num">{fmtMm(analysis.howes[a]?.basalWidth)}</td>)}</tr>
              <tr><td>PMBAW / TM</td>{ARCHES.map((a) => <td key={a} className="r num">{fmtPct(analysis.howes[a]?.basalIndex)}</td>)}</tr>
              <tr><td>Kesimpulan</td>{ARCHES.map((a) => <td key={a} className="r">{analysis.howes[a]?.verdict ? HOWES_LABEL[analysis.howes[a]!.verdict!] : "lebar basal belum diisi"}</td>)}</tr>
            </tbody>
          </table>
          {(analysis.howes.upper?.premolarFromPont || analysis.howes.lower?.premolarFromPont) && <p className="small muted">* diambil dari lebar interpremolar Pont.</p>}
          <p className="small muted">Kurang dari 37%: tulang basal tidak cukup, cenderung ekstraksi. 37–44%: borderline. 44% atau lebih: basal cukup, ekspansi premolar masih mungkin.</p>
        </div>
      )}
      {analysis.carey && (
        <div>
          <h4>Analisis Carey (rahang bawah)</h4>
          <p className="small">
            Diskrepansi <b className="num">{sign(analysis.carey.discrepancy)} mm</b>. {analysis.carey.text}
          </p>
          <p className="small muted">Pedoman kasar dari besar kekurangan ruang saja; profil wajah dan sefalometri tetap menentukan.</p>
        </div>
      )}
      <p className="small muted">Nilai negatif berarti butuh ruang. Koreksi insisif dan kurva Spee bersifat perkiraan; sesuaikan dengan tujuan perawatan.</p>
    </div>
  );
}
