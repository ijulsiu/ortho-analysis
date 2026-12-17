import { useMemo } from "react";
import { type CanvasLine, type CanvasPoint, ImageCanvas } from "../components/ImageCanvas";
import { useStore } from "../hooks";
import { type MeasureResult, evaluate } from "../lib/ceph/analyses";
import { effectiveNorms } from "../lib/ceph/norms";
import { analyse, mmPerPx } from "../lib/derive";
import { diagnose } from "../lib/diagnosis";
import type { Pt } from "../lib/geometry";
import { DEFAULT_SIM, type MoveMode, type SimInput, archLengthFromIncisor, simulate } from "../lib/simulate";
import type { ArchSpace } from "../lib/space";
import type { Arch } from "../lib/teeth";

const SHOWN = ["U1-NA-deg", "U1-NA-mm", "U1-SN", "U1-APog", "L1-NB-deg", "L1-NB-mm", "IMPA", "FMIA", "L1-APog", "Interincisal", "UL-E", "LL-E", "Nasolabial"];
const SOFT = ["Gs", "Prn", "Cm", "Sn", "Ls", "Stm", "Li", "Sm", "Pgs", "Mes"];
const ASSUMED_PREMOLAR = 7;

const sign = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)}`;

/** Space from the arch measurements, without the ceph-based incisor correction the simulation replaces. */
function baseSpace(s: ArchSpace): number | null {
  const items = s.items.filter((i) => !/incisor position/i.test(i.label));
  return items.length ? items.reduce((t, i) => t + i.mm, 0) : null;
}

function Slider({ label, value, onChange, min, max }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number }) {
  return (
    <label className="field">
      <span>{label}</span>
      <div className="row" style={{ flexWrap: "nowrap" }}>
        <input type="range" min={min} max={max} step={0.5} value={value} onChange={(e) => onChange(+e.target.value)} style={{ flex: 1 }} aria-label={`${label} slider`} />
        <input type="number" min={min} max={max} step={0.5} value={value} onChange={(e) => onChange(+e.target.value)} style={{ width: 70 }} aria-label={label} />
      </div>
    </label>
  );
}

function ModeSelect({ value, onChange, label }: { value: MoveMode; onChange: (m: MoveMode) => void; label: string }) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as MoveMode)}>
      <option value="tip">Controlled tipping (apex stays)</option>
      <option value="bodily">Bodily (root moves too)</option>
    </select>
  );
}

function statusTag(r: MeasureResult | undefined) {
  if (!r?.severity) return null;
  return r.severity === "normal" ? <span className="tag ok">normal</span> : <span className={`tag ${r.severity}`}>{r.direction} {r.severity === "mild" ? "1–2 SD" : "> 2 SD"}</span>;
}

export function SimulationTab() {
  const { patient, visit, settings, updateVisit } = useStore();
  const ceph = visit.ceph;
  const img = visit.images.find((i) => i.id === ceph.imageId) ?? visit.images.find((i) => i.kind === "ceph");
  const scale = mmPerPx(ceph.calibration);
  const sim: SimInput & { option?: string } = { ...DEFAULT_SIM, ...visit.sim };
  const set = (patch: Partial<SimInput & { option?: string }>) => updateVisit((v) => void (v.sim = { ...DEFAULT_SIM, ...v.sim, ...patch }));

  const analysis = useMemo(() => analyse(patient, visit, settings), [patient, visit, settings]);
  const dx = useMemo(() => diagnose(patient, visit, analysis), [patient, visit, analysis]);
  const lm = ceph.landmarks;
  const ready = img && scale && lm.UIT && lm.UIA && lm.LIT && lm.LIA && ((lm.Po && lm.Or) || (lm.S && lm.N));

  const predicted = useMemo(() => (ready && scale ? simulate(lm, scale, sim) : lm), [ready, lm, scale, sim.u1, sim.u1Mode, sim.l1, sim.l1Mode, sim.upperLipRatio, sim.lowerLipRatio]);
  const after = useMemo(() => {
    if (!ready) return [];
    return evaluate({ lm: predicted, mmPerPx: scale, sex: patient.sex, ageYears: analysis.age }, effectiveNorms(settings));
  }, [ready, predicted, scale, patient.sex, analysis.age, settings]);

  if (!ready || !img || !scale) {
    const needs = [
      !img && "a lateral cephalogram",
      !scale && "calibration",
      !(lm.UIT && lm.UIA && lm.LIT && lm.LIA) && "both incisor tips and apices (UIT, UIA, LIT, LIA)",
      !((lm.Po && lm.Or) || (lm.S && lm.N)) && "Frankfort (Po, Or) or SN (S, N)",
    ].filter(Boolean);
    return (
      <div className="panel empty-state">
        <h2>Treatment simulation needs a traced cephalogram</h2>
        <p>Missing: {needs.join(", ")}. Complete these on the Cephalometric tab.</p>
      </div>
    );
  }

  const option = dx.options.find((o) => o.label === sim.option);
  const archRows = (["upper", "lower"] as Arch[]).map((arch) => {
    const s = arch === "upper" ? analysis.upper : analysis.lower;
    const base = baseSpace(s);
    const incisor = archLengthFromIncisor(arch === "upper" ? sim.u1 : sim.l1);
    const extTeeth = option ? option.teeth.filter((t) => (arch === "upper" ? t < 30 : t > 30)) : [];
    const known = option?.gained[arch];
    const ext = extTeeth.length ? (known ?? extTeeth.length * ASSUMED_PREMOLAR) : 0;
    const assumed = extTeeth.length > 0 && known == null;
    const net = (base ?? 0) + incisor + ext;
    return { arch, base, incisor, ext, extTeeth, assumed, net };
  });

  const before = analysis.ceph;
  const byId = (rs: MeasureResult[], id: string) => rs.find((r) => r.def.id === id);
  const oj = visit.clinical.overjet;
  const ojAfter = oj != null ? oj + sim.u1 - sim.l1 : null;

  const grey = "#9aa3ab";
  const points: CanvasPoint[] = [];
  for (const id of ["UIT", "UIA", "LIT", "LIA", "Ls", "Li", "Stm"]) {
    if (lm[id]) points.push({ key: `b:${id}`, pt: lm[id]!, color: grey });
    if (predicted[id]) points.push({ key: `a:${id}`, pt: predicted[id]!, color: "#5ec8d1", label: id });
  }
  const lines: CanvasLine[] = [
    { a: lm.UIA!, b: lm.UIT!, color: grey, dashed: true },
    { a: lm.LIA!, b: lm.LIT!, color: grey, dashed: true },
    { a: predicted.UIA!, b: predicted.UIT!, color: "#5ec8d1", label: "U1" },
    { a: predicted.LIA!, b: predicted.LIT!, color: "#5ec8d1", label: "L1" },
  ];
  if (predicted.Prn && predicted.Pgs) lines.push({ a: predicted.Prn, b: predicted.Pgs, color: "#f2c14e", label: "E-line", extend: true });
  const profile = (l: Record<string, Pt | undefined>) => SOFT.map((id) => l[id]).filter((p): p is Pt => !!p);

  return (
    <div className="workspace">
      <ImageCanvas
        imageId={img.id}
        width={img.width}
        height={img.height}
        points={points}
        lines={lines}
        polylines={[
          { pts: profile(lm), color: grey },
          { pts: profile(predicted), color: "#5ec8d1" },
        ]}
        hint="Grey: now. Teal: predicted after the planned incisor movement."
      />
      <div className="side">
        <section className="panel stack">
          <h3>Planned movement</h3>
          <p className="small muted">Incisal edge movement along Frankfort horizontal. Negative values retract.</p>
          <Slider label="Upper incisor (mm)" value={sim.u1} min={-10} max={6} onChange={(u1) => set({ u1 })} />
          <ModeSelect label="Upper incisor movement type" value={sim.u1Mode} onChange={(u1Mode) => set({ u1Mode })} />
          <Slider label="Lower incisor (mm)" value={sim.l1} min={-8} max={6} onChange={(l1) => set({ l1 })} />
          <ModeSelect label="Lower incisor movement type" value={sim.l1Mode} onChange={(l1Mode) => set({ l1Mode })} />
          <label className="field">
            <span>Extraction pattern</span>
            <select value={sim.option ?? ""} onChange={(e) => set({ option: e.target.value || undefined })}>
              <option value="">No extraction</option>
              {dx.options.map((o) => (
                <option key={o.label} value={o.label}>{o.label} ({o.teeth.join(", ")})</option>
              ))}
            </select>
          </label>
          {dx.options.length === 0 && <p className="small muted">No extraction pattern is suggested for this case, so only non-extraction can be simulated.</p>}
          <details>
            <summary className="small">Soft tissue response</summary>
            <div className="row">
              <label className="field">
                <span>Upper lip per mm U1</span>
                <input type="number" min={0} max={1.2} step={0.05} value={sim.upperLipRatio} onChange={(e) => set({ upperLipRatio: +e.target.value })} />
              </label>
              <label className="field">
                <span>Lower lip per mm L1</span>
                <input type="number" min={0} max={1.2} step={0.05} value={sim.lowerLipRatio} onChange={(e) => set({ lowerLipRatio: +e.target.value })} />
              </label>
            </div>
            <p className="small muted">Reported lip responses vary widely between patients (roughly 0.4 to 0.8 of incisor retraction) and depend on lip thickness and tone.</p>
          </details>
          <button type="button" onClick={() => updateVisit((v) => void (v.sim = undefined))}>Reset</button>
        </section>

        <section className="panel stack">
          <h3>Space check</h3>
          <table>
            <thead>
              <tr><th>mm</th><th className="r">Upper</th><th className="r">Lower</th></tr>
            </thead>
            <tbody>
              <tr>
                <td>Crowding and Spee</td>
                {archRows.map((r) => <td key={r.arch} className="r num">{r.base != null ? sign(r.base) : <span className="muted small">not measured</span>}</td>)}
              </tr>
              <tr>
                <td>Incisor movement</td>
                {archRows.map((r) => <td key={r.arch} className="r num">{sign(r.incisor)}</td>)}
              </tr>
              <tr>
                <td>Extraction space</td>
                {archRows.map((r) => <td key={r.arch} className="r num">{r.ext ? `+${r.ext.toFixed(1)}${r.assumed ? "*" : ""}` : "0.0"}</td>)}
              </tr>
              <tr>
                <td><b>Left over</b></td>
                {archRows.map((r) => (
                  <td key={r.arch} className={`r num ${r.net < -0.5 ? "error" : ""}`}><b>{sign(r.net)}{r.base == null ? "†" : ""}</b></td>
                ))}
              </tr>
            </tbody>
          </table>
          {archRows.some((r) => r.base == null) && (
            <p className="small muted">† Crowding not measured for this arch, so the result counts only incisor movement and extraction space. Trace the arch on the Tooth size tab.</p>
          )}
          {archRows.some((r) => r.assumed) && <p className="small muted">* Tooth widths not measured; assumed {ASSUMED_PREMOLAR} mm per premolar.</p>}
          {archRows.map((r) =>
            (
              <p key={r.arch} className="small">
                <b>{r.arch === "upper" ? "Upper" : "Lower"}:</b>{" "}
                {r.net < -0.5
                  ? `${(-r.net).toFixed(1)} mm short. Retract less, add IPR or expansion, or extract.`
                  : r.net > 0.5
                    ? `${r.net.toFixed(1)} mm left to close by moving the posterior teeth forward${r.ext ? `; that is ${((r.net / r.ext) * 100).toFixed(0)}% of the extraction space, so anchorage need is ${r.net / r.ext > 0.5 ? "minimal" : r.net / r.ext > 0.25 ? "moderate" : "maximum"}` : ""}.`
                    : "Balanced."}
              </p>
            ),
          )}
          <p className="small muted">Each 1 mm of incisal edge movement changes arch length by about 2 mm. Retraction uses space; proclination gains it.</p>
          {ojAfter != null && (
            <p className="small">Overjet {oj!.toFixed(1)} mm now, about <b>{ojAfter.toFixed(1)} mm</b> after this plan.</p>
          )}
        </section>

        <section className="panel">
          <h3>Predicted values</h3>
          <table>
            <thead>
              <tr><th>Measure</th><th className="r">Now</th><th className="r">After</th><th>Status after</th></tr>
            </thead>
            <tbody>
              {SHOWN.map((id) => {
                const b = byId(before, id);
                const a = byId(after, id);
                if (!b || b.value == null || !a || a.value == null) return null;
                const changed = Math.abs(a.value - b.value) >= 0.05;
                return (
                  <tr key={id}>
                    <td>{b.def.label}{b.norm && <div className="small muted">norm {b.norm.mean} ± {b.norm.sd}</div>}</td>
                    <td className="r num">{b.value.toFixed(1)}{b.def.unit}</td>
                    <td className="r num">{changed ? <b>{a.value.toFixed(1)}{a.def.unit}</b> : <span className="muted">{a.value.toFixed(1)}{a.def.unit}</span>}</td>
                    <td>{statusTag(a)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="small muted">A prediction from incisor position alone. Growth, vertical changes, mandibular rotation and individual soft tissue response are not modelled.</p>
        </section>
      </div>
    </div>
  );
}
