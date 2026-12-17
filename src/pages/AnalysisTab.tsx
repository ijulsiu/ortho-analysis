import { useMemo, useState } from "react";
import { type Lang, PatientSummary } from "../components/PatientSummary";
import { MeasureTable } from "../components/MeasureTable";
import { SpaceSummary } from "../components/SpaceSummary";
import { useStore, useTask } from "../hooks";
import { aiErrorMessage, aiReport } from "../lib/ai";
import { analyse, type Analysis } from "../lib/derive";
import { type Diagnosis, type Finding, diagnose } from "../lib/diagnosis";
import { toothName } from "../lib/teeth";
import { presetOf } from "../lib/ceph/norms";
import type { Patient, Visit } from "../lib/types";

const DOMAINS: Finding["domain"][] = ["Skeletal", "Vertical", "Dental", "Transverse", "Soft tissue", "Space", "Growth", "Radiographic"];

const DECISION_LABEL: Record<Diagnosis["decision"], string> = {
  "insufficient data": "Insufficient data",
  "non-extraction": "Non-extraction",
  borderline: "Borderline",
  extraction: "Extraction indicated",
  "surgical opinion": "Orthognathic opinion advised",
};

/** Plain-text case summary for the AI report. No name or record number is included. */
function caseSummary(p: Patient, v: Visit, a: Analysis, d: Diagnosis): string {
  const lines: string[] = [];
  lines.push(`Sex: ${p.sex}. Age: ${a.age != null ? a.age.toFixed(1) : "unknown"}. CVM: ${v.ceph.cvm ?? "not assessed"}.`);
  if (p.chiefComplaint) lines.push(`Chief complaint: ${p.chiefComplaint}`);
  if (p.medicalHistory) lines.push(`History: ${p.medicalHistory}`);
  lines.push("", "Cephalometric values (value | norm mean ± SD):");
  for (const r of a.ceph) if (r.value != null) lines.push(`- ${r.def.label}: ${r.value.toFixed(1)}${r.def.unit}${r.norm ? ` | ${r.norm.mean.toFixed(1)} ± ${r.norm.sd}` : ""}`);
  if (!a.cephCalibrated) lines.push("(Cephalogram not calibrated: millimetre values unavailable.)");
  lines.push("", "Clinical:", JSON.stringify(v.clinical));
  lines.push("", "Space analysis:");
  for (const s of [a.upper, a.lower]) {
    lines.push(`- ${s.arch}: required ${s.required?.toFixed(1) ?? "?"} mm, available ${s.available?.toFixed(1) ?? "?"} mm, total ${s.total?.toFixed(1) ?? "?"} mm (${s.items.map((i) => `${i.label} ${i.mm.toFixed(1)}`).join("; ")})`);
  }
  const bw = Object.entries(a.widths).filter(([, w]) => w != null).map(([t, w]) => `${t}:${w!.toFixed(1)}`).join(", ");
  lines.push(`Tooth widths (mm): ${bw || "none"}`);
  if (a.bolton.overall) lines.push(`Bolton overall ${a.bolton.overall.ratio.toFixed(1)}%`);
  if (a.bolton.anterior) lines.push(`Bolton anterior ${a.bolton.anterior.ratio.toFixed(1)}%`);
  lines.push("", "Panoramic chart (non-present teeth):", JSON.stringify(v.pano.teeth), v.pano.findings);
  lines.push("", "Rule-based assessment:", d.headline, `Decision: ${d.decision}`, ...d.decisionReasons);
  for (const o of d.options) lines.push(`Option ${o.label}: ${o.teeth.join(", ")}. ${o.rationale}`);
  lines.push(...d.dataGaps.map((g) => `Data gap: ${g}`));
  return lines.join("\n");
}

export function AnalysisTab() {
  const { patient, visit, settings, apiKey, updateVisit } = useStore();
  const a = useMemo(() => analyse(patient, visit, settings), [patient, visit, settings]);
  const d = useMemo(() => diagnose(patient, visit, a), [patient, visit, a]);
  const ai = useTask();
  const [view, setView] = useState<"clinician" | "patient">("clinician");
  const [lang, setLang] = useState<Lang>("id");

  const decisionClass = d.decision === "extraction" || d.decision === "surgical opinion" ? "bad" : d.decision === "borderline" ? "warn" : "";

  const runReport = () =>
    ai.run(async () => {
      const text = await aiReport(apiKey, settings.model, caseSummary(patient, visit, a, d));
      updateVisit((v) => void (v.aiReport = { text, createdAt: new Date().toISOString(), model: settings.model }));
    }, aiErrorMessage);

  return (
    <div className="stack report">
      <div className="row noprint" style={{ justifyContent: "space-between" }}>
        <div className="row" role="group" aria-label="Report type">
          <button type="button" aria-pressed={view === "clinician"} className={view === "clinician" ? "primary" : ""} onClick={() => setView("clinician")}>Clinician report</button>
          <button type="button" aria-pressed={view === "patient"} className={view === "patient" ? "primary" : ""} onClick={() => setView("patient")}>Patient summary</button>
          {view === "patient" && (
            <select aria-label="Summary language" value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
              <option value="id">Bahasa Indonesia</option>
              <option value="en">English</option>
            </select>
          )}
        </div>
        <button type="button" onClick={() => window.print()}>Print or save as PDF</button>
      </div>
      {view === "patient" ? (
        <PatientSummary patient={patient} visit={visit} a={a} d={d} lang={lang} />
      ) : (
      <>

      <section className="panel stack">
        <h4>Diagnosis</h4>
        <h1>{d.headline}</h1>
        <p className="muted">{patient.name} · {visit.label} · {visit.date} · {d.growth}</p>
        {d.dataGaps.length > 0 && (
          <div className="callout warn">
            <b>Incomplete records.</b> The conclusions below use only what is available.
            <ul>{d.dataGaps.map((g) => <li key={g}>{g}</li>)}</ul>
          </div>
        )}
      </section>

      <section className="panel stack">
        <h2>Extraction assessment</h2>
        <div className={`callout ${decisionClass}`}>
          <b>{DECISION_LABEL[d.decision]}</b>
          <ul>{d.decisionReasons.map((r) => <li key={r}>{r}</li>)}</ul>
        </div>
        {d.options.length > 0 && (
          <div className="grid2">
            {d.options.map((o) => (
              <div key={o.label} className="option stack">
                <h3>{o.label}</h3>
                <div className="teeth">{o.teeth.join(" · ")}</div>
                <div className="small muted">{o.teeth.map((t) => `${t} ${toothName(t)}`).join(", ")}</div>
                <p className="small">{o.rationale}</p>
                {(["upper", "lower"] as const).map((arch) =>
                  o.anchorage[arch] ? (
                    <p key={arch} className="small">
                      <b>{arch === "upper" ? "Upper" : "Lower"}:</b> space gained {o.gained[arch] != null ? `${o.gained[arch]!.toFixed(1)} mm` : "unknown (widths missing)"}. {o.anchorage[arch]}
                    </p>
                  ) : null,
                )}
              </div>
            ))}
          </div>
        )}
        {d.alternatives.length > 0 && (
          <div>
            <h4>Alternatives and sequencing</h4>
            <ul>{d.alternatives.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        )}
        <div>
          <h4>Cautions</h4>
          <ul>{d.cautions.map((x) => <li key={x}>{x}</li>)}</ul>
        </div>
      </section>

      <section className="panel stack">
        <h2>Problem list</h2>
        {DOMAINS.map((dom) => {
          const fs = d.findings.filter((f) => f.domain === dom);
          if (!fs.length) return null;
          return (
            <div key={dom}>
              <h4>{dom}</h4>
              <ul>
                {fs.map((f) => (
                  <li key={f.text}>
                    {f.level !== "info" && <span className={`tag ${f.level}`}>{f.level}</span>} {f.text}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>

      <div className="grid2">
        <section className="panel">
          <h2>Cephalometric analysis</h2>
          <p className="small muted">
            Norms: {presetOf(settings).label}
            {Object.keys(settings.normOverrides).length > 0 && `, ${Object.keys(settings.normOverrides).length} of your overrides`}. Change in Settings.
          </p>
          <MeasureTable results={a.ceph} />
        </section>
        <section className="panel">
          <SpaceSummary analysis={a} />
        </section>
      </div>

      <section className="panel stack">
        <div className="row noprint" style={{ justifyContent: "space-between" }}>
          <h2>AI case review</h2>
          <button type="button" className="ai" disabled={ai.busy || !apiKey} onClick={runReport}>
            {ai.busy ? "Writing review…" : visit.aiReport ? "Regenerate" : "Generate AI review"}
          </button>
        </div>
        <p className="small muted noprint">Sends the computed values above, without the patient's name, to the selected model. It cross-checks the rule-based plan and flags implausible values.</p>
        {!apiKey && <p className="small muted noprint">Add an API key in Settings to enable.</p>}
        {ai.error && <p className="error" role="alert">{ai.error}</p>}
        {visit.aiReport ? (
          <>
            <p className="small muted">Generated {new Date(visit.aiReport.createdAt).toLocaleString()} by {visit.aiReport.model}. Review before use.</p>
            <pre>{visit.aiReport.text}</pre>
          </>
        ) : (
          <p className="muted">No AI review for this visit.</p>
        )}
      </section>
      </>
      )}
    </div>
  );
}
