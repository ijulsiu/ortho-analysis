import { useStore } from "../hooks";
import { MOLAR_CLASS_LABEL, type Clinical, type MolarClass } from "../lib/types";

const CLASSES = Object.keys(MOLAR_CLASS_LABEL) as MolarClass[];

function Select<K extends keyof Clinical>({ k, label, options, labels }: { k: K; label: string; options: string[]; labels?: Record<string, string> }) {
  const { visit, updateVisit } = useStore();
  return (
    <label className="field">
      <span>{label}</span>
      <select
        value={(visit.clinical[k] as string | undefined) ?? ""}
        onChange={(e) => updateVisit((v) => void ((v.clinical as Record<string, unknown>)[k] = e.target.value || undefined))}
      >
        <option value="">Not recorded</option>
        {options.map((o) => (
          <option key={o} value={o}>{labels?.[o] ?? o}</option>
        ))}
      </select>
    </label>
  );
}

function Num<K extends keyof Clinical>({ k, label, step = 0.5 }: { k: K; label: string; step?: number }) {
  const { visit, updateVisit } = useStore();
  const val = visit.clinical[k] as number | undefined;
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        step={step}
        value={val ?? ""}
        onChange={(e) => updateVisit((v) => void ((v.clinical as Record<string, unknown>)[k] = e.target.value === "" ? undefined : +e.target.value))}
      />
    </label>
  );
}

function Check<K extends keyof Clinical>({ k, label }: { k: K; label: string }) {
  const { visit, updateVisit } = useStore();
  return (
    <label className="check">
      <input type="checkbox" checked={!!visit.clinical[k]} onChange={(e) => updateVisit((v) => void ((v.clinical as Record<string, unknown>)[k] = e.target.checked))} />
      {label}
    </label>
  );
}

function Text<K extends keyof Clinical>({ k, label, area }: { k: K; label: string; area?: boolean }) {
  const { visit, updateVisit } = useStore();
  const val = (visit.clinical[k] as string | undefined) ?? "";
  const set = (s: string) => updateVisit((v) => void ((v.clinical as Record<string, unknown>)[k] = s || undefined));
  return (
    <label className="field">
      <span>{label}</span>
      {area ? <textarea value={val} onChange={(e) => set(e.target.value)} /> : <input value={val} onChange={(e) => set(e.target.value)} />}
    </label>
  );
}

export function ClinicalTab() {
  return (
    <div className="grid2">
      <section className="panel stack">
        <h2>Sagittal</h2>
        <div className="formgrid">
          <Select k="molarRight" label="Molar relation, right" options={CLASSES} labels={MOLAR_CLASS_LABEL} />
          <Select k="molarLeft" label="Molar relation, left" options={CLASSES} labels={MOLAR_CLASS_LABEL} />
          <Select k="canineRight" label="Canine relation, right" options={CLASSES} labels={MOLAR_CLASS_LABEL} />
          <Select k="canineLeft" label="Canine relation, left" options={CLASSES} labels={MOLAR_CLASS_LABEL} />
          <Num k="overjet" label="Overjet (mm)" />
          <Check k="anteriorCrossbite" label="Anterior crossbite" />
        </div>
      </section>
      <section className="panel stack">
        <h2>Vertical and transverse</h2>
        <div className="formgrid">
          <Num k="overbite" label="Overbite (mm, negative = open bite)" />
          <Num k="upperMidline" label="Upper midline to face (mm, + = right)" />
          <Num k="lowerMidline" label="Lower midline to upper (mm, + = right)" />
        </div>
        <div className="row">
          <Check k="posteriorCrossbiteRight" label="Posterior crossbite right" />
          <Check k="posteriorCrossbiteLeft" label="Posterior crossbite left" />
          <Check k="scissorBite" label="Scissor bite" />
        </div>
        <Text k="crossbiteTeeth" label="Teeth in crossbite" />
      </section>
      <section className="panel stack">
        <h2>Face and soft tissue</h2>
        <div className="formgrid">
          <Select k="profile" label="Profile" options={["convex", "straight", "concave"]} />
          <Select k="facialSymmetry" label="Facial symmetry" options={["symmetric", "mild asymmetry", "marked asymmetry"]} />
          <Select k="lipCompetence" label="Lips at rest" options={["competent", "potentially competent", "incompetent"]} />
          <Select k="smileLine" label="Smile line" options={["low", "average", "high"]} />
        </div>
      </section>
      <section className="panel stack">
        <h2>Function and history</h2>
        <div className="formgrid">
          <Select k="oralHygiene" label="Oral hygiene" options={["good", "fair", "poor"]} />
        </div>
        <Text k="habits" label="Habits (thumb sucking, tongue thrust, mouth breathing)" />
        <Text k="tmj" label="TMJ (clicking, pain, deviation, opening)" />
        <Text k="notes" label="Notes" area />
      </section>
    </div>
  );
}
