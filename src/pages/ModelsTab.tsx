import { useMemo, useState } from "react";
import { ImageCanvas, type CanvasLine, type CanvasPoint } from "../components/ImageCanvas";
import { SpaceSummary } from "../components/SpaceSummary";
import { useImageUrl, useStore, useTask } from "../hooks";
import { aiErrorMessage, aiToothPoints } from "../lib/ai";
import { analyse, archPerimeter, archScale, archWidthMeasure, archWidths, perspectiveCheck } from "../lib/derive";
import { catmullRom, dist, type Pt } from "../lib/geometry";
import { getImage } from "../lib/storage";
import { type Arch, MOLAR_TO_MOLAR, toothName } from "../lib/teeth";
import { IMAGE_KIND_LABEL, type ArchModel, type ImageRef } from "../lib/types";

type Mode = "calibrate" | "teeth" | "perimeter" | "canine" | "premolar" | "molar";
type WidthKind = "canine" | "premolar" | "molar";

const WIDTH_HINT: Record<WidthKind, string> = {
  canine: "Intercanine width: click the right then the left canine cusp tip.",
  premolar: "Interpremolar width (Pont): upper, distal pits of the first premolars; lower, contact points between first and second premolars.",
  molar: "Intermolar width (Pont): upper, mesial pits of the first molars; lower, distobuccal cusp tips of the first molars.",
};

function PhotoChoice({ img, onPick }: { img: ImageRef; onPick: () => void }) {
  const url = useImageUrl(img.id);
  return (
    <button type="button" className="thumb-pick" onClick={onPick}>
      {url ? <img src={url} alt="" /> : <span className="muted small">Loading</span>}
      <span className="small">{img.name}</span>
      <span className="small muted">{IMAGE_KIND_LABEL[img.kind]}</span>
    </button>
  );
}

export function ModelsTab() {
  const { visit, patient, settings, updateVisit, apiKey } = useStore();
  const [arch, setArch] = useState<Arch>("upper");
  const [mode, setMode] = useState<Mode>("teeth");
  const [cursor, setCursor] = useState<{ tooth: number; side: "m" | "d" }>({ tooth: MOLAR_TO_MOLAR.upper[0], side: "m" });
  const ai = useTask();
  const model = visit.models[arch];
  const teeth = MOLAR_TO_MOLAR[arch];
  const occlusalKind = arch === "upper" ? "occlusal-upper" : "occlusal-lower";
  const photos = visit.images.filter((i) => i.kind !== "ceph" && i.kind !== "pano");
  const candidates = [...photos.filter((i) => i.kind === occlusalKind), ...photos.filter((i) => i.kind !== occlusalKind)];
  const img = visit.images.find((i) => i.id === model.imageId) ?? photos.find((i) => i.kind === occlusalKind);
  const scaleInfo = archScale(model);
  const scale = scaleInfo?.k ?? null;
  const persp = perspectiveCheck(model, arch);
  const [showCaliper, setShowCaliper] = useState(Object.keys(model.manualWidths).length > 0);
  const pickImage = (id: string) =>
    updateVisit((v) => {
      v.models[arch].imageId = id;
      const im = v.images.find((i) => i.id === id);
      if (im && !im.kind.startsWith("occlusal")) im.kind = occlusalKind;
    });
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
        {img && candidates.length > 1 && (
          <label className="field">
            <span>{arch === "upper" ? "Upper" : "Lower"} occlusal photo</span>
            <select value={img.id} onChange={(e) => pickImage(e.target.value)}>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({IMAGE_KIND_LABEL[c.kind]})</option>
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
          <div className="viewer empty" style={{ overflow: "auto" }}>
            {photos.length ? (
              <div className="stack" style={{ padding: 16 }}>
                <p>Which photo is the {arch} occlusal view? Tooth sizes are traced on it.</p>
                <div className="thumb-picks">
                  {photos.map((p) => <PhotoChoice key={p.id} img={p} onPick={() => pickImage(p.id)} />)}
                </div>
              </div>
            ) : (
              <p>No photos yet. Upload the {arch} occlusal photo on the Records tab.</p>
            )}
          </div>
        )}
        <div className="side">
          <section className="panel stack">
            <h3>Photo scale</h3>
            {scaleInfo ? (
              <p className="small">
                <span className={`tag ${scaleInfo.source === "estimate" ? "mild" : "ok"}`}>
                  {scaleInfo.source === "ruler" ? "Ruler" : scaleInfo.source === "tooth" ? `Measured tooth ${model.refTooth?.tooth}` : "Estimated"}
                </span>{" "}
                {scaleInfo.k.toFixed(4)} mm/px
              </p>
            ) : (
              <p className="small"><span className="tag mild">No scale yet</span> Widths in mm appear once the photo has a scale.</p>
            )}
            <details open={!scaleInfo || scaleInfo.source === "ruler"}>
              <summary className="small">Ruler in the photo (most accurate)</summary>
              <label className="field">
                <span>Ruler distance (mm)</span>
                <input type="number" min={1} step={0.5} value={model.calibration.mm ?? ""} onChange={(e) => upd((m) => void (m.calibration.mm = e.target.value === "" ? undefined : +e.target.value))} />
              </label>
              <p className="small muted">Use Calibrate and click two ruler marks held at the level of the occlusal plane.</p>
            </details>
            <details open={scaleInfo?.source === "tooth"}>
              <summary className="small">No ruler: one tooth measured with a caliper</summary>
              <div className="row">
                <label className="field">
                  <span>Tooth</span>
                  <select value={model.refTooth?.tooth ?? ""} onChange={(e) => upd((m) => void (m.refTooth = e.target.value ? { tooth: +e.target.value, mm: m.refTooth?.mm ?? 0 } : undefined))}>
                    <option value="">Choose</option>
                    {teeth.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
                <label className="field">
                  <span>Width (mm)</span>
                  <input type="number" min={0} step={0.1} value={model.refTooth?.mm || ""} disabled={!model.refTooth} onChange={(e) => upd((m) => void (m.refTooth = { tooth: m.refTooth!.tooth, mm: +e.target.value }))} />
                </label>
              </div>
              <p className="small muted">Pick a tooth near the middle of the arch that is traced on the photo, ideally a premolar.</p>
            </details>
            <label className="small check">
              <input type="checkbox" checked={!!model.estimateScale} onChange={(e) => upd((m) => void (m.estimateScale = e.target.checked || undefined))} /> No ruler and no measured tooth:
              estimate the scale from average tooth sizes
            </label>
            {persp && Math.abs(persp.shortfall) > 0.15 && (
              <div className="callout warn small">
                This photo looks oblique. The first molars trace at {persp.observed.toFixed(2)}× the width of the central incisors; about {persp.expected.toFixed(2)}× is
                expected. {persp.shortfall > 0
                  ? `The posterior teeth look about ${(persp.shortfall * 100).toFixed(0)}% too small next to the incisors.`
                  : `The incisors look about ${((1 - 1 / (1 - persp.shortfall)) * 100).toFixed(0)}% too small next to the molars.`}{" "}
                Single tooth widths and Bolton are unreliable from this photo; alignment and arch length discrepancy are less affected. Retake with an occlusal mirror
                held perpendicular to the occlusal plane, or measure the affected teeth with a caliper.
              </div>
            )}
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
                <tr><th>Tooth</th><th className="r">From photo</th>{showCaliper && <th className="r">Caliper override</th>}</tr>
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
                      <td className="r num">{photo != null ? photo.toFixed(1) : p?.m && p?.d ? <span className="small muted">needs scale</span> : "–"}</td>
                      {showCaliper && <td className="r">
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
                      </td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <label className="small check">
              <input type="checkbox" checked={showCaliper} onChange={(e) => setShowCaliper(e.target.checked)} /> Show caliper override column (a typed value replaces the photo width
              for that tooth)
            </label>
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
