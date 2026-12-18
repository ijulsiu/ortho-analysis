import { useEffect, useMemo, useState } from "react";
import { ImageCanvas, type CanvasLine, type CanvasPoint } from "../components/ImageCanvas";
import { MeasureTable, useMeasureHighlight } from "../components/MeasureTable";
import { CvmGuide } from "../components/CvmGuide";
import { PhotoChoice } from "../components/PhotoChoice";
import { CephDiagram, CephGuideCard, cephGuideText, useHoverGuide } from "../components/PointGuide";
import { useStore, useTask } from "../hooks";
import { aiCephLandmarks, aiErrorMessage } from "../lib/ai";
import { LANDMARKS, LANDMARK_BY_ID, LANDMARK_GROUP_LABEL, type LandmarkGroup } from "../lib/ceph/landmarks";
import { CONTOUR_COLOR, cephContours, tracingSegments } from "../lib/ceph/overlay";
import { analyse, mmPerPx } from "../lib/derive";
import { dist } from "../lib/geometry";
import { getImage } from "../lib/storage";
import type { CVMStage, Visit } from "../lib/types";
import type { Focus } from "../lib/diagnosis";

const CVM: [CVMStage, string][] = [
  ["CS1", "Tepi bawah C2–C4 datar; C3, C4 trapesium. Puncak dalam ≥2 tahun."],
  ["CS2", "Cekungan hanya pada C2. Puncak dalam sekitar 1 tahun."],
  ["CS3", "Cekungan pada C2 dan C3; C3/C4 persegi panjang horizontal. Puncak tahun ini."],
  ["CS4", "Cekungan pada C2–C4; korpus persegi panjang horizontal. Puncak lewat dalam 1–2 tahun terakhir."],
  ["CS5", "Minimal satu korpus bujur sangkar. Puncak berakhir minimal 1 tahun lalu."],
  ["CS6", "Minimal satu korpus persegi panjang vertikal. Pertumbuhan hampir selesai."],
];

const GROUPS: LandmarkGroup[] = ["Cranial base", "Maxilla", "Mandible", "Dental", "Soft tissue"];

export function CephTab({ focus }: { focus?: Focus | null }) {
  const { visit, patient, settings, updateVisit, apiKey } = useStore();
  const ceph = visit.ceph;
  const cephImages = visit.images.filter((i) => i.kind === "ceph");
  const img = visit.images.find((i) => i.id === ceph.imageId) ?? cephImages[0];
  const [mode, setMode] = useState<"trace" | "calibrate">("trace");
  const hidden = new Set(ceph.notVisible ?? []);
  const firstMissing = LANDMARKS.find((l) => !ceph.landmarks[l.id] && !hidden.has(l.id))?.id ?? null;
  const [current, setCurrent] = useState<string | null>(firstMissing);
  const [replaceAll, setReplaceAll] = useState(false);
  const [contours, setContoursState] = useState(() => localStorage.getItem("ortho-contours") !== "off");
  const setContours = (on: boolean) => {
    localStorage.setItem("ortho-contours", on ? "on" : "off");
    setContoursState(on);
  };
  const ai = useTask();
  const hover = useHoverGuide();
  /** points placed in this session, newest last; each entry puts back what was there before */
  const [undo, setUndo] = useState<{ label: string; restore: (v: Visit) => void; select?: string }[]>([]);
  const analysis = useMemo(() => analyse(patient, visit, settings), [patient, visit, settings]);
  const scale = mmPerPx(ceph.calibration);
  const unreviewed = new Set(ceph.aiUnreviewed);
  const mh = useMeasureHighlight(analysis.ceph, ceph.landmarks, `${visit.id}:${img?.id}`);
  // a data gap clicked in the report opens here on the point to fix
  useEffect(() => {
    if (!focus) return;
    if (focus.calibrate) setMode("calibrate");
    else if (focus.landmark) {
      setMode("trace");
      setCurrent(focus.landmark);
    }
  }, [focus]);
  // undo entries belong to one visit and one image
  useEffect(() => setUndo([]), [visit.id, img?.id]);
  const undoLast = () => {
    const last = undo[undo.length - 1];
    if (!last) return;
    setUndo(undo.slice(0, -1));
    updateVisit(last.restore);
    if (last.select) {
      setMode("trace");
      setCurrent(last.select);
    }
  };

  if (!img) {
    return (
      <div className="panel empty-state stack">
        <h2>Belum ada sefalogram lateral untuk kunjungan ini</h2>
        {visit.images.length ? (
          <>
            <p>Gambar mana yang merupakan sefalogram lateral?</p>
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
          <p>Unggah di tab Data & foto.</p>
        )}
      </div>
    );
  }

  const placed = Object.keys(ceph.landmarks).length;

  const nextAfter = (id: string, lm: Record<string, unknown>) => {
    const i = LANDMARKS.findIndex((l) => l.id === id);
    const after = [...LANDMARKS.slice(i + 1), ...LANDMARKS.slice(0, i)].find((l) => !lm[l.id] && !hidden.has(l.id) && l.id !== id);
    return after?.id ?? null;
  };

  const toggleHidden = () => {
    if (!current) return;
    const id = current;
    const prevPt = ceph.landmarks[id];
    const wasHidden = hidden.has(id);
    setUndo((u) => [
      ...u,
      {
        label: `${id} tidak terlihat`,
        select: id,
        restore: (v) => {
          if (prevPt) v.ceph.landmarks[id] = prevPt;
          v.ceph.notVisible = wasHidden ? [...(v.ceph.notVisible ?? []).filter((x) => x !== id), id] : (v.ceph.notVisible ?? []).filter((x) => x !== id);
        },
      },
    ]);
    updateVisit((v) => {
      const list = (v.ceph.notVisible ?? []).filter((x) => x !== id);
      if (wasHidden) v.ceph.notVisible = list;
      else {
        v.ceph.notVisible = [...list, id];
        delete v.ceph.landmarks[id];
        v.ceph.aiUnreviewed = v.ceph.aiUnreviewed.filter((x) => x !== id);
      }
    });
    if (!wasHidden) setCurrent(nextAfter(id, { ...ceph.landmarks, [id]: undefined }));
  };

  const onPick = (pt: { x: number; y: number }) => {
    if (mode === "calibrate") {
      const prev = structuredClone(ceph.calibration);
      setUndo((u) => [...u, { label: "kalibrasi", restore: (v) => void (v.ceph.calibration = prev) }]);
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
    const prev = ceph.landmarks[id];
    const wasAi = ceph.aiUnreviewed.includes(id);
    const wasHidden = hidden.has(id);
    setUndo((u) => [
      ...u,
      {
        label: id,
        select: id,
        restore: (v) => {
          if (prev) v.ceph.landmarks[id] = prev;
          else delete v.ceph.landmarks[id];
          if (wasAi && !v.ceph.aiUnreviewed.includes(id)) v.ceph.aiUnreviewed.push(id);
          if (wasHidden) v.ceph.notVisible = [...(v.ceph.notVisible ?? []), id];
        },
      },
    ]);
    updateVisit((v) => {
      v.ceph.landmarks[id] = pt;
      v.ceph.aiUnreviewed = v.ceph.aiUnreviewed.filter((x) => x !== id);
      v.ceph.notVisible = (v.ceph.notVisible ?? []).filter((x) => x !== id);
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
      : tracingSegments(ceph.landmarks);

  const runAi = () =>
    ai.run(async () => {
      const blob = await getImage(img.id);
      if (!blob) throw new Error("Gambar tidak ditemukan di penyimpanan lokal.");
      const found = await aiCephLandmarks(apiKey, settings.model, blob);
      updateVisit((v) => {
        const added: string[] = [];
        for (const [id, pt] of Object.entries(found)) {
          if (!replaceAll && v.ceph.landmarks[id]) continue;
          if (v.ceph.notVisible?.includes(id)) continue;
          v.ceph.landmarks[id] = pt;
          added.push(id);
        }
        v.ceph.aiUnreviewed = Array.from(new Set([...v.ceph.aiUnreviewed, ...added]));
      });
    }, aiErrorMessage);

  const hint =
    mode === "calibrate"
      ? !ceph.calibration.p1 || ceph.calibration.p2
        ? "Kalibrasi: klik tanda pertama dari jarak yang diketahui pada penggaris."
        : "Kalibrasi: klik tanda kedua."
      : current
        ? (
            <>
              <b>{current}</b> · {LANDMARK_BY_ID[current].name}: {LANDMARK_BY_ID[current].hint}
              {cephGuideText(current).how && <> <b>Cara:</b> {cephGuideText(current).how}</>}
            </>
          )
        : "Semua titik sudah ditempatkan. Seret titik untuk menyesuaikan, atau pilih di daftar lalu pakai tombol panah.";

  return (
    <div className="workspace">
      <ImageCanvas
        imageId={img.id}
        width={img.width}
        height={img.height}
        points={points}
        lines={lines}
        emphasis={mode === "trace" ? mh.emphasis : null}
        polylines={mode === "trace" && contours ? cephContours(ceph.landmarks, scale).map((c) => ({ pts: c.pts, color: CONTOUR_COLOR[c.kind] })) : undefined}
        toolbar={
          <label title="Garis anatomi melalui titik yang sudah ditempatkan">
            <input type="checkbox" checked={contours} onChange={(e) => setContours(e.target.checked)} /> Kontur
          </label>
        }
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
        guide={mode === "trace" && current ? <CephDiagram id={current} /> : undefined}
        onUndo={undoLast}
        onStep={(dir) => {
          const i = LANDMARKS.findIndex((l) => l.id === current);
          const n = LANDMARKS.length;
          setMode("trace");
          setCurrent(LANDMARKS[(((i < 0 ? (dir > 0 ? -1 : 0) : i) + dir) % n + n) % n].id);
        }}
        canUndo={undo.length > 0}
        undoLabel={undo[undo.length - 1]?.label}
        modes={
          <>
            <button type="button" aria-pressed={mode === "trace"} onClick={() => setMode("trace")}>
              Tracing titik
            </button>
            <button type="button" aria-pressed={mode === "calibrate"} onClick={() => setMode("calibrate")}>
              Kalibrasi
            </button>
          </>
        }
      />
      <div className="side">
        {cephImages.length > 1 && (
          <label className="field panel">
            <span>Sefalogram</span>
            <select value={img.id} onChange={(e) => updateVisit((v) => void (v.ceph.imageId = e.target.value))}>
              {cephImages.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </label>
        )}

        <section className="panel stack">
          <h3>
            Titik {placed}/{LANDMARKS.length}
            {hidden.size > 0 && <span className="muted small"> · {hidden.size} tidak terlihat</span>}
          </h3>
          <div className="row">
            <button type="button" className="ai" disabled={ai.busy || !apiKey} onClick={runAi}>
              {ai.busy ? "Mencari titik…" : "Tracing otomatis AI"}
            </button>
            <label className="check small">
              <input type="checkbox" checked={replaceAll} onChange={(e) => setReplaceAll(e.target.checked)} /> Ganti titik yang sudah ada
            </label>
          </div>
          {!apiKey && <p className="small muted">Tambahkan API key di Pengaturan untuk memakai tracing otomatis AI.</p>}
          {ai.error && <p className="error small" role="alert">{ai.error}</p>}
          {unreviewed.size > 0 && (
            <div className="callout warn small">
              {unreviewed.size} titik AI (ungu) perlu diperiksa. Menggeser titik menandainya sudah diperiksa.{" "}
              <button type="button" className="link" onClick={() => updateVisit((v) => void (v.ceph.aiUnreviewed = []))}>Tandai semua sudah diperiksa</button>
            </div>
          )}
          {analysis.cephWarnings.length > 0 && (
            <div className="callout warn small" role="status">
              <b>Periksa penempatan titik</b>
              <ul>
                {analysis.cephWarnings.map((w) => (
                  <li key={w.text}>
                    <button type="button" className="link gap-link" onClick={() => { setMode("trace"); setCurrent(w.ids[0]); }}>{w.text}</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {GROUPS.map((g) => (
            <div key={g}>
              <h4>{LANDMARK_GROUP_LABEL[g]}</h4>
              <ul className="lmlist">
                {LANDMARKS.filter((l) => l.group === g).map((l) => {
                  const set = !!ceph.landmarks[l.id];
                  return (
                    <li key={l.id}>
                      <button type="button" aria-current={current === l.id} onClick={() => { setMode("trace"); setCurrent(l.id); }} {...hover.bind(() => <CephGuideCard id={l.id} />)}>
                        <b>{l.id}</b>
                        <span>{l.name}</span>
                        <span
                          className={`dot ${set ? (unreviewed.has(l.id) ? "ai" : "set") : hidden.has(l.id) ? "nv" : ""}`}
                          aria-label={set ? "sudah ditempatkan" : hidden.has(l.id) ? "tidak terlihat" : "belum ditempatkan"}
                        />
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
              Hapus {current ?? "titik"}
            </button>
            <button type="button" disabled={!current} onClick={toggleHidden} aria-pressed={!!current && hidden.has(current)}>
              {current && hidden.has(current) ? `${current} terlihat lagi` : `${current ?? "Titik"} tidak terlihat`}
            </button>
          </div>
          <p className="small muted">
            Pakai “tidak terlihat” untuk titik yang memang tidak tampak pada gambar ini. Titik itu dianggap sudah diperiksa; pengukuran yang memakainya dilewati dan
            disebut di diagnosis.
          </p>
        </section>

        <details className="panel fold" open={!scale}>
          <summary>
            <h3>Kalibrasi</h3>
            {scale ? (
              <span className="small"><span className="tag ok">Terkalibrasi</span> <span className="num">{scale.toFixed(4)} mm/px</span></span>
            ) : (
              <span className="tag mild">Belum dikalibrasi</span>
            )}
          </summary>
          {!scale && <p className="small">Ukuran milimeter disembunyikan sampai dikalibrasi.</p>}
          <div className="row">
            <label className="field">
              <span>Jarak antar titik (mm)</span>
              <input
                type="number"
                min={1}
                step={0.5}
                value={ceph.calibration.mm ?? ""}
                onChange={(e) => updateVisit((v) => void (v.ceph.calibration.mm = e.target.value === "" ? undefined : +e.target.value))}
              />
            </label>
            <label className="field">
              <span>Magnifikasi %</span>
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
            Pindah ke Kalibrasi lalu klik dua tanda penggaris dengan jarak yang diketahui (misalnya 10 mm pada penggaris nasion-relator). Biarkan magnifikasi 0 bila
            penggaris berada di bidang midsagital{ceph.calibration.p1 && ceph.calibration.p2 ? `; jarak saat ini ${dist(ceph.calibration.p1, ceph.calibration.p2).toFixed(0)} px` : ""}.
          </p>
        </details>
        <details className="panel fold" open={!ceph.cvm}>
          <summary>
            <h3>Maturitas skeletal (CVM)</h3>
            {ceph.cvm && <span className="tag ok">{ceph.cvm}</span>}
          </summary>
          <select aria-label="Tahap maturasi vertebra servikal" value={ceph.cvm ?? ""} onChange={(e) => updateVisit((v) => void (v.ceph.cvm = (e.target.value || undefined) as CVMStage | undefined))}>
            <option value="">Belum dinilai</option>
            {CVM.map(([s, d]) => (
              <option key={s} value={s}>{s}: {d}</option>
            ))}
          </select>
          <CvmGuide value={ceph.cvm} onPick={(st) => updateVisit((v) => void (v.ceph.cvm = st))} />
        </details>

        <details className="panel fold" open>
          <summary>
            <h3>Pengukuran</h3>
          </summary>
          <p className="small muted">Arahkan kursor atau klik nama ukuran untuk melihat garisnya pada sefalogram.</p>
          <MeasureTable results={analysis.ceph} compact highlight={mh.highlight} />
        </details>
      </div>
      {hover.popover}
    </div>
  );
}
