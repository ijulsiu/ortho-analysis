import { useMemo, useState } from "react";
import { ImageCanvas, type CanvasLine, type CanvasPoint } from "../components/ImageCanvas";
import { SpaceSummary } from "../components/SpaceSummary";
import { useStore, useTask } from "../hooks";
import { aiErrorMessage, aiToothPoints } from "../lib/ai";
import { analyse, archPerimeter, archWidthMeasure, archWidths, mmPerPx } from "../lib/derive";
import { catmullRom, dist, type Pt } from "../lib/geometry";
import { getImage } from "../lib/storage";
import { type Arch, MOLAR_TO_MOLAR, toothName } from "../lib/teeth";
import type { ArchModel } from "../lib/types";

type Mode = "calibrate" | "teeth" | "perimeter" | "canine" | "premolar" | "molar";
type WidthKind = "canine" | "premolar" | "molar";

const WIDTH_HINT: Record<WidthKind, string> = {
  canine: "Intercanine width: click the right then the left canine cusp tip.",
  premolar: "Interpremolar width (Pont): upper, distal pits of the first premolars; lower, contact points between first and second premolars.",
  molar: "Intermolar width (Pont): upper, mesial pits of the first molars; lower, distobuccal cusp tips of the first molars.",
};

export function ModelsTab() {
  const { visit, patient, settings, updateVisit, apiKey } = useStore();
  const [arch, setArch] = useState<Arch>("upper");
  const [mode, setMode] = useState<Mode>("teeth");
  const [cursor, setCursor] = useState<{ tooth: number; side: "m" | "d" }>({ tooth: MOLAR_TO_MOLAR.upper[0], side: "m" });
  const ai = useTask();
  const model = visit.models[arch];
  const teeth = MOLAR_TO_MOLAR[arch];
  const candidates = visit.images.filter((i) => i.kind === (arch === "upper" ? "occlusal-upper" : "occlusal-lower") || i.kind === "other");
  const img = visit.images.find((i) => i.id === model.imageId) ?? candidates[0];
  const scale = mmPerPx(model.calibration);
  const widths = archWidths(model);
  const perimeter = archPerimeter(model);
  const analysis = useMemo(() => analyse(patient, visit, settings), [patient, visit, settings]);

  const upd = (fn: (m: ArchModel) => void) => updateVisit((v) => fn(v.models[arch]));

  const switchArch = (a: Arch) => {
    setArch(a);
    setCursor({ tooth: MOLAR_TO_MOLAR[a][0], side: "m" });
  };

  const advance = (tooth: number, side: "m" | "d") => {
    if (side === "m") return setCursor({ tooth, side: "d" });
    const i = teeth.indexOf(tooth);
    if (i < teeth.length - 1) setCursor({ tooth: teeth[i + 1], side: "m" });
  };

  const onPick = (pt: Pt) => {
    if (mode === "calibrate") {
      upd((m) => {
        if (!m.calibration.p1 || m.calibration.p2) {
          m.calibration.p1 = pt;
          m.calibration.p2 = undefined;
        } else m.calibration.p2 = pt;
      });
    } else if (mode === "teeth") {
      const { tooth, side } = cursor;
      upd((m) => {
        m.points[tooth] = { ...m.points[tooth], [side]: pt };
        m.aiUnreviewed = m.aiUnreviewed.filter((t) => t !== tooth);
      });
      advance(tooth, side);
    } else if (mode === "perimeter") {
      upd((m) => void m.perimeterPoints.push(pt));
    } else {
      const k = mode;
      upd((m) => {
        const cur = m.widthPoints[k];
        m.widthPoints[k] = !cur || cur.length === 2 ? ([pt] as unknown as [Pt, Pt]) : [cur[0], pt];
      });
    }
  };

  const onMove = (key: string, pt: Pt) =>
    upd((m) => {
      const [kind, a, b] = key.split(":");
      if (kind === "cal") {
        if (a === "1") m.calibration.p1 = pt;
        else m.calibration.p2 = pt;
      } else if (kind === "t") {
        m.points[+a] = { ...m.points[+a], [b]: pt };
        m.aiUnreviewed = m.aiUnreviewed.filter((t) => t !== +a);
      } else if (kind === "p") m.perimeterPoints[+a] = pt;
      else if (kind === "w") {
        const w = m.widthPoints[a as WidthKind];
        if (w) w[+b] = pt;
      }
    });

  const points: CanvasPoint[] = [];
  const lines: CanvasLine[] = [];
  const polylines: { pts: Pt[]; color?: string }[] = [];
  const unrev = new Set(model.aiUnreviewed);
  if (mode === "calibrate") {
    [model.calibration.p1, model.calibration.p2].forEach((p, i) => p && points.push({ key: `cal:${i + 1}`, pt: p, label: `${i + 1}`, color: "#f2c14e" }));
    if (model.calibration.p1 && model.calibration.p2) lines.push({ a: model.calibration.p1, b: model.calibration.p2, color: "#f2c14e" });
  }
  for (const t of teeth) {
    const p = model.points[t];
    if (!p) continue;
    const dim = mode !== "teeth";
    if (p.m) points.push({ key: `t:${t}:m`, pt: p.m, label: dim ? undefined : `${t}m`, ai: unrev.has(t), color: dim ? "#8a939c" : undefined });
    if (p.d) points.push({ key: `t:${t}:d`, pt: p.d, label: dim ? undefined : `${t}d`, ai: unrev.has(t), color: dim ? "#8a939c" : "#ff9f5e" });
    if (p.m && p.d) lines.push({ a: p.m, b: p.d, color: unrev.has(t) ? "#c39bff" : "#ff6b5e", label: dim ? undefined : widths[t] ? `${widths[t]!.toFixed(1)}` : undefined });
  }
  if (model.perimeterPoints.length) {
    polylines.push({ pts: catmullRom(model.perimeterPoints), color: "#f2c14e" });
    if (mode === "perimeter") model.perimeterPoints.forEach((p, i) => points.push({ key: `p:${i}`, pt: p, label: `${i + 1}`, color: "#f2c14e" }));
  }
  for (const k of ["canine", "premolar", "molar"] as WidthKind[]) {
    const w = model.widthPoints[k];
    if (!w) continue;
    w.forEach((p, i) => p && points.push({ key: `w:${k}:${i}`, pt: p, label: mode === k ? `${k[0].toUpperCase()}${i + 1}` : undefined, color: "#7fd1ff" }));
    if (w[0] && w[1]) lines.push({ a: w[0], b: w[1], color: "#7fd1ff", dashed: true });
  }

  const hint =
    mode === "calibrate"
      ? "Click two marks of the ruler placed at the occlusal plane level, then enter their distance."
      : mode === "teeth"
        ? `${cursor.tooth} ${toothName(cursor.tooth)}: click the ${cursor.side === "m" ? "mesial" : "distal"} contact point (widest mesiodistal diameter).`
        : mode === "perimeter"
          ? "Arch perimeter: click from the mesial contact of the right first molar along the ideal arch line (over the contact points of well-aligned teeth, or the alveolar crest) to the mesial contact of the left first molar."
          : WIDTH_HINT[mode];

  const runAi = () =>
    ai.run(async () => {
      if (!img) return;
      const blob = await getImage(img.id);
      if (!blob) throw new Error("Image not found in local storage.");
      const found = await aiToothPoints(apiKey, settings.model, blob, arch);
      upd((m) => {
        for (const [t, p] of Object.entries(found)) {
          m.points[+t] = p;
          if (!m.aiUnreviewed.includes(+t)) m.aiUnreviewed.push(+t);
        }
      });
    }, aiErrorMessage);

  const MODES: [Mode, string][] = [
    ["calibrate", "Calibrate"],
    ["teeth", "Tooth widths"],
    ["perimeter", "Arch perimeter"],
    ["canine", "3–3 width"],
    ["premolar", "4–4 width"],
    ["molar", "6–6 width"],
  ];

  return (
    <div className="stack">
      <div className="row">
        <div className="tabs" role="tablist" style={{ marginBottom: 0 }}>
          {(["upper", "lower"] as Arch[]).map((a) => (
            <button key={a} type="button" role="tab" aria-selected={arch === a} onClick={() => switchArch(a)}>
              {a === "upper" ? "Upper arch" : "Lower arch"}
            </button>
          ))}
        </div>
        {candidates.length > 0 && (
          <label className="field">
            <span>Image</span>
            <select value={img?.id ?? ""} onChange={(e) => upd((m) => void (m.imageId = e.target.value))}>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="workspace">
        {img ? (
          <ImageCanvas
            imageId={img.id}
            width={img.width}
            height={img.height}
            points={points}
            lines={lines}
            polylines={polylines}
            onPick={onPick}
            onMovePoint={onMove}
            onSelectPoint={(key) => {
              const [k, t, s] = key.split(":");
              if (k === "t" && mode === "teeth") setCursor({ tooth: +t, side: s as "m" | "d" });
            }}
            selectedKey={mode === "teeth" ? `t:${cursor.tooth}:${cursor.side}` : null}
            hint={hint}
            toolbar={MODES.map(([m, label]) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} style={mode === m ? { borderColor: "#5ec8d1" } : undefined}>
                {label}
              </button>
            ))}
          />
        ) : (
          <div className="viewer empty">
            <div>
              <p>No {arch} occlusal image. Upload a perpendicular occlusal photo or a flatbed scan of the cast with a ruler, or type caliper widths in the table.</p>
            </div>
          </div>
        )}
        <div className="side">
          <section className="panel stack">
            <h3>Calibration</h3>
            {scale ? <p className="small"><span className="tag ok">Calibrated</span> {scale.toFixed(4)} mm/px</p> : <p className="small"><span className="tag mild">Not calibrated</span></p>}
            <label className="field">
              <span>Ruler distance (mm)</span>
              <input type="number" min={1} step={0.5} value={model.calibration.mm ?? ""} onChange={(e) => upd((m) => void (m.calibration.mm = e.target.value === "" ? undefined : +e.target.value))} />
            </label>
            <p className="small muted">Intraoral mirror photos carry perspective error of several percent. Cast scans or caliper values are more accurate; typed widths override photo widths.</p>
          </section>

          <section className="panel stack">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h3>Mesiodistal widths (mm)</h3>
              <button type="button" className="ai" disabled={ai.busy || !apiKey || !img} onClick={runAi}>{ai.busy ? "Detecting…" : "AI detect"}</button>
            </div>
            {ai.error && <p className="error small" role="alert">{ai.error}</p>}
            {model.aiUnreviewed.length > 0 && (
              <div className="callout warn small">
                AI points on {model.aiUnreviewed.join(", ")} need review.{" "}
                <button type="button" className="link" onClick={() => upd((m) => void (m.aiUnreviewed = []))}>Mark all reviewed</button>
              </div>
            )}
            <table>
              <thead>
                <tr><th>Tooth</th><th className="r">Photo</th><th className="r">Caliper</th></tr>
              </thead>
              <tbody>
                {teeth.map((t) => {
                  const p = model.points[t];
                  const photo = scale && p?.m && p?.d ? dist(p.m, p.d) * scale : null;
                  return (
                    <tr key={t} className={cursor.tooth === t && mode === "teeth" ? "mild" : ""}>
                      <td>
                        <button type="button" className="link" onClick={() => { setMode("teeth"); setCursor({ tooth: t, side: "m" }); }} title={toothName(t)}>{t}</button>
                        {unrev.has(t) && <span className="tag ai">AI</span>}
                      </td>
                      <td className="r num">{photo != null ? photo.toFixed(1) : "–"}</td>
                      <td className="r">
                        <input
                          type="number"
                          step={0.1}
                          min={0}
                          aria-label={`Caliper width ${t}`}
                          value={model.manualWidths[t] ?? ""}
                          onChange={(e) => upd((m) => {
                            if (e.target.value === "") delete m.manualWidths[t];
                            else m.manualWidths[t] = +e.target.value;
                          })}
                          style={{ width: 72 }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          <section className="panel stack">
            <h3>Arch perimeter and widths</h3>
            <p className="small">
              Measured perimeter: <b className="num">{perimeter != null ? `${perimeter.toFixed(1)} mm` : "not measured"}</b>
              {model.perimeterPoints.length > 0 && (
                <>
                  {" "}
                  <button type="button" className="link" onClick={() => upd((m) => void m.perimeterPoints.pop())}>Undo point</button>
                  <button type="button" className="link danger" onClick={() => upd((m) => void (m.perimeterPoints = []))}>Clear</button>
                </>
              )}
            </p>
            <label className="field">
              <span>Perimeter by brass wire or caliper segments (mm), overrides photo</span>
              <input type="number" step={0.1} min={0} value={model.manualPerimeter ?? ""} onChange={(e) => upd((m) => void (m.manualPerimeter = e.target.value === "" ? undefined : +e.target.value))} />
            </label>
            <div className="formgrid">
              {(["canine", "premolar", "molar"] as WidthKind[]).map((k) => (
                <label key={k} className="field">
                  <span>{k === "canine" ? "3–3" : k === "premolar" ? "4–4" : "6–6"} width (mm)</span>
                  <input
                    type="number"
                    step={0.1}
                    min={0}
                    placeholder={archWidthMeasure(model, k)?.toFixed(1) ?? ""}
                    value={model.manualArchWidths[k] ?? ""}
                    onChange={(e) => upd((m) => void (m.manualArchWidths[k] = e.target.value === "" ? undefined : +e.target.value))}
                  />
                </label>
              ))}
            </div>
            {arch === "lower" && (
              <div className="formgrid">
                <label className="field">
                  <span>Curve of Spee, right (mm)</span>
                  <input type="number" step={0.5} min={0} value={model.speeRight ?? ""} onChange={(e) => upd((m) => void (m.speeRight = e.target.value === "" ? undefined : +e.target.value))} />
                </label>
                <label className="field">
                  <span>Curve of Spee, left (mm)</span>
                  <input type="number" step={0.5} min={0} value={model.speeLeft ?? ""} onChange={(e) => upd((m) => void (m.speeLeft = e.target.value === "" ? undefined : +e.target.value))} />
                </label>
              </div>
            )}
          </section>

          <section className="panel">
            <SpaceSummary analysis={analysis} />
          </section>
        </div>
      </div>
    </div>
  );
}
