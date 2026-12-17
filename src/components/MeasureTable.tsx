import type { AnalysisGroup, MeasureResult } from "../lib/ceph/analyses";

const ORDER: AnalysisGroup[] = ["Steiner", "Eastman", "Downs", "Tweed", "McNamara", "Wits", "Jarabak / vertical", "Dental", "Soft tissue"];

function ZBar({ z }: { z: number }) {
  const clamped = Math.max(-3, Math.min(3, z));
  return (
    <span className="zbar" aria-hidden="true">
      <i style={{ left: `calc(${((clamped + 3) / 6) * 100}% - 2px)` }} />
    </span>
  );
}

export function MeasureTable({ results, compact = false }: { results: MeasureResult[]; compact?: boolean }) {
  const groups = ORDER.map((g) => [g, results.filter((r) => r.def.group === g)] as const);
  return (
    <div className="stack">
      {groups.map(([g, rs]) => {
        const shown = compact ? rs.filter((r) => r.value != null) : rs;
        if (!shown.length) return null;
        return (
          <div key={g}>
            <h4>{g}</h4>
            <table>
              <thead>
                <tr>
                  <th>Measure</th>
                  <th className="r">Value</th>
                  <th className="r">Norm</th>
                  {!compact && <th>Deviation</th>}
                  {!compact && <th>Interpretation</th>}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.def.id} className={r.severity ?? ""}>
                    <td title={r.def.note}>{r.def.label}</td>
                    <td className="r num v">
                      {r.value != null
                        ? `${r.value.toFixed(1)}${r.def.unit}`
                        : r.missing.length
                          ? <span className="muted small">needs {r.missing.join(", ")}</span>
                          : r.needsCalibration
                            ? <span className="muted small">calibrate</span>
                            : "–"}
                    </td>
                    <td className="r num muted">{r.norm ? `${r.norm.mean.toFixed(1)} ± ${r.norm.sd}` : "–"}</td>
                    {!compact && <td>{r.z != null && <ZBar z={r.z} />}</td>}
                    {!compact && (
                      <td className="small">
                        {r.direction ? (r.direction === "high" ? r.def.high : r.def.low) : r.value != null && r.norm ? <span className="muted">Within norm</span> : r.def.note ?? ""}
                        {r.severity && r.severity !== "normal" && <> <span className={`tag ${r.severity}`}>{r.severity === "mild" ? "1–2 SD" : "> 2 SD"}</span></>}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
