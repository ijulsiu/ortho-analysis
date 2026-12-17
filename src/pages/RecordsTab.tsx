import { useState } from "react";
import { useImageUrl, useStore, useTask } from "../hooks";
import { aiErrorMessage, aiPhotoReview } from "../lib/ai";
import { deleteImage, getImage, putImage, uid } from "../lib/storage";
import { IMAGE_KIND_LABEL, type Clinical, type ImageKind, type ImageRef } from "../lib/types";

const KINDS = Object.keys(IMAGE_KIND_LABEL) as ImageKind[];

function guessKind(name: string): ImageKind {
  const n = name.toLowerCase();
  if (/ceph|lateral|sefalo|cepha/.test(n)) return "ceph";
  if (/pano|opg/.test(n)) return "pano";
  return "other";
}

async function dims(file: Blob): Promise<{ width: number; height: number }> {
  const bmp = await createImageBitmap(file);
  const d = { width: bmp.width, height: bmp.height };
  bmp.close();
  return d;
}

function Thumb({ img, onKind, onDelete }: { img: ImageRef; onKind: (k: ImageKind) => void; onDelete: () => void }) {
  const url = useImageUrl(img.id);
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="thumb">
      {url ? <img src={url} alt={`${IMAGE_KIND_LABEL[img.kind]}: ${img.name}`} /> : <div style={{ height: 130 }} />}
      <div className="meta">
        <select aria-label="Image type" value={img.kind} onChange={(e) => onKind(e.target.value as ImageKind)}>
          {KINDS.map((k) => (
            <option key={k} value={k}>{IMAGE_KIND_LABEL[k]}</option>
          ))}
        </select>
        <span className="muted" title={img.name}>{img.width} × {img.height}px</span>
        {!confirm ? (
          <button type="button" className="link danger" onClick={() => setConfirm(true)}>Remove</button>
        ) : (
          <span className="row">
            <button type="button" className="link danger" onClick={onDelete}>Confirm remove</button>
            <button type="button" className="link" onClick={() => setConfirm(false)}>Keep</button>
          </span>
        )}
      </div>
    </div>
  );
}

export function RecordsTab() {
  const { visit, updateVisit, apiKey, settings } = useStore();
  const [kind, setKind] = useState<ImageKind | "auto">("auto");
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const ai = useTask();
  const [aiNotes, setAiNotes] = useState<string | null>(null);

  const onFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    setUploadErr(null);
    const added: ImageRef[] = [];
    try {
      for (const f of Array.from(files)) {
        if (!f.type.startsWith("image/")) {
          setUploadErr(`${f.name} is not an image. Export DICOM files to JPEG or PNG first.`);
          continue;
        }
        const id = uid();
        const d = await dims(f);
        await putImage(id, f);
        added.push({ id, kind: kind === "auto" ? guessKind(f.name) : kind, name: f.name, ...d, addedAt: new Date().toISOString() });
      }
      updateVisit((v) => {
        v.images.push(...added);
        const ceph = added.find((a) => a.kind === "ceph");
        if (ceph && !v.ceph.imageId) v.ceph.imageId = ceph.id;
        const up = added.find((a) => a.kind === "occlusal-upper");
        if (up && !v.models.upper.imageId) v.models.upper.imageId = up.id;
        const lo = added.find((a) => a.kind === "occlusal-lower");
        if (lo && !v.models.lower.imageId) v.models.lower.imageId = lo.id;
      });
    } catch (e) {
      setUploadErr(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
    }
  };

  const photos = visit.images.filter((i) => i.kind.startsWith("intraoral") || i.kind.startsWith("extraoral") || i.kind.startsWith("occlusal"));

  const reviewPhotos = () =>
    ai.run(async () => {
      const blobs = [];
      for (const p of photos.slice(0, 12)) {
        const b = await getImage(p.id);
        if (b) blobs.push({ kind: p.kind, blob: b });
      }
      const res = await aiPhotoReview(apiKey, settings.model, blobs);
      updateVisit((v) => {
        for (const [k, val] of Object.entries(res.clinical) as [keyof Clinical, Clinical[keyof Clinical]][]) {
          if (val === undefined) continue;
          if (v.clinical[k] === undefined || v.clinical[k] === false) (v.clinical as Record<string, unknown>)[k] = val;
        }
        if (res.notes) v.clinical.notes = [v.clinical.notes, `AI photo review: ${res.notes}`].filter(Boolean).join("\n\n");
      });
      setAiNotes(res.notes);
    }, aiErrorMessage);

  return (
    <div className="stack">
      <section className="panel stack">
        <h2>Add records for {visit.label}</h2>
        <p className="muted small">
          Upload the lateral cephalogram, panoramic, occlusal photos or cast scans (with a ruler in view), and intraoral and extraoral photos. Images stay in
          this browser.
        </p>
        <div className="row">
          <label className="field">
            <span>Image type</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as ImageKind | "auto")}>
              <option value="auto">Detect from file name</option>
              {KINDS.map((k) => (
                <option key={k} value={k}>{IMAGE_KIND_LABEL[k]}</option>
              ))}
            </select>
          </label>
          <label className="btn primary" style={{ alignSelf: "flex-end", background: "var(--accent)", color: "#fff" }}>
            {uploading ? "Adding…" : "Choose images"}
            <input type="file" accept="image/*" multiple hidden disabled={uploading} onChange={(e) => onFiles(e.target.files)} />
          </label>
        </div>
        {uploadErr && <p className="error" role="alert">{uploadErr}</p>}
      </section>

      {visit.images.length === 0 ? (
        <div className="panel empty-state">No images for this visit yet.</div>
      ) : (
        <section className="panel stack">
          <h2>Images ({visit.images.length})</h2>
          <p className="muted small">Set the type of each image so the analysis tabs can find it.</p>
          <div className="gallery">
            {visit.images.map((img) => (
              <Thumb
                key={img.id}
                img={img}
                onKind={(k) =>
                  updateVisit((v) => {
                    const i = v.images.find((x) => x.id === img.id)!;
                    i.kind = k;
                    if (k === "ceph" && !v.ceph.imageId) v.ceph.imageId = img.id;
                    if (k === "occlusal-upper" && !v.models.upper.imageId) v.models.upper.imageId = img.id;
                    if (k === "occlusal-lower" && !v.models.lower.imageId) v.models.lower.imageId = img.id;
                  })
                }
                onDelete={async () => {
                  await deleteImage(img.id);
                  updateVisit((v) => {
                    v.images = v.images.filter((x) => x.id !== img.id);
                    if (v.ceph.imageId === img.id) v.ceph.imageId = undefined;
                    if (v.models.upper.imageId === img.id) v.models.upper.imageId = undefined;
                    if (v.models.lower.imageId === img.id) v.models.lower.imageId = undefined;
                  });
                }}
              />
            ))}
          </div>
        </section>
      )}

      <section className="panel stack">
        <h2>AI photo review</h2>
        <p className="muted small">
          Reads the intraoral, extraoral and occlusal photos and pre-fills empty clinical exam fields (molar and canine relation, profile, lips, crossbites).
          Fields you already filled are kept. Verify everything clinically.
        </p>
        <div className="row">
          <button type="button" className="ai" disabled={ai.busy || photos.length === 0 || !apiKey} onClick={reviewPhotos}>
            {ai.busy ? "Reviewing photos…" : `Review ${photos.length} photos with AI`}
          </button>
          {!apiKey && <span className="small muted">Add an API key in Settings to enable.</span>}
        </div>
        {ai.error && <p className="error" role="alert">{ai.error}</p>}
        {aiNotes && <p className="callout">{aiNotes}</p>}
      </section>
    </div>
  );
}
