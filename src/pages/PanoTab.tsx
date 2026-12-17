import { ImageCanvas } from "../components/ImageCanvas";
import { useStore, useTask } from "../hooks";
import { aiErrorMessage, aiPanoReview } from "../lib/ai";
import { getImage } from "../lib/storage";
import { ARCH_ORDER, TOOTH_STATUSES, TOOTH_STATUS_LABEL, type ToothStatus, toothName } from "../lib/teeth";

export function PanoTab() {
  const { visit, updateVisit, apiKey, settings } = useStore();
  const panos = visit.images.filter((i) => i.kind === "pano");
  const img = panos[0];
  const ai = useTask();
  const status = (t: number): ToothStatus => visit.pano.teeth[t] ?? "present";

  const run = () =>
    ai.run(async () => {
      const blob = await getImage(img.id);
      if (!blob) throw new Error("Gambar tidak ditemukan di penyimpanan lokal.");
      const res = await aiPanoReview(apiKey, settings.model, blob);
      updateVisit((v) => {
        v.pano.teeth = { ...v.pano.teeth, ...res.teeth };
        v.pano.findings = [v.pano.findings, `Telaah AI: ${res.findings}`].filter(Boolean).join("\n\n");
      });
    }, aiErrorMessage);

  const row = (teeth: number[]) => (
    <div className="chart">
      {teeth.map((t) => (
        <div key={t} className={`tooth ${status(t) !== "present" ? "flag" : ""}`}>
          <b>{t}</b>
          <select
            aria-label={`${t} ${toothName(t)}`}
            title={toothName(t)}
            value={status(t)}
            onChange={(e) =>
              updateVisit((v) => {
                const s = e.target.value as ToothStatus;
                if (s === "present") delete v.pano.teeth[t];
                else v.pano.teeth[t] = s;
              })
            }
          >
            {TOOTH_STATUSES.map((s) => (
              <option key={s} value={s}>{TOOTH_STATUS_LABEL[s]}</option>
            ))}
          </select>
        </div>
      ))}
    </div>
  );

  return (
    <div className="stack">
      {img ? (
        <ImageCanvas imageId={img.id} width={img.width} height={img.height} viewerHeight="55vh" />
      ) : (
        <div className="panel empty-state">Belum ada panoramik untuk kunjungan ini. Unggah di tab Data & foto.</div>
      )}
      <section className="panel stack">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2>Odontogram</h2>
          <button type="button" className="ai" disabled={!img || ai.busy || !apiKey} onClick={run}>
            {ai.busy ? "Membaca panoramik…" : "AI baca panoramik"}
          </button>
        </div>
        {ai.error && <p className="error" role="alert">{ai.error}</p>}
        <p className="small muted">Sisi kanan pasien ada di kiri, seperti pada panoramik. Tandai gigi yang bermasalah: saran ekstraksi memilih gigi tersebut dibanding premolar yang sehat.</p>
        {row(ARCH_ORDER.upper)}
        {row(ARCH_ORDER.lower)}
        <label className="field">
          <span>Temuan radiografis</span>
          <textarea value={visit.pano.findings} onChange={(e) => updateVisit((v) => void (v.pano.findings = e.target.value))} placeholder="Molar ketiga, bentuk dan panjang akar, resorpsi, tinggi tulang, kondilus, patologi" />
        </label>
      </section>
    </div>
  );
}
