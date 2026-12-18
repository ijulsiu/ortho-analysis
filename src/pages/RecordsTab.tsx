import { useState } from "react";
import { useImageUrl, useStore, useTask } from "../hooks";
import { aiErrorMessage, aiPhotoReview } from "../lib/ai";
import { deleteImage, getImage, putImage, uid } from "../lib/storage";
import { ImageEditor } from "../components/ImageEditor";
import { ARCH_IMAGE_KINDS, IMAGE_KIND_LABEL, type Clinical, type ImageKind, type ImageRef, type Visit } from "../lib/types";

const KINDS = Object.keys(IMAGE_KIND_LABEL) as ImageKind[];

function guessKind(name: string): ImageKind {
  const n = name.toLowerCase();
  // study casts first: "model samping" or "cast lateral" is a cast photo, not a cephalogram
  if (/model|cetak|cast|gips|stone/.test(n) && !/ceph|sefalo/.test(n)) {
    if (/depan|front|anterior|frontal/.test(n)) return "model-front";
    if (/kanan|right|\bka\b/.test(n)) return "model-right";
    if (/kiri|left|\bki\b/.test(n)) return "model-left";
    if (/atas|upper|maks|max|\bra\b/.test(n)) return "model-upper";
    if (/bawah|lower|mand|\brb\b/.test(n)) return "model-lower";
  }
  if (/ceph|lateral|sefalo|cepha/.test(n)) return "ceph";
  if (/pano|opg/.test(n)) return "pano";
  return "other";
}

/**
 * Use a new arch image for tooth-width tracing when the arch has none yet. A study-cast photo also
 * replaces an intraoral occlusal photo, because the cast is the better source; it never replaces another cast.
 */
function assignArchImage(v: Visit, img: ImageRef) {
  for (const arch of ["upper", "lower"] as const) {
    const kinds = ARCH_IMAGE_KINDS[arch];
    const rank = kinds.indexOf(img.kind);
    if (rank < 0) continue;
    const m = v.models[arch];
    const cur = v.images.find((i) => i.id === m.imageId);
    const curRank = cur ? kinds.indexOf(cur.kind) : -1;
    if (!cur || curRank < 0 || (rank < curRank && !hasTracing(m))) m.imageId = img.id;
  }
}

/** Points traced on one image do not transfer to another, so a traced image is kept. */
function hasTracing(m: Visit["models"]["upper"]) {
  return Object.keys(m.points).length > 0 || m.perimeterPoints.length > 0 || !!m.calibration.p1;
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
  const [editing, setEditing] = useState(false);
  return (
    <div className="thumb">
      {editing && <ImageEditor img={img} onClose={() => setEditing(false)} />}
      {url ? <img src={url} alt={`${IMAGE_KIND_LABEL[img.kind]}: ${img.name}`} /> : <div style={{ height: 130 }} />}
      <div className="meta">
        <select aria-label="Jenis gambar" value={img.kind} onChange={(e) => onKind(e.target.value as ImageKind)}>
          {KINDS.map((k) => (
            <option key={k} value={k}>{IMAGE_KIND_LABEL[k]}</option>
          ))}
        </select>
        <span className="muted" title={img.name}>{img.width} × {img.height}px</span>
        <button type="button" className="link" onClick={() => setEditing(true)}>Putar / luruskan{img.edit ? " (diedit)" : ""}</button>
        {!confirm ? (
          <button type="button" className="link danger" onClick={() => setConfirm(true)}>Hapus</button>
        ) : (
          <span className="row">
            <button type="button" className="link danger" onClick={onDelete}>Ya, hapus</button>
            <button type="button" className="link" onClick={() => setConfirm(false)}>Jangan</button>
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
          setUploadErr(`${f.name} bukan gambar. Ekspor file DICOM ke JPEG atau PNG dulu.`);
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
        for (const a of added) assignArchImage(v, a);
      });
    } catch (e) {
      setUploadErr(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
    }
  };

  const photos = visit.images.filter((i) => i.kind.startsWith("intraoral") || i.kind.startsWith("extraoral") || i.kind.startsWith("occlusal") || i.kind.startsWith("model"));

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
        if (res.notes) v.clinical.notes = [v.clinical.notes, `Telaah foto oleh AI: ${res.notes}`].filter(Boolean).join("\n\n");
      });
      setAiNotes(res.notes);
    }, aiErrorMessage);

  return (
    <div className="stack">
      <section className="panel stack">
        <h2>Tambah data untuk {visit.label}</h2>
        <p className="muted small">
          Unggah sefalogram lateral, panoramik, foto model studi (cetakan gigi) atau foto oklusal (dengan penggaris terlihat), serta foto intraoral dan
          ekstraoral. Untuk ukuran gigi, foto model studi lebih akurat daripada foto oklusal intraoral. Gambar tetap
          di browser ini.
        </p>
        <div className="row">
          <label className="field">
            <span>Jenis gambar</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as ImageKind | "auto")}>
              <option value="auto">Deteksi dari nama file</option>
              {KINDS.map((k) => (
                <option key={k} value={k}>{IMAGE_KIND_LABEL[k]}</option>
              ))}
            </select>
          </label>
          <label className="btn primary" style={{ alignSelf: "flex-end" }}>
            {uploading ? "Menambahkan…" : "Pilih gambar"}
            <input type="file" accept="image/*" multiple hidden disabled={uploading} onChange={(e) => onFiles(e.target.files)} />
          </label>
        </div>
        {uploadErr && <p className="error" role="alert">{uploadErr}</p>}
      </section>

      {visit.images.length === 0 ? (
        <div className="panel empty-state">Belum ada gambar untuk kunjungan ini.</div>
      ) : (
        <section className="panel stack">
          <h2>Gambar ({visit.images.length})</h2>
          <p className="muted small">Tentukan jenis tiap gambar agar tab analisis dapat menemukannya.</p>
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
                    assignArchImage(v, i);
                  })
                }
                onDelete={async () => {
                  await deleteImage(img.id);
                  if (img.edit) await deleteImage(img.edit.originalId);
                  updateVisit((v) => {
                    v.images = v.images.filter((x) => x.id !== img.id);
                    if (v.ceph.imageId === img.id) v.ceph.imageId = undefined;
                    if (v.models.upper.imageId === img.id) v.models.upper.imageId = undefined;
                    if (v.models.lower.imageId === img.id) v.models.lower.imageId = undefined;
                    if (v.face?.profile.imageId === img.id) v.face.profile.imageId = undefined;
                    if (v.face?.frontal.imageId === img.id) v.face.frontal.imageId = undefined;
                  });
                }}
              />
            ))}
          </div>
        </section>
      )}

      <section className="panel stack">
        <h2>Telaah foto dengan AI</h2>
        <p className="muted small">
          Membaca foto intraoral, ekstraoral dan oklusal lalu mengisi kolom pemeriksaan klinis yang masih kosong (relasi molar dan kaninus, profil, bibir, gigitan silang).
          Kolom yang sudah Anda isi tidak diubah. Verifikasi semuanya secara klinis.
        </p>
        <div className="row">
          <button type="button" className="ai" disabled={ai.busy || photos.length === 0 || !apiKey} onClick={reviewPhotos}>
            {ai.busy ? "Menelaah foto…" : `Telaah ${photos.length} foto dengan AI`}
          </button>
          {!apiKey && <span className="small muted">Tambahkan API key di Pengaturan untuk mengaktifkan.</span>}
        </div>
        {ai.error && <p className="error" role="alert">{ai.error}</p>}
        {aiNotes && <p className="callout">{aiNotes}</p>}
      </section>
    </div>
  );
}
