import { useImageUrl } from "../hooks";
import type { Analysis } from "../lib/derive";
import { IMAGE_KIND_LABEL, type ImageKind, type Patient, type Visit } from "../lib/types";

/** The standard orthodontic record layout: face photos on top, occlusal views beside the case details, intraoral views below. */
const GRID: (ImageKind[] | "info")[] = [
  ["extraoral-profile"],
  ["extraoral-front"],
  ["extraoral-smile"],
  ["model-upper", "occlusal-upper"],
  "info",
  ["model-lower", "occlusal-lower"],
  ["intraoral-right"],
  ["intraoral-front"],
  ["intraoral-left"],
];

const PLACED = new Set(GRID.flatMap((g) => (g === "info" ? [] : g)));

function Cell({ visit, kinds, label }: { visit: Visit; kinds: ImageKind[]; label?: string }) {
  const img = kinds.map((k) => visit.images.find((i) => i.kind === k)).find(Boolean);
  const url = useImageUrl(img?.id);
  const name = label ?? IMAGE_KIND_LABEL[img?.kind ?? kinds[0]];
  return (
    <figure className="montage-cell">
      <div className="montage-frame">
        {url ? <img src={url} alt={name} /> : <span className="muted small">Belum ada {IMAGE_KIND_LABEL[kinds[kinds.length - 1]].toLowerCase()}</span>}
      </div>
      <figcaption>{name}</figcaption>
    </figure>
  );
}

function Tracing({ url, visit }: { url: string | null; visit: Visit }) {
  const raw = visit.images.find((i) => i.id === visit.ceph.imageId) ?? visit.images.find((i) => i.kind === "ceph");
  const rawUrl = useImageUrl(raw?.id);
  const src = url ?? rawUrl;
  return (
    <figure className="montage-cell">
      <div className="montage-frame tall">{src ? <img src={src} alt={url ? "Sefalogram dengan tracing" : "Sefalogram lateral"} /> : <span className="muted small">Belum ada sefalogram</span>}</div>
      <figcaption>{url ? "Sefalogram lateral dengan tracing" : "Sefalogram lateral"}</figcaption>
    </figure>
  );
}

export function PhotoMontage({ patient, visit, a, tracingUrl }: { patient: Patient; visit: Visit; a: Analysis; tracingUrl: string | null }) {
  // casts in occlusion print right, front, left, like the intraoral row; anything else follows
  const CAST_ORDER: ImageKind[] = ["model-right", "model-front", "model-left"];
  const rank = (k: ImageKind) => (CAST_ORDER.includes(k) ? CAST_ORDER.indexOf(k) : CAST_ORDER.length);
  const extra = visit.images.filter((i) => !PLACED.has(i.kind) && i.kind !== "ceph" && i.kind !== "pano").sort((a, b) => rank(a.kind) - rank(b.kind));
  return (
    <div className="montage">
      <section className="montage-page">
        <div className="montage-grid">
          {GRID.map((g, i) =>
            g === "info" ? (
              <div key="info" className="montage-info">
                <b>{patient.name}</b>
                {patient.recordNo && <span>No. RM {patient.recordNo}</span>}
                <span>{patient.sex === "female" ? "Perempuan" : "Laki-laki"}{a.age != null ? `, ${a.age.toFixed(1)} tahun` : ""}</span>
                <span>{visit.label} · {visit.date}</span>
              </div>
            ) : (
              <Cell key={i} visit={visit} kinds={g} />
            ),
          )}
        </div>
      </section>
      <section className="montage-page">
        <div className="montage-xray">
          <Cell visit={visit} kinds={["pano"]} label="Radiograf panoramik" />
          <Tracing url={tracingUrl} visit={visit} />
        </div>
        {extra.length > 0 && (
          <div className="montage-grid">
            {extra.map((img) => <Cell key={img.id} visit={{ ...visit, images: [img] }} kinds={[img.kind]} />)}
          </div>
        )}
      </section>
    </div>
  );
}
