import { useState } from "react";
import { GROUP_LABEL, MEASURES } from "../lib/ceph/analyses";
import { NORM_PRESETS, presetOf } from "../lib/ceph/norms";
import { MODELS } from "../lib/ai";
import { exportBackup, importBackup, setApiKey } from "../lib/storage";
import type { AppData, Settings } from "../lib/types";

interface Props {
  data: AppData;
  apiKey: string;
  onApiKey: (k: string) => void;
  onReplace: (d: AppData) => void;
  onSettings: (s: Settings) => void;
}

export function SettingsPage({ data, apiKey, onApiKey, onReplace, onSettings }: Props) {
  const [key, setKey] = useState(apiKey);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const s = data.settings;
  const preset = presetOf(s);

  const download = async () => {
    const blob = await exportBackup(data);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `ortho-analysis-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    localStorage.setItem("ortho-last-backup", new Date().toISOString());
    window.dispatchEvent(new Event("ortho-backup"));
    setMsg("Cadangan terunduh.");
  };

  const setNorm = (id: string, field: "mean" | "sd", value: string) => {
    const next = structuredClone(s);
    const m = MEASURES.find((x) => x.id === id)!;
    const base = next.normOverrides[id] ?? preset.values[id] ?? m.norm({ lm: {}, mmPerPx: 1, sex: "female", ageYears: 16 }) ?? { mean: 0, sd: 1 };
    if (value === "") {
      delete next.normOverrides[id];
    } else {
      next.normOverrides[id] = { mean: base.mean, sd: base.sd, [field]: +value };
    }
    onSettings(next);
  };

  return (
    <div className="stack" style={{ maxWidth: 900 }}>
      <section className="panel stack">
        <h1>Bantuan AI</h1>
        <p className="muted">
          Fitur AI mengirim gambar yang dipilih atau nilai hasil hitung ke Anthropic API dengan key Anda sendiri. Key hanya disimpan di browser ini dan tidak pernah
          ikut dalam cadangan. Nama pasien tidak dikirim.
        </p>
        <div className="row">
          <label className="field" style={{ flex: 1, minWidth: 260 }}>
            <span>Anthropic API key</span>
            <input type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-ant-…" />
          </label>
          <button
            type="button"
            className="primary"
            onClick={() => {
              setApiKey(key.trim());
              onApiKey(key.trim());
              setMsg(key.trim() ? "API key tersimpan di browser ini." : "API key dihapus.");
            }}
          >
            Simpan key
          </button>
          <label className="field">
            <span>Model</span>
            <select value={s.model} onChange={(e) => onSettings({ ...s, model: e.target.value })}>
              {MODELS.map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="panel stack">
        <h1>Cadangan</h1>
        <p className="muted">Semua data tersimpan di penyimpanan browser ini. Ekspor cadangan secara rutin dan sebelum menghapus data browser.</p>
        <div className="row">
          <button type="button" onClick={download}>Ekspor cadangan (.json)</button>
          <label className="btn">
            Impor cadangan
            <input
              type="file"
              accept="application/json"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setErr(null);
                try {
                  onReplace(await importBackup(f));
                  setMsg("Cadangan diimpor. Data di browser ini sudah diganti.");
                } catch (x) {
                  setErr(x instanceof Error ? x.message : String(x));
                }
              }}
            />
          </label>
        </div>
        {msg && <p role="status">{msg}</p>}
        {err && <p className="error" role="alert">{err}</p>}
      </section>

      <section className="panel stack">
        <h1>Norma sefalometri</h1>
        <label className="field" style={{ maxWidth: 360 }}>
          <span>Set norma</span>
          <select value={preset.id} onChange={(e) => onSettings({ ...s, normPreset: e.target.value })}>
            {NORM_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
        </label>
        <p className="muted">{preset.description}</p>
        <p className="muted small">
          Kelas I skeletal: {preset.eastmanCorrection ? "ANB koreksi Eastman" : "ANB"} {preset.anbClassI?.low ?? 0}° sampai {preset.anbClassI?.high ?? 4}°.
          {preset.anbClassI ? ` Sumber: ${preset.anbClassI.source}` : ""}
        </p>
        <p className="muted small">
          Kolom Rerata dan SD menimpa set norma untuk satu ukuran. Kosongkan untuk memakai set. Penimpaan disimpan di browser ini dan di cadangan.
        </p>
        <table>
          <thead>
            <tr>
              <th>Ukuran</th>
              <th>Analisis</th>
              <th className="r">Dipakai</th>
              <th>Sumber</th>
              <th className="r">Rerata</th>
              <th className="r">SD</th>
            </tr>
          </thead>
          <tbody>
            {MEASURES.map((m) => {
              const def = m.norm({ lm: {}, mmPerPx: 1, sex: "female", ageYears: 16 });
              const ov = s.normOverrides[m.id];
              const pv = preset.values[m.id];
              const dynamic = m.id === "Co-Gn" || m.id === "MMdiff" || m.id === "LAFH";
              return (
                <tr key={m.id}>
                  <td>{m.label}</td>
                  <td className="muted">{GROUP_LABEL[m.group]}</td>
                  <td className="r num">
                    {ov ? `${ov.mean} ± ${ov.sd}${m.unit}` : pv ? `${pv.mean} ± ${pv.sd}${m.unit}` : dynamic ? "dari Co–A" : def ? `${def.mean} ± ${def.sd}${m.unit}` : "tidak ada"}
                  </td>
                  <td className="small muted" style={{ maxWidth: 260 }}>{ov ? "Penimpaan Anda" : pv ? pv.source : "Standar publikasi"}</td>
                  <td className="r">
                    <input type="number" step="0.1" aria-label={`${m.label} rerata`} value={ov?.mean ?? ""} onChange={(e) => setNorm(m.id, "mean", e.target.value)} />
                  </td>
                  <td className="r">
                    <input type="number" step="0.1" min="0.1" aria-label={`${m.label} SD`} value={ov?.sd ?? ""} onChange={(e) => setNorm(m.id, "sd", e.target.value)} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
