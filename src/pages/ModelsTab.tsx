import { useEffect, useMemo, useState } from "react";
import type { Focus } from "../lib/diagnosis";
import { ImageCanvas, type CanvasLine, type CanvasPoint } from "../components/ImageCanvas";
import { SpaceSummary } from "../components/SpaceSummary";
import { useStore, useTask } from "../hooks";
import { PhotoChoice } from "../components/PhotoChoice";
import { ArchDiagram, ArchGuideCard, type ArchTarget, archGuideText, useHoverGuide } from "../components/PointGuide";
import { aiErrorMessage, aiToothPoints } from "../lib/ai";
import { analyse, archPerimeter, archScale, archWidthMeasure, archWidths, perspectiveCheck } from "../lib/derive";
import { catmullRom, dist, type Pt } from "../lib/geometry";
import { ARCH_FORMS, ARCH_FORM_LABEL, type ArchFormId, type ArchFormResult, archFormsCached } from "../lib/archForm";
import { getImage } from "../lib/storage";
import { type Arch, MOLAR_TO_MOLAR, segmentSum, toothName } from "../lib/teeth";
import { ARCH_IMAGE_KINDS, IMAGE_KIND_LABEL, type ArchModel, type Visit } from "../lib/types";

type Mode = "calibrate" | "teeth" | "perimeter" | "canine" | "premolar" | "molar";
type WidthKind = "canine" | "premolar" | "molar";


export function ModelsTab({ focus }: { focus?: Focus | null }) {
  const { visit, patient, settings, updateVisit, apiKey } = useStore();
  const [arch, setArch] = useState<Arch>(focus?.arch ?? "upper");
  useEffect(() => {
    if (focus?.arch) setArch(focus.arch);
  }, [focus]);
  const [mode, setMode] = useState<Mode>("teeth");
  const [cursor, setCursor] = useState<{ tooth: number; side: "m" | "d" }>({ tooth: MOLAR_TO_MOLAR.upper[0], side: "m" });
  const ai = useTask();
  const hover = useHoverGuide();
  const model = visit.models[arch];
  const teeth = MOLAR_TO_MOLAR[arch];
  const archKinds = ARCH_IMAGE_KINDS[arch];
  const [modelKind, occlusalKind] = archKinds;
  const photos = visit.images.filter((i) => i.kind !== "ceph" && i.kind !== "pano");
  // study-cast photos first, then intraoral occlusal photos, then anything else
  const rank = (k: string) => (archKinds.indexOf(k as (typeof archKinds)[number]) + 3) % 3;
  const candidates = [...photos].sort((a, b) => rank(a.kind) - rank(b.kind));
  const img = visit.images.find((i) => i.id === model.imageId) ?? candidates.find((i) => archKinds.includes(i.kind));
  const isCast = img?.kind === modelKind;
  const scaleInfo = archScale(model);
  const scale = scaleInfo?.k ?? null;
  const persp = perspectiveCheck(model, arch);
  const [showAll, setShowAll] = useState(false);
  /** points placed in this session, per arch, newest last; each entry puts back what was there before */
  type UndoEntry = { label: string; mode: Mode; restore: (m: ArchModel) => void; cursor?: { tooth: number; side: "m" | "d" } };
  const [undo, setUndo] = useState<Record<Arch, UndoEntry[]>>({ upper: [], lower: [] });
  useEffect(() => setUndo({ upper: [], lower: [] }), [visit.id]);
  const pushUndo = (e: UndoEntry) => setUndo((u) => ({ ...u, [arch]: [...u[arch], e] }));
  const undoLast = () => {
    const last = undo[arch][undo[arch].length - 1];
    if (!last) return;
    setUndo((u) => ({ ...u, [arch]: u[arch].slice(0, -1) }));
    upd(last.restore);
    setMode(last.mode);
    if (last.cursor) setCursor(last.cursor);
  };
  const [showCaliper, setShowCaliper] = useState(Object.keys(model.manualWidths).length > 0);
  const traced = Object.keys(model.points).length > 0 || model.perimeterPoints.length > 0 || Object.keys(model.widthPoints).length > 0 || !!model.calibration.p1;
  const pickImage = (id: string) => {
    // traced points are pixel positions on one image; they mean nothing on another
    const reset = traced && id !== model.imageId;
    if (reset && !window.confirm("Titik yang sudah ditrace pada foto ini (gigi, perimeter, lebar lengkung, kalibrasi) akan dihapus karena tidak berlaku di foto lain. Lanjutkan?")) return;
    updateVisit((v) => {
      const m = v.models[arch];
      if (reset) {
        m.points = {};
        m.perimeterPoints = [];
        m.widthPoints = {};
        m.calibration = { mm: m.calibration.mm };
        m.aiUnreviewed = [];
      }
      m.imageId = id;
      if (reset) setUndo((u) => ({ ...u, [arch]: [] }));
      const im = v.images.find((i) => i.id === id);
      if (im && !archKinds.includes(im.kind)) im.kind = occlusalKind;
    });
  };
  const widths = archWidths(model);
  const perimeter = archPerimeter(model);
  const analysis = useMemo(() => analyse(patient, visit, settings), [patient, visit, settings]);

  const upd = (fn: (m: ArchModel) => void) => updateVisit((v) => fn(v.models[arch]));

  // arch form fit: about 0.1 s, so it waits until the points stop moving
  const [forms, setForms] = useState<{ arch: Arch; r: ArchFormResult | null } | null>(null);
  const [formShown, setFormShownState] = useState<ArchFormId | "best" | "none">(() => (localStorage.getItem("ortho-archform") as ArchFormId | "best" | "none" | null) ?? "best");
  const setFormShown = (f: ArchFormId | "best" | "none") => {
    localStorage.setItem("ortho-archform", f);
    setFormShownState(f);
  };
  const pointsKey = JSON.stringify(model.points);
  useEffect(() => {
    const t = setTimeout(() => setForms({ arch, r: archFormsCached(arch, model.points, scale) }), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [arch, pointsKey, scale]);
  const archForms = forms?.arch === arch ? forms.r : null;
  const shownFit = archForms ? archForms.fits.find((f) => f.id === (formShown === "best" ? archForms.best : formShown)) : undefined;
  const fmtDev = (px: number, mm: number | null) => (mm != null ? `${mm.toFixed(2)} mm` : `${px.toFixed(1)} px`);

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
      const prev = structuredClone(model.calibration);
      pushUndo({ label: "kalibrasi", mode, restore: (m) => void (m.calibration = prev) });
      upd((m) => {
        if (!m.calibration.p1 || m.calibration.p2) {
          m.calibration.p1 = pt;
          m.calibration.p2 = undefined;
        } else m.calibration.p2 = pt;
      });
    } else if (mode === "teeth") {
      const { tooth, side } = cursor;
      const prev = model.points[tooth]?.[side];
      const wasAi = model.aiUnreviewed.includes(tooth);
      pushUndo({
        label: `${tooth} ${side === "m" ? "mesial" : "distal"}`,
        mode,
        cursor: { tooth, side },
        restore: (m) => {
          const p = { ...m.points[tooth] };
          if (prev) p[side] = prev;
          else delete p[side];
          if (p.m || p.d) m.points[tooth] = p;
          else delete m.points[tooth];
          if (wasAi && !m.aiUnreviewed.includes(tooth)) m.aiUnreviewed.push(tooth);
        },
      });
      upd((m) => {
        m.points[tooth] = { ...m.points[tooth], [side]: pt };
        m.aiUnreviewed = m.aiUnreviewed.filter((t) => t !== tooth);
      });
      advance(tooth, side);
    } else if (mode === "perimeter") {
      const n = model.perimeterPoints.length;
      pushUndo({ label: `perimeter ${n + 1}`, mode, restore: (m) => void (m.perimeterPoints = m.perimeterPoints.slice(0, n)) });
      upd((m) => void m.perimeterPoints.push(pt));
    } else {
      const k = mode;
      const prev = model.widthPoints[k] ? (structuredClone(model.widthPoints[k]) as [Pt, Pt]) : undefined;
      pushUndo({
        label: MODES.find(([x]) => x === k)![1],
        mode,
        restore: (m) => {
          if (prev) m.widthPoints[k] = prev;
          else delete m.widthPoints[k];
        },
      });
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
  // only the measurement being traced is drawn, unless "Tampilkan semua" is ticked
  const shows = (m: Mode) => mode === m || showAll;
  if (shows("teeth")) {
    for (const t of teeth) {
      const p = model.points[t];
      if (!p) continue;
      const dim = mode !== "teeth";
      if (p.m) points.push({ key: `t:${t}:m`, pt: p.m, label: dim ? undefined : `${t}m`, ai: unrev.has(t), color: dim ? "#8a939c" : undefined });
      if (p.d) points.push({ key: `t:${t}:d`, pt: p.d, label: dim ? undefined : `${t}d`, ai: unrev.has(t), color: dim ? "#8a939c" : "#ff9f5e" });
      if (p.m && p.d) lines.push({ a: p.m, b: p.d, color: unrev.has(t) ? "#c39bff" : "#ff6b5e", label: dim ? undefined : widths[t] ? `${widths[t]!.toFixed(1)}` : undefined });
    }
  }
  if (shows("perimeter") && model.perimeterPoints.length) {
    polylines.push({ pts: catmullRom(model.perimeterPoints), color: "#f2c14e" });
    if (mode === "perimeter") model.perimeterPoints.forEach((p, i) => points.push({ key: `p:${i}`, pt: p, label: `${i + 1}`, color: "#f2c14e" }));
  }
  for (const k of ["canine", "premolar", "molar"] as WidthKind[]) {
    const w = model.widthPoints[k];
    if (!w || !shows(k)) continue;
    w.forEach((p, i) => p && points.push({ key: `w:${k}:${i}`, pt: p, label: mode === k ? `${k[0].toUpperCase()}${i + 1}` : undefined, color: "#7fd1ff" }));
    if (w[0] && w[1]) lines.push({ a: w[0], b: w[1], color: "#7fd1ff", dashed: true });
  }

  if (shownFit) polylines.push({ pts: shownFit.curve, color: "#9be37a" });

  const target: ArchTarget = mode === "teeth" ? { kind: "tooth", tooth: cursor.tooth, side: cursor.side } : { kind: mode };
  const guideText = archGuideText(arch, target);
  const hint =
    mode === "teeth" ? (
      <>
        <b>{cursor.tooth}</b> {toothName(cursor.tooth)}: klik titik kontak <b>{cursor.side === "m" ? "mesial" : "distal"}</b>{" "}
        {cursor.side === "m" ? "(sisi yang menghadap garis tengah)" : "(sisi yang menghadap ke belakang)"}, pada diameter mesiodistal terlebar.
      </>
    ) : (
      <>
        <b>{guideText.title}</b>: {guideText.what} {guideText.how}
      </>
    );

  const runAi = () =>
    ai.run(async () => {
      if (!img) return;
      const blob = await getImage(img.id);
      if (!blob) throw new Error("Gambar tidak ditemukan di penyimpanan lokal.");
      const found = await aiToothPoints(apiKey, settings.model, blob, arch);
      upd((m) => {
        for (const [t, p] of Object.entries(found)) {
          m.points[+t] = p;
          if (!m.aiUnreviewed.includes(+t)) m.aiUnreviewed.push(+t);
        }
      });
    }, aiErrorMessage);

  const MODES: [Mode, string][] = [
    ["calibrate", "Kalibrasi"],
    ["teeth", "Lebar gigi"],
    ["perimeter", "Perimeter lengkung"],
    ["canine", "Interkaninus 3–3"],
    ["premolar", "Interpremolar 4–4"],
    ["molar", "Intermolar 6–6"],
  ];

  return (
    <div className="stack">
      <div className="row">
        <div className="tabs" role="tablist" style={{ marginBottom: 0 }}>
          {(["upper", "lower"] as Arch[]).map((a) => (
            <button key={a} type="button" role="tab" aria-selected={arch === a} onClick={() => switchArch(a)}>
              {a === "upper" ? "Rahang atas" : "Rahang bawah"}
            </button>
          ))}
        </div>
        {img && candidates.length > 1 && (
          <label className="field">
            <span>Foto untuk tracing {arch === "upper" ? "rahang atas" : "rahang bawah"}</span>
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
            onUndo={undoLast}
            onStep={(dir) => {
              // walks the contact points: 16 mesial, 16 distal, 15 mesial ... in the order they are traced
              const order = teeth.flatMap((t) => [{ tooth: t, side: "m" as const }, { tooth: t, side: "d" as const }]);
              const i = order.findIndex((o) => o.tooth === cursor.tooth && o.side === cursor.side);
              setMode("teeth");
              setCursor(order[(i + dir + order.length) % order.length]);
            }}
            canUndo={undo[arch].length > 0}
            undoLabel={undo[arch][undo[arch].length - 1]?.label}
            guide={<ArchDiagram arch={arch} target={target} />}
            modes={
              <>
                {MODES.map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={mode === m}
                    onClick={() => setMode(m)}
                    {...hover.bind(() => <ArchGuideCard arch={arch} target={m === "teeth" ? { kind: "tooth", tooth: cursor.tooth, side: cursor.side } : { kind: m }} />)}
                  >
                    {label}
                  </button>
                ))}
              </>
            }
            toolbar={
              <label>
                <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Tampilkan semua
              </label>
            }
          />
        ) : (
          <div className="viewer empty" style={{ overflow: "auto" }}>
            {photos.length ? (
              <div className="stack" style={{ padding: 16 }}>
                <p>
                  Foto mana yang dipakai untuk {arch === "upper" ? "rahang atas" : "rahang bawah"}? Ukuran gigi ditrace pada foto ini. Foto model studi (cetakan) lebih
                  akurat daripada foto oklusal intraoral; ubah jenisnya menjadi “{IMAGE_KIND_LABEL[modelKind]}” di tab Data & foto.
                </p>
                <div className="thumb-picks">
                  {photos.map((p) => <PhotoChoice key={p.id} img={p} onPick={() => pickImage(p.id)} />)}
                </div>
              </div>
            ) : (
              <p>Belum ada foto. Unggah foto model studi atau foto oklusal {arch === "upper" ? "rahang atas" : "rahang bawah"} di tab Data & foto.</p>
            )}
          </div>
        )}
        <div className="side">
          <section className="panel stack">
            <h3>Skala foto</h3>
            {img && !isCast && (
              <p className="small muted">
                Ini foto oklusal intraoral. Foto model studi (cetakan gigi) memberi ukuran lebih akurat: tanpa cermin, pipi, atau kamera miring. Bila ada, unggah dan pilih
                di atas.
              </p>
            )}
            <details>
              <summary className="small">Cara memotret model studi</summary>
              <ol className="small" style={{ margin: "6px 0 0", paddingLeft: 18 }}>
                <li>Letakkan model dengan bidang oklusal sejajar meja (basis model rata).</li>
                <li>Taruh penggaris milimeter di samping lengkung, setinggi bidang oklusal, bukan di meja.</li>
                <li>Kamera tegak lurus tepat di atas lengkung, dari jarak 40–50 cm dengan zoom, agar molar dan insisif tidak terdistorsi.</li>
                <li>Pencahayaan rata tanpa bayangan keras; latar polos gelap.</li>
                <li>Satu foto untuk rahang atas dan satu untuk rahang bawah, seluruh gigi 6–6 terlihat.</li>
              </ol>
            </details>
            {scaleInfo ? (
              <p className="small">
                <span className={`tag ${scaleInfo.source === "estimate" ? "mild" : "ok"}`}>
                  {scaleInfo.source === "ruler" ? "Penggaris" : scaleInfo.source === "tooth" ? `Gigi terukur ${model.refTooth?.tooth}` : "Estimasi"}
                </span>{" "}
                {scaleInfo.k.toFixed(4)} mm/px
              </p>
            ) : (
              <p className="small"><span className="tag mild">Belum ada skala</span> Lebar dalam mm muncul setelah foto punya skala.</p>
            )}
            <details open={!scaleInfo || scaleInfo.source === "ruler"}>
              <summary className="small">Penggaris di foto (paling akurat)</summary>
              <label className="field">
                <span>Jarak penggaris (mm)</span>
                <input type="number" min={1} step={0.5} value={model.calibration.mm ?? ""} onChange={(e) => upd((m) => void (m.calibration.mm = e.target.value === "" ? undefined : +e.target.value))} />
              </label>
              <p className="small muted">Pakai Kalibrasi lalu klik dua tanda penggaris yang dipegang setinggi bidang oklusal.</p>
            </details>
            <details open={scaleInfo?.source === "tooth"}>
              <summary className="small">Tanpa penggaris: satu gigi diukur dengan kaliper</summary>
              <div className="row">
                <label className="field">
                  <span>Gigi</span>
                  <select value={model.refTooth?.tooth ?? ""} onChange={(e) => upd((m) => void (m.refTooth = e.target.value ? { tooth: +e.target.value, mm: m.refTooth?.mm ?? 0 } : undefined))}>
                    <option value="">Pilih</option>
                    {teeth.map((t) => <option key={t} value={t}>{t}</option>)}
                  </select>
                </label>
                <label className="field">
                  <span>Lebar (mm)</span>
                  <input type="number" min={0} step={0.1} value={model.refTooth?.mm || ""} disabled={!model.refTooth} onChange={(e) => upd((m) => void (m.refTooth = { tooth: m.refTooth!.tooth, mm: +e.target.value }))} />
                </label>
              </div>
              <p className="small muted">Pilih gigi di tengah lengkung yang sudah ditrace pada foto, sebaiknya premolar.</p>
            </details>
            <label className="small check">
              <input type="checkbox" checked={!!model.estimateScale} onChange={(e) => upd((m) => void (m.estimateScale = e.target.checked || undefined))} /> Tanpa penggaris dan tanpa gigi terukur:
              estimasi skala dari ukuran gigi rata-rata
            </label>
            {persp && Math.abs(persp.shortfall) > 0.15 && (
              <div className="callout warn small">
                Foto ini tampak miring. Molar pertama terukur {persp.observed.toFixed(2)}× lebar insisif sentral; seharusnya sekitar {persp.expected.toFixed(2)}×.{" "}
                {persp.shortfall > 0
                  ? `Gigi posterior tampak sekitar ${(persp.shortfall * 100).toFixed(0)}% terlalu kecil dibanding insisif.`
                  : `Insisif tampak sekitar ${((1 - 1 / (1 - persp.shortfall)) * 100).toFixed(0)}% terlalu kecil dibanding molar.`}{" "}
                Lebar tiap gigi dan Bolton tidak dapat diandalkan dari foto ini; susunan gigi dan diskrepansi panjang lengkung kurang terpengaruh. Ulangi foto dengan kaca
                oklusal tegak lurus terhadap bidang oklusal, atau ukur gigi yang terdampak dengan kaliper.
              </div>
            )}
          </section>

          <section className="panel stack">
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h3>Lebar mesiodistal (mm)</h3>
              <button type="button" className="ai" disabled={ai.busy || !apiKey || !img} onClick={runAi}>{ai.busy ? "Mendeteksi…" : "Deteksi AI"}</button>
            </div>
            {ai.error && <p className="error small" role="alert">{ai.error}</p>}
            {model.aiUnreviewed.length > 0 && (
              <div className="callout warn small">
                Titik AI pada {model.aiUnreviewed.join(", ")} perlu diperiksa.{" "}
                <button type="button" className="link" onClick={() => upd((m) => void (m.aiUnreviewed = []))}>Tandai semua sudah diperiksa</button>
              </div>
            )}
            <table>
              <thead>
                <tr><th>Gigi</th><th className="r">Dari foto</th>{showCaliper && <th className="r">Penimpaan kaliper</th>}</tr>
              </thead>
              <tbody>
                {teeth.map((t) => {
                  const p = model.points[t];
                  const photo = scale && p?.m && p?.d ? dist(p.m, p.d) * scale : null;
                  return (
                    <tr key={t} className={cursor.tooth === t && mode === "teeth" ? "mild" : ""}>
                      <td>
                        <button type="button" className="link" onClick={() => { setMode("teeth"); setCursor({ tooth: t, side: "m" }); }} aria-label={`${t} ${toothName(t)}`} {...hover.bind(() => <ArchGuideCard arch={arch} target={{ kind: "tooth", tooth: t, side: "m" }} />)}>{t}</button>
                        {unrev.has(t) && <span className="tag ai">AI</span>}
                      </td>
                      <td className="r num">{photo != null ? photo.toFixed(1) : p?.m && p?.d ? <span className="small muted">perlu skala</span> : "–"}</td>
                      {showCaliper && <td className="r">
                        <input
                          type="number"
                          step={0.1}
                          min={0}
                          aria-label={`Lebar kaliper ${t}`}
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
              <input type="checkbox" checked={showCaliper} onChange={(e) => setShowCaliper(e.target.checked)} /> Tampilkan kolom penimpaan kaliper (nilai yang diketik menggantikan lebar dari foto
              untuk gigi tersebut)
            </label>
          </section>

          <section className="panel stack">
            <h3>Jumlah lebar mesiodistal gigi</h3>
            <table>
              <tbody>
                {[3, 4, 6].map((n) => {
                  const r = segmentSum(widths, arch, n);
                  return (
                    <tr key={n}>
                      <td>{n}–{n}</td>
                      <td className="r num">
                        {r.sum != null ? `${r.sum.toFixed(1)} mm` : <span className="small muted">perlu {r.missing.join(", ")}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="small muted">Dihitung otomatis dari lebar gigi yang sudah ditrace di mode Lebar gigi (atau diisi kaliper).</p>
          </section>

          <section className="panel stack">
            <h3>Perimeter dan lebar lengkung</h3>
            <p className="small" {...hover.bind(() => <ArchGuideCard arch={arch} target={{ kind: "perimeter" }} />)}>
              Perimeter terukur: <b className="num">{perimeter != null ? `${perimeter.toFixed(1)} mm` : "belum diukur"}</b>
              {model.perimeterPoints.length > 0 && (
                <>
                  {" "}
                  <button type="button" className="link" onClick={() => upd((m) => void m.perimeterPoints.pop())}>Hapus titik perimeter terakhir</button>
                  <button type="button" className="link danger" onClick={() => upd((m) => void (m.perimeterPoints = []))}>Hapus</button>
                </>
              )}
            </p>
            <label className="field">
              <span>Perimeter dengan brass wire atau segmen kaliper (mm), menimpa foto</span>
              <input type="number" step={0.1} min={0} value={model.manualPerimeter ?? ""} onChange={(e) => upd((m) => void (m.manualPerimeter = e.target.value === "" ? undefined : +e.target.value))} />
            </label>
            <div className="formgrid">
              {(["canine", "premolar", "molar"] as WidthKind[]).map((k) => (
                <label key={k} className="field" {...hover.bind(() => <ArchGuideCard arch={arch} target={{ kind: k }} />)}>
                  <span>{k === "canine" ? "Lebar interkaninus 3–3" : k === "premolar" ? "Lebar interpremolar 4–4" : "Lebar intermolar 6–6"} (mm, transversal)</span>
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
                  <span>Kurva Spee, kanan (mm)</span>
                  <input type="number" step={0.5} min={0} value={model.speeRight ?? ""} onChange={(e) => upd((m) => void (m.speeRight = e.target.value === "" ? undefined : +e.target.value))} />
                </label>
                <label className="field">
                  <span>Kurva Spee, kiri (mm)</span>
                  <input type="number" step={0.5} min={0} value={model.speeLeft ?? ""} onChange={(e) => upd((m) => void (m.speeLeft = e.target.value === "" ? undefined : +e.target.value))} />
                </label>
              </div>
            )}
          </section>

          <section className="panel stack">
            <h3>Bentuk lengkung</h3>
            {archForms ? (
              <>
                <p className="small">
                  Paling mendekati: <b>{ARCH_FORM_LABEL[archForms.best]}</b>. Tiap bentuk dipasang pada {archForms.points} titik kontak (posisi, lebar, dan kedalaman
                  disesuaikan); angka adalah jarak rata-rata titik kontak ke kurva.
                </p>
                <table>
                  <thead>
                    <tr>
                      <th>Tampilkan</th>
                      <th>Bentuk</th>
                      <th className="r">Rata-rata</th>
                      <th className="r">Maks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...archForms.fits].sort((a, b) => a.meanPx - b.meanPx).map((f) => (
                      <tr key={f.id} className={f.id === archForms.best ? "active" : ""}>
                        <td>
                          <input
                            type="radio"
                            name={`archform-${arch}`}
                            aria-label={`Tampilkan ${ARCH_FORM_LABEL[f.id]} pada foto`}
                            checked={shownFit?.id === f.id}
                            onChange={() => setFormShown(f.id === archForms.best ? "best" : f.id)}
                          />
                        </td>
                        <td title={ARCH_FORMS.find((x) => x.id === f.id)?.note}>
                          {ARCH_FORM_LABEL[f.id]}
                          {f.id === archForms.best && <> <span className="tag ok">paling cocok</span></>}
                        </td>
                        <td className="r num">{fmtDev(f.meanPx, f.meanMm)}</td>
                        <td className="r num">{fmtDev(f.maxPx, f.maxMm)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="row">
                  <label className="check small">
                    <input type="radio" name={`archform-${arch}`} checked={formShown === "none"} onChange={() => setFormShown("none")} /> Sembunyikan kurva
                  </label>
                </div>
                {archForms.skipped.map((s) => (
                  <p key={s.id} className="small muted">{ARCH_FORM_LABEL[s.id]} dilewati: {s.why}.</p>
                ))}
                <p className="small muted">
                  Kurva hijau pada foto. Pada gigi berjejal, titik kontak mengikuti gigi yang malposisi: pilih kawat dari bentuk yang cocok untuk segmen yang rapi dan
                  pertahankan lebar interkaninus awal. Bentuk tapered, ovoid, dan square di sini adalah bentuk umum, bukan templat merek tertentu; untuk kawat pabrikan,
                  letakkan templat kertasnya di atas model studi.
                </p>
              </>
            ) : (
              <p className="small muted">
                Trace lebar gigi dulu: minimal titik kontak molar pertama kanan dan kiri, insisif sentral, dan 8 titik kontak, lalu bentuk lengkung dipasang otomatis.
              </p>
            )}
          </section>

          <section className="panel stack">
            <h3>Analisis Howes</h3>
            <p className="small muted">
              Menilai apakah tulang basal cukup lebar untuk menampung gigi. Lebar basal hanya bisa diukur pada model studi dengan kaliper, setinggi apeks premolar pertama (fossa kaninus), sekitar 8 mm di bawah puncak papila interdental.
            </p>
            <div className="formgrid">
              <label className="field">
                <span>Lebar antar puncak tonjol bukal premolar pertama (mm)</span>
                <input
                  type="number"
                  step={0.1}
                  min={0}
                  placeholder={archWidthMeasure(model, "premolar")?.toFixed(1) ?? ""}
                  value={model.howesPremolarWidth ?? ""}
                  onChange={(e) => upd((m) => void (m.howesPremolarWidth = e.target.value === "" ? undefined : +e.target.value))}
                />
              </label>
              <label className="field">
                <span>Lebar basal setinggi apeks premolar pertama (mm)</span>
                <input type="number" step={0.1} min={0} value={model.howesBasalWidth ?? ""} onChange={(e) => upd((m) => void (m.howesBasalWidth = e.target.value === "" ? undefined : +e.target.value))} />
              </label>
            </div>
            <p className="small muted">Bila lebar premolar dikosongkan, dipakai lebar interpremolar Pont (diukur dari fossa, sedikit lebih sempit dari puncak tonjol).</p>
          </section>

          <section className="panel stack">
            <h3>Gigi bercampur</h3>
            <label className="field">
              <span>Prediksi lebar kaninus dan premolar yang belum erupsi</span>
              <select value={visit.mixedDentition ?? ""} onChange={(e) => updateVisit((v) => void (v.mixedDentition = (e.target.value || undefined) as Visit["mixedDentition"]))}>
                <option value="">Tidak dipakai (gigi permanen)</option>
                <option value="moyers">Moyers, probabilitas 75%</option>
                <option value="tanaka">Tanaka–Johnston</option>
              </select>
            </label>
            <p className="small muted">
              Untuk pasien yang kaninus dan premolarnya belum erupsi. Butuh lebar keempat insisif bawah dan insisif rahang yang dianalisis, serta perimeter lengkung. Kedua metode
              dikembangkan pada populasi Kaukasia; ketepatannya pada pasien Indonesia bisa meleset sekitar 1 mm per sisi.
            </p>
          </section>

          <section className="panel">
            <SpaceSummary analysis={analysis} />
          </section>
        </div>
      </div>
      {hover.popover}
    </div>
  );
}
