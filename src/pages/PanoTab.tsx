import { ImageCanvas } from "../components/ImageCanvas";
import { useStore, useTask } from "../hooks";
import { aiErrorMessage, aiPanoReview } from "../lib/ai";
import { CONFIDENCE_LABEL, PANO_CONDITION_LABEL, type PanoCondition, chartStatus } from "../lib/pano";
import { getImage } from "../lib/storage";
import { ARCH_ORDER, TOOTH_STATUSES, TOOTH_STATUS_LABEL, type ToothStatus, toothName } from "../lib/teeth";

/** Findings that need attention before or during orthodontic treatment get a stronger tag. */
const URGENT: PanoCondition[] = ["periapical lesion", "deep caries", "fracture", "root resorption"];

export function PanoTab() {
  const { visit, updateVisit, apiKey, settings } = useStore();
  const panos = visit.images.filter((i) => i.kind === "pano");
  const img = panos[0];
  const ai = useTask();
  const reading = visit.pano.ai;
  const status = (t: number): ToothStatus => visit.pano.teeth[t] ?? "present";
  const aiTeeth = new Set(reading?.teeth.map((f) => f.tooth));

  const run = () =>
    ai.run(async () => {
      const blob = await getImage(img.id);
      if (!blob) throw new Error("Gambar tidak ditemukan di penyimpanan lokal.");
      const res = await aiPanoReview(apiKey, settings.model, blob);
      updateVisit((v) => {
        v.pano.ai = { ...res, createdAt: new Date().toISOString(), model: settings.model };
        // fill the chart only where the clinician has not marked the tooth yet
        for (const f of res.teeth) {
          const s = chartStatus(f.conditions);
          if (s && !v.pano.teeth[f.tooth] && f.tooth < 50) v.pano.teeth[f.tooth] = s;
        }
      });
    }, aiErrorMessage);

  const row = (teeth: number[]) => (
    <div className="chart">
      {teeth.map((t) => (
        <div key={t} className={`tooth ${status(t) !== "present" ? "flag" : ""}`}>
          <b>
            {t}
            {aiTeeth.has(t) && <span className="tag ai" title="Ada temuan AI">AI</span>}
          </b>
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
          <h2>Analisis panoramik AI</h2>
          <div className="row">
            {reading && (
              <button type="button" className="link danger" onClick={() => updateVisit((v) => void (v.pano.ai = undefined))}>Hapus hasil AI</button>
            )}
            <button type="button" className="ai" disabled={!img || ai.busy || !apiKey} onClick={run}>
              {ai.busy ? "Membaca panoramik…" : reading ? "Baca ulang dengan AI" : "AI baca panoramik"}
            </button>
          </div>
        </div>
        <p className="small muted">
          AI memeriksa tiap gigi: lesi periapikal (curiga abses), karies, tumpatan, mahkota, perawatan saluran akar, apeks belum menutup, resorpsi akar, impaksi,
          gigi hilang, persistensi gigi sulung dan lainnya. Baris yang tidak Anda hapus ikut dalam diagnosis.
        </p>
        {!apiKey && <p className="small muted">Tambahkan API key di Pengaturan untuk mengaktifkan.</p>}
        {ai.error && <p className="error" role="alert">{ai.error}</p>}
        {reading && (
          <>
            <div className="callout warn small">
              Draf AI, periksa setiap baris pada gambar. Panoramik kurang tajam untuk karies dan lesi periapikal kecil: konfirmasi dengan radiograf periapikal atau
              bitewing dan pemeriksaan klinis. Hapus baris yang salah.
            </div>
            {reading.teeth.length === 0 ? (
              <p className="muted">AI tidak menemukan kelainan per gigi.</p>
            ) : (
              <table>
                <thead>
                  <tr><th>Gigi</th><th>Temuan</th><th>Keterangan</th><th>Keyakinan</th><th /></tr>
                </thead>
                <tbody>
                  {reading.teeth.map((f, i) => (
                    <tr key={`${f.tooth}-${i}`} className={f.conditions.some((c) => URGENT.includes(c)) ? "mild" : ""}>
                      <td className="num" title={f.tooth < 50 ? toothName(f.tooth) : "gigi sulung"}><b>{f.tooth}</b></td>
                      <td>
                        {f.conditions.map((c) => (
                          <span key={c} className={`tag ${URGENT.includes(c) ? "marked" : ""}`} style={{ marginRight: 4 }}>{PANO_CONDITION_LABEL[c]}</span>
                        ))}
                      </td>
                      <td className="small">{f.note}</td>
                      <td className="small">{CONFIDENCE_LABEL[f.confidence]}</td>
                      <td>
                        <button
                          type="button"
                          className="link danger"
                          aria-label={`Hapus temuan gigi ${f.tooth}`}
                          onClick={() => updateVisit((v) => void v.pano.ai?.teeth.splice(i, 1))}
                        >
                          Hapus
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {reading.general && (
              <div>
                <h4>Temuan umum</h4>
                <p className="small">{reading.general}</p>
              </div>
            )}
            <p className="small muted">Dibaca {new Date(reading.createdAt).toLocaleString("id-ID")} oleh {reading.model}.</p>
          </>
        )}
      </section>

      <section className="panel stack">
        <h2>Odontogram</h2>
        <p className="small muted">
          Sisi kanan pasien ada di kiri, seperti pada panoramik. Tandai gigi yang bermasalah: saran ekstraksi memilih gigi tersebut dibanding premolar yang sehat.
          AI hanya mengisi gigi yang belum Anda tandai.
        </p>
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
