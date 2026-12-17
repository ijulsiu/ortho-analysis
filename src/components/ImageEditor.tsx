import { useEffect, useRef, useState } from "react";
import { useImageUrl, useStore } from "../hooks";
import { type EditOp, commitEdit, commitRestore, compose, opsMatrix, renderEdited } from "../lib/imageEdit";
import { deleteImage, getImage, putImage, uid } from "../lib/storage";
import { IMAGE_KIND_LABEL, type ImageRef } from "../lib/types";

const BOX_W = 560;
const BOX_H = 440;

/** Rotate, mirror and straighten one image. Traced points move with the image. */
export function ImageEditor({ img, onClose }: { img: ImageRef; onClose: () => void }) {
  const { updateVisit } = useStore();
  const url = useImageUrl(img.id);
  const ref = useRef<HTMLDialogElement>(null);
  const [ops, setOps] = useState<EditOp[]>([]);
  const [deg, setDeg] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  const all: EditOp[] = deg ? [...ops, { kind: "straighten", deg }] : ops;
  const step = opsMatrix(all, img.width, img.height);
  const s = Math.min(BOX_W / step.w, BOX_H / step.h);
  const m = step.m;
  const dark = img.kind === "ceph" || img.kind === "pano";
  const changed = all.length > 0;

  const apply = async () => {
    setBusy(true);
    setError(null);
    try {
      const originalId = img.edit?.originalId ?? img.id;
      const original = await getImage(originalId);
      if (!original) throw new Error("Gambar asli tidak ditemukan di penyimpanan.");
      const total = compose(step.m, img.edit?.matrix ?? [1, 0, 0, 1, 0, 0]);
      const blob = await renderEdited(original, total, step.w, step.h, dark);
      const newId = uid();
      await putImage(newId, blob);
      updateVisit((v) => commitEdit(v, img, newId, step.m, total, step.w, step.h));
      // an intermediate edit is no longer needed; the original upload is kept for Kembalikan asli
      if (img.edit) await deleteImage(img.id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const restore = async () => {
    if (!img.edit) return;
    setBusy(true);
    const current = img.id;
    updateVisit((v) => commitRestore(v, img));
    await deleteImage(current);
    onClose();
  };

  const push = (op: EditOp) => setOps((o) => [...o, op]);

  return (
    <dialog ref={ref} className="editor-dialog" aria-labelledby="editor-title" onClose={onClose}>
      <div className="stack">
        <h2 id="editor-title">Putar dan luruskan · {IMAGE_KIND_LABEL[img.kind]}</h2>
        <div className="editor-preview" style={{ width: step.w * s, height: step.h * s, background: dark ? "#000" : "#fff" }}>
          {url && (
            <img
              src={url}
              alt="Pratinjau"
              style={{ width: img.width, height: img.height, transformOrigin: "0 0", transform: `matrix(${m[0] * s},${m[1] * s},${m[2] * s},${m[3] * s},${m[4] * s},${m[5] * s})` }}
            />
          )}
          {deg !== 0 && <div className="editor-grid" aria-hidden="true" />}
        </div>
        <div className="row" role="group" aria-label="Putar dan cermin">
          <button type="button" onClick={() => push({ kind: "rotate-ccw" })}>Putar 90° kiri</button>
          <button type="button" onClick={() => push({ kind: "rotate-cw" })}>Putar 90° kanan</button>
          <button type="button" onClick={() => push({ kind: "flip-h" })}>Cermin kiri–kanan</button>
          <button type="button" onClick={() => push({ kind: "flip-v" })}>Cermin atas–bawah</button>
        </div>
        <label className="field">
          <span>Luruskan: {deg > 0 ? "+" : ""}{deg.toFixed(1)}° (positif searah jarum jam)</span>
          <input type="range" min={-15} max={15} step={0.5} value={deg} onChange={(e) => setDeg(+e.target.value)} />
        </label>
        <p className="small muted">
          Foto oklusal lewat cermin perlu dicerminkan agar kanan pasien berada di kiri gambar. Titik yang sudah ditrace ikut berpindah bersama gambar. Gambar asli selalu
          disimpan dan bisa dikembalikan.
        </p>
        {error && <p className="error small" role="alert">{error}</p>}
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div className="row">
            {img.edit && (
              <button type="button" className="danger" disabled={busy} onClick={restore}>Kembalikan asli</button>
            )}
            {changed && (
              <button type="button" disabled={busy} onClick={() => { setOps([]); setDeg(0); }}>Batalkan perubahan</button>
            )}
          </div>
          <div className="row">
            <button type="button" disabled={busy} onClick={onClose}>Tutup</button>
            <button type="button" className="primary" disabled={busy || !changed} onClick={apply}>{busy ? "Menyimpan…" : "Terapkan"}</button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
