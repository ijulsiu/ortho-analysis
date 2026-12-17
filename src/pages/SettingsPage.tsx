import { useState } from "react";
import { MEASURES } from "../lib/ceph/analyses";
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
    setMsg("Backup downloaded.");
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
        <h1>AI assistance</h1>
        <p className="muted">
          AI features send the selected image or the computed values to the Anthropic API with your own key. The key is stored only in this browser and is never
          included in backups. Patient names are not sent.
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
              setMsg(key.trim() ? "API key saved in this browser." : "API key removed.");
            }}
          >
            Save key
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
        <h1>Backup</h1>
        <p className="muted">All records live in this browser's storage. Export a backup regularly and before clearing browser data.</p>
        <div className="row">
          <button type="button" onClick={download}>Export backup (.json)</button>
          <label className="btn">
            Import backup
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
                  setMsg("Backup imported. It replaced the records in this browser.");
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
        <h1>Cephalometric norms</h1>
        <label className="field" style={{ maxWidth: 360 }}>
          <span>Norm set</span>
          <select value={preset.id} onChange={(e) => onSettings({ ...s, normPreset: e.target.value })}>
            {NORM_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
        </label>
        <p className="muted">{preset.description}</p>
        <p className="muted small">
          Skeletal Class I: {preset.eastmanCorrection ? "Eastman-corrected ANB" : "ANB"} {preset.anbClassI?.low ?? 0}° to {preset.anbClassI?.high ?? 4}°.
          {preset.anbClassI ? ` Source: ${preset.anbClassI.source}` : ""}
        </p>
        <p className="muted small">
          The Mean and SD columns override the norm set for one measure. Leave them blank to use the set. Overrides are saved in this browser and in backups.
        </p>
        <table>
          <thead>
            <tr>
              <th>Measure</th>
              <th>Analysis</th>
              <th className="r">In use</th>
              <th>Source</th>
              <th className="r">Mean</th>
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
                  <td className="muted">{m.group}</td>
                  <td className="r num">
                    {ov ? `${ov.mean} ± ${ov.sd}${m.unit}` : pv ? `${pv.mean} ± ${pv.sd}${m.unit}` : dynamic ? "from Co–A" : def ? `${def.mean} ± ${def.sd}${m.unit}` : "none"}
                  </td>
                  <td className="small muted" style={{ maxWidth: 260 }}>{ov ? "Your override" : pv ? pv.source : "Published default"}</td>
                  <td className="r">
                    <input type="number" step="0.1" aria-label={`${m.label} mean`} value={ov?.mean ?? ""} onChange={(e) => setNorm(m.id, "mean", e.target.value)} />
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
