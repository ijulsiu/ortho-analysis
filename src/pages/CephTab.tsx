import { useMemo, useState } from "react";
import { ImageCanvas, type CanvasLine, type CanvasPoint } from "../components/ImageCanvas";
import { MeasureTable } from "../components/MeasureTable";
import { CvmGuide } from "../components/CvmGuide";
import { PhotoChoice } from "../components/PhotoChoice";
import { useStore, useTask } from "../hooks";
import { aiCephLandmarks, aiErrorMessage } from "../lib/ai";
import { LANDMARKS, LANDMARK_BY_ID, TRACING_LINES, type LandmarkGroup } from "../lib/ceph/landmarks";
import { analyse, mmPerPx } from "../lib/derive";
import { dist } from "../lib/geometry";
import { getImage } from "../lib/storage";
import type { CVMStage } from "../lib/types";

const CVM: [CVMStage, string][] = [
  ["CS1", "C2–C4 lower borders flat; C3, C4 trapezoid. Peak in ≥2 years."],
  ["CS2", "Concavity at C2 only. Peak within about 1 year."],
  ["CS3", "Concavities at C2 and C3; C3/C4 rectangular horizontal. Peak this year."],
  ["CS4", "Concavities at C2–C4; rectangular horizontal bodies. Peak passed within 1–2 years."],
  ["CS5", "At least one body square. Peak ended at least 1 year ago."],
  ["CS6", "At least one body rectangular vertical. Growth largely complete."],
];

const EXTEND = new Set(["SN", "FH", "Mandibular plane", "Occlusal plane", "E-line", "NA", "NB", "Facial plane", "Palatal plane"]);
const GROUPS: LandmarkGroup[] = ["Cranial base", "Maxilla", "Mandible", "Dental", "Soft tissue"];

export function CephTab() {
  const { visit, patient, settings, updateVisit, apiKey } = useStore();
  const ceph = visit.ceph;
  const cephImages = visit.images.filter((i) => i.kind === "ceph");
  const img = visit.images.find((i) => i.id === ceph.imageId) ?? cephImages[0];
  const [mode, setMode] = useState<"trace" | "calibrate">("trace");
  const firstMissing = LANDMARKS.find((l) => !ceph.landmarks[l.id])?.id ?? null;
  const [current, setCurrent] = useState<string | null>(firstMissing);
  const [replaceAll, setReplaceAll] = useState(false);
  const ai = useTask();
  const analysis = useMemo(() => analyse(patient, visit, settings), [patient, visit, settings]);
  const scale = mmPerPx(ceph.calibration);
  const unreviewed = new Set(ceph.aiUnreviewed);

  if (!img) {
    return (
      <div className="panel empty-state stack">
        <h2>No lateral cephalogram for this visit</h2>
        {visit.images.length ? (
          <>
            <p>Which image is the lateral cephalogram?</p>
            <div className="viewer empty" style={{ height: "auto", padding: 16 }}>
              <div className="thumb-picks" style={{ width: "100%" }}>
                {visit.images.map((im) => (
                  <PhotoChoice
                    key={im.id}
                    img={im}
                    onPick={() =>
                      updateVisit((v) => {
                        const x = v.images.find((i) => i.id === im.id);
                        if (x) x.kind = "ceph";
                        v.ceph.imageId = im.id;
                      })
                    }
                  />
                ))}
              </div>
            </div>
          </>
        ) : (
          <p>Upload it on the Records tab.</p>
        )}
      </div>
    );
  }

  const placed = Object.keys(ceph.landmarks).length;

  const nextAfter = (id: string, lm: Record<string, unknown>) => {
    const i = LANDMARKS.findIndex((l) => l.id === id);
    const after = [...LANDMARKS.slice(i + 1), ...LANDMARKS.slice(0, i)].find((l) => !lm[l.id] && l.id !== id);
    return after?.id ?? null;
  };

  const onPick = (pt: { x: number; y: number }) => {
    if (mode === "calibrate") {
      updateVisit((v) => {
        const c = v.ceph.calibration;
        if (!c.p1 || (c.p1 && c.p2)) {
          c.p1 = pt;
          c.p2 = undefined;
        } else c.p2 = pt;
      });
      return;
    }
    if (!current) return;
    const id = current;
    updateVisit((v) => {
      v.ceph.landmarks[id] = pt;
      v.ceph.aiUnreviewed = v.ceph.aiUnreviewed.filter((x) => x !== id);
    });
    setCurrent(nextAfter(id, { ...ceph.landmarks, [id]: pt }));
  };

  const points: CanvasPoint[] =
    mode === "calibrate"
      ? [ceph.calibration.p1, ceph.calibration.p2].flatMap((p, i) => (p ? [{ key: `cal${i + 1}`, pt: p, label: `${i + 1}`, color: "#f2c14e" }] : []))
      : Object.entries(ceph.landmarks).map(([id, pt]) => ({ key: id, pt, label: id, ai: unreviewed.has(id) }));

  const lines: CanvasLine[] =
    mode === "calibrate"
      ? ceph.calibration.p1 && ceph.calibration.p2
        ? [{ a: ceph.calibration.p1, b: ceph.calibration.p2, color: "#f2c14e" }]
        : []
      : TRACING_LINES.flatMap(([a, b, label]) => {
          const pa = ceph.landmarks[a];
          const pb = ceph.landmarks[b];
          if (!pa || !pb) return [];
          return [{ a: pa, b: pb, label, extend: EXTEND.has(label), dashed: label === "" || label === "Y-axis", color: label === "E-line" ? "#f2c14e" : undefined }];
        });

  const runAi = () =>
    ai.run(async () => {
      const blob = await getImage(img.id);
      if (!blob) throw new Error("Image not found in local storage.");
      const found = await aiCephLandmarks(apiKey, settings.model, blob);
      updateVisit((v) => {
        const added: string[] = [];
        for (const [id, pt] of Object.entries(found)) {
          if (!replaceAll && v.ceph.landmarks[id]) continue;
          v.ceph.landmarks[id] = pt;
          added.push(id);
        }
        v.ceph.aiUnreviewed = Array.from(new Set([...v.ceph.aiUnreviewed, ...added]));
      });
    }, aiErrorMessage);

  const hint =
    mode === "calibrate"
      ? !ceph.calibration.p1 || ceph.calibration.p2
        ? "Calibration: click the first mark of a known distance on the ruler."
        : "Calibration: click the second mark."
      : current
        ? (
            <>
              <b>{current}</b> · {LANDMARK_BY_ID[current].name}: {LANDMARK_BY_ID[current].hint}
            </>
          )
        : "All landmarks placed. Drag a point to adjust it, or select it in the list and use the arrow keys.";

  return (
    <div className="workspace">
      <ImageCanvas
        imageId={img.id}
        width={img.width}
        height={img.height}
        points={points}
        lines={lines}
        selectedKey={mode === "trace" ? current : null}
        onPick={onPick}
        onSelectPoint={(k) => mode === "trace" && setCurrent(k)}
        onMovePoint={(key, pt) =>
          updateVisit((v) => {
            if (key === "cal1") v.ceph.calibration.p1 = pt;
            else if (key === "cal2") v.ceph.calibration.p2 = pt;
            else {
              v.ceph.landmarks[key] = pt;
              v.ceph.aiUnreviewed = v.ceph.aiUnreviewed.filter((x) => x !== key);
            }
          })
        }
        hint={hint}
        toolbar={
          <>
            <button type="button" aria-pressed={mode === "trace"} onClick={() => setMode("trace")} style={mode === "trace" ? { borderColor: "#5ec8d1" } : undefined}>
              Trace
            </button>
            <button type="button" aria-pressed={mode === "calibrate"} onClick={() => setMode("calibrate")} style={mode === "calibrate" ? { borderColor: "#f2c14e" } : undefined}>
              Calibrate
            </button>
          </>
        }
      />
      <div className="side">
        {cephImages.length > 1 && (
          <label className="field panel">
            <span>Cephalogram</span>
            <select value={img.id} onChange={(e) => updateVisit((v) => void (v.ceph.imageId = e.target.value))}>
              {cephImages.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
        )}

        <section className="panel stack">
          <h3>Calibration</h3>
          {scale ? (
            <p className="small"><span className="tag ok">Calibrated</span> {scale.toFixed(4)} mm/px</p>
          ) : (
            <p className="small"><span className="tag mild">Not calibrated</span> Millimetre measures are hidden until calibrated.</p>
          )}
          <div className="row">
            <label className="field">
              <span>Distance between points (mm)</span>
              <input
                type="number"
                min={1}
                step={0.5}
                value={ceph.calibration.mm ?? ""}
                onChange={(e) => updateVisit((v) => void (v.ceph.calibration.mm = e.target.value === "" ? undefined : +e.target.value))}
              />
            </label>
            <label className="field">
              <span>Magnification %</span>
              <input
                type="number"
                min={0}
                max={20}
                step={0.5}
                value={ceph.calibration.magnificationPct ?? 0}
                onChange={(e) => updateVisit((v) => void (v.ceph.calibration.magnificationPct = +e.target.value))}
              />
            </label>
          </div>
          <p className="small muted">
            Switch to Calibrate and click two ruler marks a known distance apart (for example 10 mm on the nasion-relator ruler). Leave magnification at 0 when the
            ruler sits in the midsagittal plane{ceph.calibration.p1 && ceph.calibration.p2 ? `; current span ${dist(ceph.calibration.p1, ceph.calibration.p2).toFixed(0)} px` : ""}.
          </p>
        </section>

        <section className="panel stack">
          <h3>Landmarks {placed}/{LANDMARKS.length}</h3>
          <div className="row">
            <button type="button" className="ai" disabled={ai.busy || !apiKey} onClick={runAi}>
              {ai.busy ? "Locating landmarks…" : "AI auto-trace"}
            </button>
            <label className="check small">
              <input type="checkbox" checked={replaceAll} onChange={(e) => setReplaceAll(e.target.checked)} /> Replace placed points
            </label>
          </div>
          {!apiKey && <p className="small muted">Add an API key in Settings to use AI auto-trace.</p>}
          {ai.error && <p className="error small" role="alert">{ai.error}</p>}
          {unreviewed.size > 0 && (
            <div className="callout warn small">
              {unreviewed.size} AI points (purple) need review. Moving a point marks it reviewed.{" "}
              <button type="button" className="link" onClick={() => updateVisit((v) => void (v.ceph.aiUnreviewed = []))}>Mark all reviewed</button>
            </div>
          )}
          {GROUPS.map((g) => (
            <div key={g}>
              <h4>{g}</h4>
              <ul className="lmlist">
                {LANDMARKS.filter((l) => l.group === g).map((l) => {
                  const set = !!ceph.landmarks[l.id];
                  return (
                    <li key={l.id}>
                      <button type="button" aria-current={current === l.id} onClick={() => { setMode("trace"); setCurrent(l.id); }} title={l.hint}>
                        <b>{l.id}</b>
                        <span>{l.name}</span>
                        <span className={`dot ${set ? (unreviewed.has(l.id) ? "ai" : "set") : ""}`} aria-label={set ? "placed" : "not placed"} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          <div className="row">
            <button
              type="button"
              className="danger"
              disabled={!current || !ceph.landmarks[current]}
              onClick={() => current && updateVisit((v) => void delete v.ceph.landmarks[current])}
            >
              Remove {current ?? "point"}
            </button>
          </div>
        </section>

        <section className="panel stack">
          <h3>Skeletal maturity (CVM)</h3>
          <select aria-label="Cervical vertebral maturation stage" value={ceph.cvm ?? ""} onChange={(e) => updateVisit((v) => void (v.ceph.cvm = (e.target.value || undefined) as CVMStage | undefined))}>
            <option value="">Not assessed</option>
            {CVM.map(([s, d]) => (
              <option key={s} value={s}>{s}: {d}</option>
            ))}
          </select>
          <CvmGuide value={ceph.cvm} onPick={(st) => updateVisit((v) => void (v.ceph.cvm = st))} />
        </section>

        <section className="panel">
          <h3>Measurements</h3>
          <MeasureTable results={analysis.ceph} compact />
        </section>
      </div>
    </div>
  );
}
