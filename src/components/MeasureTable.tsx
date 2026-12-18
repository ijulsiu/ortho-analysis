import { useEffect, useState } from "react";
import { type AnalysisGroup, type MeasureResult, GROUP_LABEL } from "../lib/ceph/analyses";
import type { Pt } from "../lib/geometry";
import { measureLines } from "../lib/measureLines";
import type { CanvasLine } from "./ImageCanvas";

const ORDER: AnalysisGroup[] = ["Steiner", "Eastman", "Downs", "Tweed", "McNamara", "Wits", "Jarabak / vertical", "Dental", "Soft tissue", "Face profile", "Face frontal"];

function ZBar({ z }: { z: number }) {
  const clamped = Math.max(-3, Math.min(3, z));
  return (
    <span className="zbar" aria-hidden="true">
      <i style={{ left: `calc(${((clamped + 3) / 6) * 100}% - 2px)` }} />
    </span>
  );
}

export interface MeasureHighlight {
  /** the measurement shown on the image: hovered, focused or pinned */
  active: string | null;
  pinned: string | null;
  onHover: (id: string | null) => void;
  onPin: (id: string | null) => void;
}

export function MeasureTable({ results, compact = false, highlight }: { results: MeasureResult[]; compact?: boolean; highlight?: MeasureHighlight }) {
  const groups = ORDER.map((g) => [g, results.filter((r) => r.def.group === g)] as const);
  return (
    <div className="stack">
      {groups.map(([g, rs]) => {
        const shown = compact ? rs.filter((r) => r.value != null) : rs;
        if (!shown.length) return null;
        return (
          <div key={g}>
            <h4>{GROUP_LABEL[g]}</h4>
            <table>
              <thead>
                <tr>
                  <th>Ukuran</th>
                  <th className="r">Nilai</th>
                  <th className="r">Norma</th>
                  {!compact && <th>Deviasi</th>}
                  {!compact && <th>Interpretasi</th>}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr
                    key={r.def.id}
                    className={`${r.severity ?? ""}${highlight?.active === r.def.id ? " active" : ""}`}
                    onMouseEnter={highlight ? () => highlight.onHover(r.def.id) : undefined}
                    onMouseLeave={highlight ? () => highlight.onHover(null) : undefined}
                  >
                    <td title={r.def.note}>
                      {highlight ? (
                        <button
                          type="button"
                          className="link measure-link"
                          aria-pressed={highlight.pinned === r.def.id}
                          title="Tampilkan garis pengukuran ini pada gambar. Klik untuk menahan."
                          onFocus={() => highlight.onHover(r.def.id)}
                          onBlur={() => highlight.onHover(null)}
                          onClick={() => highlight.onPin(highlight.pinned === r.def.id ? null : r.def.id)}
                        >
                          {r.def.label}
                        </button>
                      ) : (
                        r.def.label
                      )}
                    </td>
                    <td className="r num v">
                      {r.value != null
                        ? `${r.value.toFixed(1)}${r.def.unit}`
                        : r.hidden.length
                          ? <span className="muted small">dilewati: {r.hidden.join(", ")} tidak terlihat</span>
                          : r.missing.length
                          ? <span className="muted small">perlu {r.missing.join(", ")}</span>
                          : r.needsCalibration
                            ? <span className="muted small">perlu kalibrasi</span>
                            : "–"}
                    </td>
                    <td className="r num muted">{r.norm ? `${r.norm.mean.toFixed(1)} ± ${r.norm.sd}` : "–"}</td>
                    {!compact && <td>{r.z != null && <ZBar z={r.z} />}</td>}
                    {!compact && (
                      <td className="small">
                        {r.direction ? (r.direction === "high" ? r.def.high : r.def.low) : r.value != null && r.norm ? <span className="muted">Dalam batas normal</span> : r.def.note ?? ""}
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

/**
 * Hover, focus or pin a row of the measure table to see that measurement's lines on the image.
 * `resetKey` clears the pin when the image or view changes.
 */
export function useMeasureHighlight(results: MeasureResult[], lm: Record<string, Pt | undefined>, resetKey: string) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  useEffect(() => {
    setHovered(null);
    setPinned(null);
  }, [resetKey]);
  const active = hovered ?? pinned;
  const r = active ? results.find((x) => x.def.id === active) : undefined;
  const highlight: MeasureHighlight = { active, pinned, onHover: setHovered, onPin: setPinned };
  if (!r) return { highlight, emphasis: null };
  const lines: CanvasLine[] = measureLines(r.def.id, lm);
  const value = r.value != null ? `${r.value.toFixed(1)}${r.def.unit}` : r.missing.length ? `perlu ${r.missing.join(", ")}` : "belum dihitung";
  return {
    highlight,
    emphasis: {
      lines,
      keys: r.def.requires,
      caption: (
        <>
          <b>{r.def.label}</b> <span className="num">{value}</span>
          {r.norm && <span className="muted"> · norma {r.norm.mean.toFixed(1)} ± {r.norm.sd}</span>}
        </>
      ),
    },
  };
}
