import type { Analysis } from "../lib/derive";
import { type ArchSpace, type BoltonPart, boltonPlans } from "../lib/space";

const sign = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}`;

function ArchBlock({ s }: { s: ArchSpace }) {
  const label = s.arch === "upper" ? "Upper arch" : "Lower arch";
  return (
    <div>
      <h4>{label}</h4>
      <table>
        <tbody>
          <tr><td>Tooth material 5–5</td><td className="r num">{s.required != null ? `${s.required.toFixed(1)} mm` : <span className="muted small">needs {s.missingTeeth.join(", ")}</span>}</td></tr>
          <tr><td>Available perimeter</td><td className="r num">{s.available != null ? `${s.available.toFixed(1)} mm` : <span className="muted small">not measured</span>}</td></tr>
          {s.items.map((i) => (
            <tr key={i.label}>
              <td title={i.note}>{i.label}<div className="small muted">{i.note}</div></td>
              <td className="r num">{sign(i.mm)} mm</td>
            </tr>
          ))}
          {s.total != null && (
            <tr className={s.severity === "severe" ? "marked" : s.severity === "moderate" ? "mild" : ""}>
              <td><b>Total space</b></td>
              <td className="r num v"><b>{sign(s.total)} mm</b> <span className={`tag ${s.severity === "severe" ? "marked" : s.severity === "moderate" ? "mild" : ""}`}>{s.severity === "spacing" ? "spacing" : s.severity === "none" ? "balanced" : `${s.severity} crowding`}</span></td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function BoltonRow({ name, p, blocked }: { name: string; p: BoltonPart | null; blocked?: string }) {
  if (!p) return <tr><td>{name}</td><td className="r muted small" colSpan={2}>{blocked ? "needs a real scale" : "widths incomplete"}</td></tr>;
  return (
    <tr className={p.significant ? "mild" : ""}>
      <td>{name}</td>
      <td className="r num v">{p.ratio.toFixed(1)}% <span className="muted">(norm {p.norm})</span></td>
      <td className="r small">{p.excessArch && p.excess > 0.2 ? `${p.excessArch} excess ${p.excess.toFixed(1)} mm` : "balanced"}</td>
    </tr>
  );
}

export function SpaceSummary({ analysis }: { analysis: Analysis }) {
  const { upper, lower, bolton, pont } = analysis;
  const plans = boltonPlans(analysis.widths, bolton);
  return (
    <div className="stack">
      <h3>Space analysis</h3>
      {(analysis.scaleSource.upper === "estimate" || analysis.scaleSource.lower === "estimate") && (
        <div className="callout warn small">
          {[analysis.scaleSource.upper === "estimate" && "Upper", analysis.scaleSource.lower === "estimate" && "Lower"].filter(Boolean).join(" and ")} photo scale is
          estimated from average tooth sizes. Arch length discrepancy is approximate (tooth material and perimeter share the same scale, so the error is
          roughly proportional); individual tooth widths are not reliable.
        </div>
      )}
      <ArchBlock s={upper} />
      <ArchBlock s={lower} />
      <div>
        <h4>Bolton tooth size ratio</h4>
        <table>
          <tbody>
            <BoltonRow name="Overall (6–6)" p={bolton.overall} blocked={bolton.blocked} />
            <BoltonRow name="Anterior (3–3)" p={bolton.anterior} blocked={bolton.blocked} />
          </tbody>
        </table>
        {bolton.blocked && <p className="small muted">{bolton.blocked}</p>}
        {plans.map((pl) => (
          <div key={pl.part} className="callout stack" style={{ marginTop: 8 }}>
            <b>
              {pl.part === "anterior" ? "Anterior" : "Overall"} correction: {pl.excess.toFixed(1)} mm {pl.arch} excess
            </b>
            <div className="small">Suggested IPR in the {pl.arch} arch, {pl.iprTotal.toFixed(2)} mm in total:</div>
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
          <h4>Pont's index (upper)</h4>
          <table>
            <tbody>
              <tr><td>Sum of incisors</td><td className="r num">{pont.incisorSum.toFixed(1)} mm</td></tr>
              <tr><td>Ideal 4–4 width</td><td className="r num">{pont.premolarIdeal.toFixed(1)} mm{pont.premolarDiff != null && ` (measured ${sign(pont.premolarDiff)})`}</td></tr>
              <tr><td>Ideal 6–6 width</td><td className="r num">{pont.molarIdeal.toFixed(1)} mm{pont.molarDiff != null && ` (measured ${sign(pont.molarDiff)})`}</td></tr>
            </tbody>
          </table>
        </div>
      )}
      <p className="small muted">Negative values mean space is needed. Incisor and curve of Spee corrections are approximations; confirm against the treatment goal.</p>
    </div>
  );
}
