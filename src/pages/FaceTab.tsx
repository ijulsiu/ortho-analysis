import { useEffect, useMemo, useState } from "react";
import { ImageCanvas, type CanvasLine, type CanvasPoint } from "../components/ImageCanvas";
import { MeasureTable, useMeasureHighlight } from "../components/MeasureTable";
import { PhotoChoice } from "../components/PhotoChoice";
import { FaceDiagram, FaceGuideCard, faceGuideText, useHoverGuide } from "../components/PointGuide";
import { useStore } from "../hooks";
import { analyse } from "../lib/derive";
import { FACE_IMAGE_KINDS, FACE_LANDMARKS, FACE_LINES, INTERCANTHAL_MM, type FacePhoto, type FaceView, emptyFace, faceOf, faceScale, frontalAxes } from "../lib/face";
import { type Pt, dist } from "../lib/geometry";
import { IMAGE_KIND_LABEL, type Visit } from "../lib/types";

const VIEW_LABEL: Record<FaceView, string> = { profile: "Profil", frontal: "Frontal" };

type UndoEntry = { label: string; restore: (v: Visit) => void; select?: string };

export function FaceTab() {
  const { visit, patient, settings, updateVisit } = useStore();
  const [view, setView] = useState<FaceView>("profile");
  const [calibrating, setCalibrating] = useState(false);
  const face = faceOf(visit);
  const photo = face[view];
  const defs = FACE_LANDMARKS[view];
  const kinds = FACE_IMAGE_KINDS[view];
  const candidates = visit.images.filter((i) => kinds.includes(i.kind));
  const img = visit.images.find((i) => i.id === photo.imageId) ?? candidates[0];
  const hidden = new Set(photo.notVisible ?? []);
  const firstMissing = (p: FacePhoto) => FACE_LANDMARKS[view].find((l) => !p.landmarks[l.id] && !(p.notVisible ?? []).includes(l.id))?.id ?? null;
  const [current, setCurrent] = useState<string | null>(firstMissing(photo));
  const [undo, setUndo] = useState<UndoEntry[]>([]);
  const hover = useHoverGuide();
  const analysis = useMemo(() => analyse(patient, visit, settings), [patient, visit, settings]);
  const scale = faceScale(photo, view);
  const results = view === "profile" ? analysis.face.profile : analysis.face.frontal;
  const mh = useMeasureHighlight(results, photo.landmarks, `${visit.id}:${view}:${img?.id}`);

  // a new view or photo starts at its first open point, with its own undo history
  useEffect(() => {
    setUndo([]);
    setCurrent(firstMissing(faceOf(visit)[view]));
    setCalibrating(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visit.id, view, img?.id]);

  /** change this view's photo record, creating the face record on first use */
  const updPhoto = (fn: (p: FacePhoto, v: Visit) => void) =>
    updateVisit((v) => {
      v.face ??= emptyFace();
      fn(v.face[view], v);
    });

  const modes = (
    <>
      {(["profile", "frontal"] as FaceView[]).map((vw) => (
        <button key={vw} type="button" aria-pressed={view === vw && !calibrating} onClick={() => { setView(vw); setCalibrating(false); }}>
          {VIEW_LABEL[vw]}
        </button>
      ))}
      <button type="button" aria-pressed={calibrating} onClick={() => setCalibrating(true)}>Kalibrasi</button>
    </>
  );

  if (!img) {
    return (
      <div className="stack">
        <div className="row" role="group" aria-label="Jenis foto">
          {(["profile", "frontal"] as FaceView[]).map((vw) => (
            <button key={vw} type="button" aria-pressed={view === vw} className={view === vw ? "primary" : ""} onClick={() => setView(vw)}>Foto {VIEW_LABEL[vw].toLowerCase()}</button>
          ))}
        </div>
        <div className="panel empty-state stack">
          <h2>Belum ada foto {view === "profile" ? "profil" : "frontal"} untuk kunjungan ini</h2>
          {visit.images.length ? (
            <>
              <p>Gambar mana yang merupakan {IMAGE_KIND_LABEL[kinds[0]].toLowerCase()}?</p>
              <div className="viewer empty" style={{ height: "auto", padding: 16 }}>
                <div className="thumb-picks" style={{ width: "100%" }}>
                  {visit.images.map((im) => (
                    <PhotoChoice
                      key={im.id}
                      img={im}
                      onPick={() =>
                        updateVisit((v) => {
                          const x = v.images.find((i) => i.id === im.id);
                          if (x) x.kind = kinds[0];
                          v.face ??= emptyFace();
                          v.face[view].imageId = im.id;
                        })
                      }
                    />
                  ))}
                </div>
              </div>
            </>
          ) : (
            <p>Unggah foto ekstraoral di tab Data & foto.</p>
          )}
        </div>
      </div>
    );
  }

  const placed = Object.keys(photo.landmarks).length;

  const nextAfter = (id: string, lm: Record<string, unknown>) => {
    const i = defs.findIndex((l) => l.id === id);
    return [...defs.slice(i + 1), ...defs.slice(0, i)].find((l) => !lm[l.id] && !hidden.has(l.id) && l.id !== id)?.id ?? null;
  };

  const onPick = (pt: Pt) => {
    if (calibrating) {
      const prev = structuredClone(photo.calibration);
      setUndo((u) => [...u, { label: "kalibrasi", restore: (v) => void (v.face![view].calibration = prev) }]);
      updPhoto((p) => {
        const c = p.calibration;
        if (!c.p1 || c.p2) {
          c.p1 = pt;
          c.p2 = undefined;
        } else c.p2 = pt;
      });
      return;
    }
    if (!current) return;
    const id = current;
    const prev = photo.landmarks[id];
    const wasHidden = hidden.has(id);
    setUndo((u) => [
      ...u,
      {
        label: id,
        select: id,
        restore: (v) => {
          const p = v.face![view];
          if (prev) p.landmarks[id] = prev;
          else delete p.landmarks[id];
          if (wasHidden) p.notVisible = [...(p.notVisible ?? []), id];
        },
      },
    ]);
    updPhoto((p) => {
      p.landmarks[id] = pt;
      p.notVisible = (p.notVisible ?? []).filter((x) => x !== id);
    });
    setCurrent(nextAfter(id, { ...photo.landmarks, [id]: pt }));
  };

  const undoLast = () => {
    const last = undo[undo.length - 1];
    if (!last) return;
    setUndo(undo.slice(0, -1));
    updateVisit(last.restore);
    if (last.select) {
      setCalibrating(false);
      setCurrent(last.select);
    }
  };

  const toggleHidden = () => {
    if (!current) return;
    const id = current;
    const prevPt = photo.landmarks[id];
    const wasHidden = hidden.has(id);
    setUndo((u) => [
      ...u,
      {
        label: `${id} tidak terlihat`,
        select: id,
        restore: (v) => {
          const p = v.face![view];
          if (prevPt) p.landmarks[id] = prevPt;
          const rest = (p.notVisible ?? []).filter((x) => x !== id);
          p.notVisible = wasHidden ? [...rest, id] : rest;
        },
      },
    ]);
    updPhoto((p) => {
      const rest = (p.notVisible ?? []).filter((x) => x !== id);
      if (wasHidden) p.notVisible = rest;
      else {
        p.notVisible = [...rest, id];
        delete p.landmarks[id];
      }
    });
    if (!wasHidden) setCurrent(nextAfter(id, { ...photo.landmarks, [id]: undefined }));
  };

  const cal = photo.calibration;
  const points: CanvasPoint[] = calibrating
    ? [cal.p1, cal.p2].flatMap((p, i) => (p ? [{ key: `cal${i + 1}`, pt: p, label: `${i + 1}`, color: "#f2c14e" }] : []))
    : Object.entries(photo.landmarks).map(([id, pt]) => ({ key: id, pt, label: id }));

  let lines: CanvasLine[] = [];
  if (calibrating) {
    if (cal.p1 && cal.p2) lines = [{ a: cal.p1, b: cal.p2, color: "#f2c14e" }];
  } else {
    lines = FACE_LINES[view].flatMap(([a, b, label]) => {
      const pa = photo.landmarks[a];
      const pb = photo.landmarks[b];
      if (!pa || !pb) return [];
      return [{ a: pa, b: pb, label: label || undefined, extend: label === "E-line" || label === "Sn–Pg'", dashed: !label, color: label === "E-line" ? "#f2c14e" : undefined }];
    });
    if (view === "frontal") {
      const { v, mid } = frontalAxes(photo.landmarks);
      if (mid && photo.landmarks.EnR && photo.landmarks.EnL) {
        const L = Math.max(img.width, img.height);
        lines.push({ a: { x: mid.x - v.x * L * 0.4, y: mid.y - v.y * L * 0.4 }, b: { x: mid.x + v.x * L * 0.6, y: mid.y + v.y * L * 0.6 }, label: "Garis tengah wajah", dashed: true });
      }
    }
  }

  const g = current ? faceGuideText(view, current) : null;
  const hint = calibrating
    ? !cal.p1 || cal.p2
      ? "Kalibrasi: klik tanda pertama dari jarak yang diketahui pada penggaris di foto."
      : "Kalibrasi: klik tanda kedua."
    : g
      ? (
          <>
            <b>{g.title}</b>: {g.what} <b>Cara:</b> {g.how}
          </>
        )
      : "Semua titik sudah ditempatkan. Seret titik untuk menyesuaikan.";

  return (
    <div className="workspace">
      <ImageCanvas
        imageId={img.id}
        width={img.width}
        height={img.height}
        points={points}
        lines={lines}
        emphasis={calibrating ? null : mh.emphasis}
        selectedKey={calibrating ? null : current}
        onPick={onPick}
        onSelectPoint={(k) => !calibrating && setCurrent(k)}
        onMovePoint={(key, pt) =>
          updPhoto((p) => {
            if (key === "cal1") p.calibration.p1 = pt;
            else if (key === "cal2") p.calibration.p2 = pt;
            else p.landmarks[key] = pt;
          })
        }
        hint={hint}
        guide={!calibrating && current ? <FaceDiagram view={view} id={current} /> : undefined}
        onUndo={undoLast}
        canUndo={undo.length > 0}
        undoLabel={undo[undo.length - 1]?.label}
        onStep={(dir) => {
          const i = defs.findIndex((l) => l.id === current);
          const n = defs.length;
          setCalibrating(false);
          setCurrent(defs[(((i < 0 ? (dir > 0 ? -1 : 0) : i) + dir) % n + n) % n].id);
        }}
        modes={modes}
      />
      <div className="side">
        {candidates.length > 1 && (
          <label className="field panel">
            <span>Foto {VIEW_LABEL[view].toLowerCase()}</span>
            <select value={img.id} onChange={(e) => updPhoto((p) => void (p.imageId = e.target.value))}>
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>{c.name} ({IMAGE_KIND_LABEL[c.kind]})</option>
              ))}
            </select>
          </label>
        )}

        <section className="panel stack">
          <h3>
            Titik {VIEW_LABEL[view].toLowerCase()} {placed}/{defs.length}
            {hidden.size > 0 && <span className="muted small"> · {hidden.size} tidak terlihat</span>}
          </h3>
          <p className="small muted">
            {view === "profile"
              ? "Foto profil pada posisi kepala natural, pandangan lurus ke depan, gigi beroklusi, bibir rileks."
              : "Foto frontal lurus ke kamera, kepala tidak miring, bibir rileks. Untuk garis tengah gigi pakai foto senyum."}
          </p>
          <ul className="lmlist">
            {defs.map((l) => {
              const set = !!photo.landmarks[l.id];
              return (
                <li key={l.id}>
                  <button type="button" aria-current={current === l.id} onClick={() => { setCalibrating(false); setCurrent(l.id); }} {...hover.bind(() => <FaceGuideCard view={view} id={l.id} />)}>
                    <b>{l.id}</b>
                    <span>{l.name}{l.optional && <span className="muted"> (opsional)</span>}</span>
                    <span className={`dot ${set ? "set" : hidden.has(l.id) ? "nv" : ""}`} aria-label={set ? "sudah ditempatkan" : hidden.has(l.id) ? "tidak terlihat" : "belum ditempatkan"} />
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="row">
            <button type="button" className="danger" disabled={!current || !photo.landmarks[current]} onClick={() => current && updPhoto((p) => void delete p.landmarks[current])}>
              Hapus {current ?? "titik"}
            </button>
            <button type="button" disabled={!current} onClick={toggleHidden} aria-pressed={!!current && hidden.has(current)}>
              {current && hidden.has(current) ? `${current} terlihat lagi` : `${current ?? "Titik"} tidak terlihat`}
            </button>
          </div>
        </section>

        <details className="panel fold" open={!scale}>
          <summary>
            <h3>Skala foto</h3>
            {scale ? (
              <span className="tag ok">{scale.source === "ruler" ? "Penggaris" : "Perkiraan"}</span>
            ) : (
              <span className="tag mild">Tanpa skala</span>
            )}
          </summary>
          <p className="small">Sudut dan proporsi tidak butuh skala. Jarak milimeter (E-line, deviasi garis tengah) hanya muncul setelah ada skala.</p>
          <label className="field">
            <span>Jarak antar titik kalibrasi (mm)</span>
            <input type="number" min={1} step={0.5} value={cal.mm ?? ""} onChange={(e) => updPhoto((p) => void (p.calibration.mm = e.target.value === "" ? undefined : +e.target.value))} />
          </label>
          <p className="small muted">
            Pilih Kalibrasi lalu klik dua tanda pada penggaris yang ditempel setinggi wajah{cal.p1 && cal.p2 ? `; jarak saat ini ${dist(cal.p1, cal.p2).toFixed(0)} px` : ""}.
          </p>
          {view === "frontal" && (
            <label className="check small">
              <input type="checkbox" checked={!!photo.estimateScale} onChange={(e) => updPhoto((p) => void (p.estimateScale = e.target.checked || undefined))} /> Tanpa penggaris: perkirakan skala dari
              jarak interkantal rata-rata {INTERCANTHAL_MM} mm (kasar, ±3 mm)
            </label>
          )}
        </details>

        <details className="panel fold" open>
          <summary>
            <h3>Pengukuran</h3>
          </summary>
          <MeasureTable results={results} compact highlight={mh.highlight} />
          {results.some((r) => r.value != null) && <p className="small muted">Arahkan kursor atau klik nama ukuran untuk melihat garisnya pada foto.</p>}
          {!results.some((r) => r.value != null) && <p className="small muted">Belum ada nilai. Tempatkan titik di daftar atas.</p>}
        </details>
      </div>
      {hover.popover}
    </div>
  );
}
