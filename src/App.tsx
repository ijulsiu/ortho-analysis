import { useEffect, useMemo, useRef, useState } from "react";
import { StoreContext, type Store } from "./hooks";
import { emptyData, getApiKey, loadData, saveData, uid } from "./lib/storage";
import { type AppData, type Patient, type Visit, type VisitStage, ageAt, emptyVisit } from "./lib/types";
import { RecordsTab } from "./pages/RecordsTab";
import { CephTab } from "./pages/CephTab";
import { ModelsTab } from "./pages/ModelsTab";
import { ClinicalTab } from "./pages/ClinicalTab";
import { PanoTab } from "./pages/PanoTab";
import { AnalysisTab } from "./pages/AnalysisTab";
import { ProgressTab } from "./pages/ProgressTab";
import { SimulationTab } from "./pages/SimulationTab";
import { SettingsPage } from "./pages/SettingsPage";
import { PatientForm } from "./pages/PatientForm";

const TABS = [
  ["records", "Records"],
  ["ceph", "Cephalometric"],
  ["models", "Tooth size & space"],
  ["clinical", "Clinical exam"],
  ["pano", "Panoramic"],
  ["analysis", "Diagnosis & plan"],
  ["sim", "Simulation"],
  ["progress", "Progress"],
] as const;
type Tab = (typeof TABS)[number][0];

export default function App() {
  const [data, setData] = useState<AppData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [patientId, setPatientId] = useState<string | null>(null);
  const [visitId, setVisitId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("records");
  const [view, setView] = useState<"patient" | "new" | "settings" | "edit">("patient");
  const [apiKey, setApiKeyState] = useState(getApiKey());
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [query, setQuery] = useState("");
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    loadData()
      .then(setData)
      .catch((e) => {
        setLoadError(String(e));
        setData(emptyData());
      });
  }, []);

  const commit = (next: AppData) => {
    setData(next);
    setSaveState("saving");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      saveData(next)
        .then(() => setSaveState("saved"))
        .catch(() => setSaveState("error"));
    }, 400);
  };

  const patient = data?.patients.find((p) => p.id === patientId) ?? null;
  const visits = useMemo(
    () => (data && patient ? data.visits.filter((v) => v.patientId === patient.id).sort((a, b) => a.date.localeCompare(b.date)) : []),
    [data, patient],
  );
  const visit = visits.find((v) => v.id === visitId) ?? visits[visits.length - 1] ?? null;

  if (!data) return <div className="empty-state">Loading records…</div>;

  const addVisit = (stage: VisitStage) => {
    if (!patient) return;
    const n = visits.length;
    const v = emptyVisit(uid(), patient.id, stage, n === 0 ? "T0" : `T${n}`);
    commit({ ...data, visits: [...data.visits, v] });
    setVisitId(v.id);
  };

  const createPatient = (p: Patient) => {
    const v = emptyVisit(uid(), p.id, "Initial records", "T0");
    commit({ ...data, patients: [...data.patients, p], visits: [...data.visits, v] });
    setPatientId(p.id);
    setVisitId(v.id);
    setView("patient");
    setTab("records");
  };

  const store: Store | null =
    patient && visit
      ? {
          data,
          patient,
          visit,
          visits,
          settings: data.settings,
          apiKey,
          updateVisit: (fn) => {
            const copy = structuredClone(visit);
            fn(copy);
            commit({ ...data, visits: data.visits.map((v) => (v.id === copy.id ? copy : v)) });
          },
          updatePatient: (fn) => {
            const copy = structuredClone(patient);
            fn(copy);
            commit({ ...data, patients: data.patients.map((p) => (p.id === copy.id ? copy : p)) });
          },
          updateSettings: (fn) => {
            const s = structuredClone(data.settings);
            fn(s);
            commit({ ...data, settings: s });
          },
        }
      : null;

  const filtered = data.patients.filter((p) => `${p.name} ${p.recordNo ?? ""}`.toLowerCase().includes(query.toLowerCase()));
  const age = patient && visit ? ageAt(patient, visit.date) : null;

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">Ortho Analysis</div>
        <button type="button" className="primary" onClick={() => setView("new")}>New patient</button>
        <input type="search" placeholder="Search patients" aria-label="Search patients" value={query} onChange={(e) => setQuery(e.target.value)} />
        <ul className="plist">
          {filtered.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                aria-current={p.id === patientId && view === "patient"}
                onClick={() => {
                  setPatientId(p.id);
                  setVisitId(null);
                  setView("patient");
                }}
              >
                {p.name}
                <div className="small muted">{p.recordNo || "No record number"}</div>
              </button>
            </li>
          ))}
          {data.patients.length === 0 && <li className="small muted">No patients yet. Create one to start.</li>}
        </ul>
        <div style={{ marginTop: "auto" }} className="stack">
          <button type="button" onClick={() => setView("settings")}>Settings & backup</button>
          <div className="small muted" role="status">
            {saveState === "saving" ? "Saving…" : saveState === "error" ? <span className="error">Save failed: export a backup.</span> : "All changes saved in this browser."}
          </div>
          {loadError && <div className="small error">Could not open local storage: {loadError}</div>}
        </div>
      </aside>

      <main className="main">
        {view === "settings" && (
          <SettingsPage
            data={data}
            apiKey={apiKey}
            onApiKey={setApiKeyState}
            onReplace={(d) => {
              commit(d);
              setPatientId(null);
              setVisitId(null);
            }}
            onSettings={(s) => commit({ ...data, settings: s })}
          />
        )}
        {view === "new" && <PatientForm onSave={createPatient} onCancel={() => setView("patient")} />}
        {view === "edit" && patient && (
          <PatientForm
            initial={patient}
            onSave={(p) => {
              commit({ ...data, patients: data.patients.map((x) => (x.id === p.id ? p : x)) });
              setView("patient");
            }}
            onCancel={() => setView("patient")}
            onDelete={() => {
              commit({ ...data, patients: data.patients.filter((x) => x.id !== patient.id), visits: data.visits.filter((v) => v.patientId !== patient.id) });
              setPatientId(null);
              setView("patient");
            }}
          />
        )}
        {view === "patient" && !patient && (
          <div className="empty-state">
            <h1>Select or create a patient</h1>
            <p>Records stay in this browser. Nothing is uploaded unless you use an AI feature with your own API key.</p>
          </div>
        )}
        {view === "patient" && patient && store && visit && (
          <StoreContext.Provider value={store}>
            <div className="header">
              <div>
                <h1>{patient.name}</h1>
                <div className="muted small">
                  {patient.sex === "female" ? "Female" : "Male"}
                  {age != null ? `, ${age.toFixed(1)} years at this visit` : ""}
                  {patient.recordNo ? ` · ${patient.recordNo}` : ""}
                  {patient.chiefComplaint ? ` · Complaint: ${patient.chiefComplaint}` : ""}
                </div>
              </div>
              <div className="row">
                <label className="field">
                  <span>Visit</span>
                  <select value={visit.id} onChange={(e) => setVisitId(e.target.value)}>
                    {visits.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label} · {v.date} · {v.stage}
                      </option>
                    ))}
                  </select>
                </label>
                <VisitEditor visit={visit} onChange={(fn) => store.updateVisit(fn)} />
                <button type="button" onClick={() => addVisit("Progress")}>New visit</button>
                <button type="button" onClick={() => setView("edit")}>Edit patient</button>
              </div>
            </div>
            <div className="tabs" role="tablist">
              {TABS.map(([id, label]) => (
                <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
                  {label}
                </button>
              ))}
            </div>
            <div role="tabpanel">
              {tab === "records" && <RecordsTab />}
              {tab === "sim" && <SimulationTab />}
              {tab === "ceph" && <CephTab />}
              {tab === "models" && <ModelsTab />}
              {tab === "clinical" && <ClinicalTab />}
              {tab === "pano" && <PanoTab />}
              {tab === "analysis" && <AnalysisTab />}
              {tab === "progress" && <ProgressTab onOpenVisit={(id) => setVisitId(id)} />}
            </div>
          </StoreContext.Provider>
        )}
      </main>
    </div>
  );
}

function VisitEditor({ visit, onChange }: { visit: Visit; onChange: (fn: (v: Visit) => void) => void }) {
  return (
    <>
      <label className="field">
        <span>Date</span>
        <input type="date" value={visit.date} onChange={(e) => onChange((v) => void (v.date = e.target.value))} />
      </label>
      <label className="field">
        <span>Stage</span>
        <select value={visit.stage} onChange={(e) => onChange((v) => void (v.stage = e.target.value as VisitStage))}>
          {(["Initial records", "Progress", "Debond", "Retention"] as VisitStage[]).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
    </>
  );
}
