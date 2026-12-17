import { useStore } from "../hooks";
import { CLINICAL_VALUE_LABEL, MOLAR_CLASS_LABEL, type Clinical, type MolarClass } from "../lib/types";

const CLASSES = Object.keys(MOLAR_CLASS_LABEL) as MolarClass[];

function Select<K extends keyof Clinical>({ k, label, options, labels }: { k: K; label: string; options: string[]; labels?: Record<string, string> }) {
  const { visit, updateVisit } = useStore();
  return (
    <label className="field">
      <span>{label}</span>
      <select
        id={`f-${String(k)}`}
        value={(visit.clinical[k] as string | undefined) ?? ""}
        onChange={(e) => updateVisit((v) => void ((v.clinical as Record<string, unknown>)[k] = e.target.value || undefined))}
      >
        <option value="">Belum dicatat</option>
        {options.map((o) => (
          <option key={o} value={o}>{labels?.[o] ?? CLINICAL_VALUE_LABEL[o] ?? o}</option>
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
        id={`f-${String(k)}`}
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
        <h2>Sagital</h2>
        <div className="formgrid">
          <Select k="molarRight" label="Relasi molar, kanan" options={CLASSES} labels={MOLAR_CLASS_LABEL} />
          <Select k="molarLeft" label="Relasi molar, kiri" options={CLASSES} labels={MOLAR_CLASS_LABEL} />
          <Select k="canineRight" label="Relasi kaninus, kanan" options={CLASSES} labels={MOLAR_CLASS_LABEL} />
          <Select k="canineLeft" label="Relasi kaninus, kiri" options={CLASSES} labels={MOLAR_CLASS_LABEL} />
          <Num k="overjet" label="Overjet (mm)" />
          <Check k="anteriorCrossbite" label="Gigitan silang anterior" />
        </div>
      </section>
      <section className="panel stack">
        <h2>Vertikal dan transversal</h2>
        <div className="formgrid">
          <Num k="overbite" label="Overbite (mm, negatif = gigitan terbuka)" />
          <Num k="upperMidline" label="Garis tengah atas ke wajah (mm, + = kanan)" />
          <Num k="lowerMidline" label="Garis tengah bawah ke atas (mm, + = kanan)" />
        </div>
        <div className="row">
          <Check k="posteriorCrossbiteRight" label="Gigitan silang posterior kanan" />
          <Check k="posteriorCrossbiteLeft" label="Gigitan silang posterior kiri" />
          <Check k="scissorBite" label="Scissor bite" />
        </div>
        <Text k="crossbiteTeeth" label="Gigi dengan gigitan silang" />
      </section>
      <section className="panel stack">
        <h2>Wajah dan jaringan lunak</h2>
        <div className="formgrid">
          <Select k="profile" label="Profil" options={["convex", "straight", "concave"]} />
          <Select k="facialSymmetry" label="Simetri wajah" options={["symmetric", "mild asymmetry", "marked asymmetry"]} />
          <Select k="lipCompetence" label="Bibir saat istirahat" options={["competent", "potentially competent", "incompetent"]} />
          <Select k="smileLine" label="Garis senyum" options={["low", "average", "high"]} />
        </div>
      </section>
      <section className="panel stack">
        <h2>Fungsi dan riwayat</h2>
        <div className="formgrid">
          <Select k="oralHygiene" label="Kebersihan mulut" options={["good", "fair", "poor"]} />
        </div>
        <Text k="habits" label="Kebiasaan buruk (mengisap ibu jari, tongue thrust, bernapas lewat mulut)" />
        <Text k="tmj" label="TMJ (kliking, nyeri, deviasi, bukaan mulut)" />
        <Text k="notes" label="Catatan" area />
      </section>
    </div>
  );
}
