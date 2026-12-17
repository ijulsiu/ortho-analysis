import { useEffect, useMemo, useRef, useState } from "react";
import { StoreContext, type Store } from "./hooks";
import { emptyData, getApiKey, loadData, saveData, uid } from "./lib/storage";
import { type AppData, type Patient, type Visit, type VisitStage, STAGE_LABEL, ageAt, emptyVisit } from "./lib/types";
import { RecordsTab } from "./pages/RecordsTab";
import { CephTab } from "./pages/CephTab";
import type { DataGap, Focus } from "./lib/diagnosis";
import { FaceTab } from "./pages/FaceTab";
import { FACE_LANDMARKS, faceOf } from "./lib/face";
import { ModelsTab } from "./pages/ModelsTab";
import { ClinicalTab } from "./pages/ClinicalTab";
import { PanoTab } from "./pages/PanoTab";
import { AnalysisTab } from "./pages/AnalysisTab";
import { ProgressTab } from "./pages/ProgressTab";
import { SimulationTab } from "./pages/SimulationTab";
import { SettingsPage } from "./pages/SettingsPage";
import { LANDMARKS } from "./lib/ceph/landmarks";
import { MOLAR_TO_MOLAR } from "./lib/teeth";
import { PatientForm } from "./pages/PatientForm";

type Tab = "records" | "clinical" | "ceph" | "face" | "models" | "pano" | "analysis" | "sim" | "progress";

/** Tabs grouped in the order the work is done: collect records, trace, then read the results. */
const STEPS: [string, [Tab, string][]][] = [
  ["Rekam", [["records", "Data & foto"], ["clinical", "Pemeriksaan klinis"]]],
  ["Tracing", [["ceph", "Sefalometri"], ["face", "Foto wajah"], ["models", "Gigi & ruang"], ["pano", "Panoramik"]]],
  ["Hasil", [["analysis", "Diagnosis & rencana"], ["sim", "Simulasi"], ["progress", "Perkembangan"]]],
];

/** Short progress note shown after a tab name, only where there is a countable amount of work. */
function tabProgress(tab: Tab, visit: Visit): string | null {
  if (tab === "records") return visit.images.length ? `${visit.images.length}` : null;
  // a point marked not visible is done: it was looked for
  if (tab === "ceph") return `${Object.keys(visit.ceph.landmarks).length + (visit.ceph.notVisible?.length ?? 0)}/${LANDMARKS.length}`;
  if (tab === "face") {
    const f = faceOf(visit);
    const n = (["profile", "frontal"] as const).reduce((a, vw) => a + Object.keys(f[vw].landmarks).length + (f[vw].notVisible?.length ?? 0), 0);
    return n ? `${n}/${FACE_LANDMARKS.profile.length + FACE_LANDMARKS.frontal.length}` : null;
  }
  if (tab === "models") {
    const n = (["upper", "lower"] as const).reduce((a, arch) => a + MOLAR_TO_MOLAR[arch].filter((t) => visit.models[arch].points[t]?.m && visit.models[arch].points[t]?.d).length, 0);
    return `${n}/24`;
  }
  return null;
}

type Theme = "light" | "dark" | "system";
const THEME_KEY = "ortho-theme";

function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem(THEME_KEY) as Theme) || "light");
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && mq.matches);
      document.documentElement.dataset.theme = dark ? "dark" : "light";
    };
    // reports always print on white paper
    const toLight = () => void (document.documentElement.dataset.theme = "light");
    apply();
    localStorage.setItem(THEME_KEY, theme);
    mq.addEventListener("change", apply);
    window.addEventListener("beforeprint", toLight);
    window.addEventListener("afterprint", apply);
    return () => {
      mq.removeEventListener("change", apply);
      window.removeEventListener("beforeprint", toLight);
      window.removeEventListener("afterprint", apply);
    };
  }, [theme]);
  return [theme, setTheme];
}

/** How old the last downloaded backup is. Data lives only in this browser, so an old backup is a real risk. */
function BackupStatus({ lastBackup, hasData, onOpen }: { lastBackup: string | null; hasData: boolean; onOpen: () => void }) {
  if (!hasData) return null;
  const days = lastBackup ? Math.floor((Date.now() - new Date(lastBackup).getTime()) / 86400000) : null;
  const stale = days == null || days >= 7;
  const text = days == null ? "Belum pernah dicadangkan." : days === 0 ? "Cadangan terakhir hari ini." : `Cadangan terakhir ${days} hari lalu.`;
  return (
    <div className={`small ${stale ? "backup-stale" : "muted"}`}>
      {text}{" "}
      {stale && <button type="button" className="link" onClick={onOpen}>Buat cadangan</button>}
    </div>
  );
}

/** Save state for the header: when the last change reached this browser's storage. */
function SaveBadge({ state, at }: { state: string; at: Date | null }) {
  const time = at?.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  return (
    <span className={`save-badge ${state === "error" ? "error" : ""}`} role="status" aria-live="polite">
      {state === "saving" ? "Menyimpan…" : state === "error" ? "Gagal menyimpan" : time ? `Tersimpan · ${time}` : "Tersimpan"}
    </span>
  );
}

export default function App() {
  const [data, setData] = useState<AppData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [patientId, setPatientId] = useState<string | null>(null);
  const [visitId, setVisitId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("records");
  /** where a clicked data gap wants the user; a new object each click so the same gap can be followed twice */
  const [focus, setFocus] = useState<Focus | null>(null);
  const goTo = (g: DataGap) => {
    setTab(g.tab);
    setFocus({ ...(g.focus ?? {}) });
    const field = g.focus?.field;
    if (field) {
      setTimeout(() => {
        const el = document.getElementById(`f-${field}`);
        el?.scrollIntoView({ block: "center" });
        el?.focus();
      }, 60);
    }
  };
  const [view, setView] = useState<"patient" | "new" | "settings" | "edit">("patient");
  const [apiKey, setApiKeyState] = useState(getApiKey());
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [lastBackup, setLastBackup] = useState<string | null>(() => localStorage.getItem("ortho-last-backup"));
  useEffect(() => {
    const on = () => setLastBackup(localStorage.getItem("ortho-last-backup"));
    window.addEventListener("ortho-backup", on);
    return () => window.removeEventListener("ortho-backup", on);
  }, []);
  // closing the tab during the short save delay would lose the last change
  useEffect(() => {
    if (saveState !== "saving") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saveState]);
  const [query, setQuery] = useState("");
  const timer = useRef<number | undefined>(undefined);
  const [theme, setTheme] = useTheme();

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
        .then(() => {
          setSaveState("saved");
          setSavedAt(new Date());
        })
        .catch(() => setSaveState("error"));
    }, 400);
  };

  const patient = data?.patients.find((p) => p.id === patientId) ?? null;
  const visits = useMemo(
    () => (data && patient ? data.visits.filter((v) => v.patientId === patient.id).sort((a, b) => a.date.localeCompare(b.date)) : []),
    [data, patient],
  );
  const visit = visits.find((v) => v.id === visitId) ?? visits[visits.length - 1] ?? null;

  if (!data) return <div className="empty-state">Memuat data…</div>;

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
        <div className="brand">Analisis Ortodonti</div>
        <button type="button" className="primary" onClick={() => setView("new")}>Pasien baru</button>
        <input type="search" placeholder="Cari pasien" aria-label="Cari pasien" value={query} onChange={(e) => setQuery(e.target.value)} />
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
                <div className="small muted">{p.recordNo || "Tanpa nomor rekam medis"}</div>
              </button>
            </li>
          ))}
          {data.patients.length === 0 && <li className="small muted">Belum ada pasien. Buat pasien baru untuk mulai.</li>}
        </ul>
        <div style={{ marginTop: "auto" }} className="stack">
          <button type="button" onClick={() => setView("settings")}>Pengaturan & cadangan</button>
          <label className="field">
            <span>Tema</span>
            <select value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
              <option value="light">Terang</option>
              <option value="dark">Gelap (ruang redup)</option>
              <option value="system">Ikuti sistem</option>
            </select>
          </label>
          <div className="small muted" role="status">
            {saveState === "saving" ? "Menyimpan…" : saveState === "error" ? <span className="error">Gagal menyimpan: ekspor cadangan.</span> : "Semua perubahan tersimpan di browser ini."}
          </div>
          <BackupStatus lastBackup={lastBackup} hasData={data.patients.length > 0} onOpen={() => setView("settings")} />
          {loadError && <div className="small error">Penyimpanan lokal tidak bisa dibuka: {loadError}</div>}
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
            <h1>Pilih atau buat pasien</h1>
            <p>Data tetap di browser ini. Tidak ada yang diunggah kecuali Anda memakai fitur AI dengan API key Anda sendiri.</p>
          </div>
        )}
        {view === "patient" && patient && store && visit && (
          <StoreContext.Provider value={store}>
            <div className="header">
              <div>
                <h1>{patient.name} <SaveBadge state={saveState} at={savedAt} /></h1>
                <div className="muted small">
                  {patient.sex === "female" ? "Perempuan" : "Laki-laki"}
                  {age != null ? `, ${age.toFixed(1)} tahun pada kunjungan ini` : ""}
                  {patient.recordNo ? ` · ${patient.recordNo}` : ""}
                  {patient.chiefComplaint ? ` · Keluhan: ${patient.chiefComplaint}` : ""}
                </div>
              </div>
              <div className="row">
                <label className="field">
                  <span>Kunjungan</span>
                  <select value={visit.id} onChange={(e) => setVisitId(e.target.value)}>
                    {visits.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label} · {v.date} · {STAGE_LABEL[v.stage]}
                      </option>
                    ))}
                  </select>
                </label>
                <VisitEditor visit={visit} onChange={(fn) => store.updateVisit(fn)} />
                <button type="button" onClick={() => addVisit("Progress")}>Kunjungan baru</button>
                <button type="button" onClick={() => setView("edit")}>Ubah data pasien</button>
              </div>
            </div>
            <nav className="steps" aria-label="Langkah kerja">
              {STEPS.map(([step, tabs]) => (
                <div key={step} className="step" role="group" aria-label={step}>
                  <span className="step-label" aria-hidden="true">{step}</span>
                  <div className="step-tabs">
                    {tabs.map(([id, label]) => {
                      const prog = tabProgress(id, visit);
                      return (
                        <button key={id} type="button" aria-current={tab === id ? "page" : undefined} onClick={() => { setTab(id); setFocus(null); }}>
                          {label}
                          {prog && <span className="tab-count">{prog}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
            <div>
              {tab === "records" && <RecordsTab />}
              {tab === "sim" && <SimulationTab />}
              {tab === "ceph" && <CephTab focus={focus} />}
              {tab === "face" && <FaceTab />}
              {tab === "models" && <ModelsTab focus={focus} />}
              {tab === "clinical" && <ClinicalTab />}
              {tab === "pano" && <PanoTab />}
              {tab === "analysis" && <AnalysisTab onGo={goTo} />}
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
        <span>Tanggal</span>
        <input type="date" value={visit.date} onChange={(e) => onChange((v) => void (v.date = e.target.value))} />
      </label>
      <label className="field">
        <span>Tahap</span>
        <select value={visit.stage} onChange={(e) => onChange((v) => void (v.stage = e.target.value as VisitStage))}>
          {(["Initial records", "Progress", "Debond", "Retention"] as VisitStage[]).map((s) => (
            <option key={s} value={s}>{STAGE_LABEL[s]}</option>
          ))}
        </select>
      </label>
    </>
  );
}
