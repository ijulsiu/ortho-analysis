import type { CVMStage } from "../lib/types";

type Shape = "trapezoid" | "horizontal" | "square" | "vertical";

interface StageDef {
  stage: CVMStage;
  concave: [boolean, boolean, boolean];
  c3: Shape;
  c4: Shape;
  criteria: string;
  timing: string;
}

/** Baccetti, Franchi and McNamara (2005) cervical vertebral maturation method. */
const STAGES: StageDef[] = [
  { stage: "CS1", concave: [false, false, false], c3: "trapezoid", c4: "trapezoid", criteria: "Tepi bawah C2, C3 dan C4 datar. C3 dan C4 trapesium.", timing: "Puncak pertumbuhan mandibula minimal 2 tahun lagi." },
  { stage: "CS2", concave: [true, false, false], c3: "trapezoid", c4: "trapezoid", criteria: "Cekungan hanya pada tepi bawah C2. C3 dan C4 trapesium.", timing: "Puncak sekitar 1 tahun lagi." },
  { stage: "CS3", concave: [true, true, false], c3: "trapezoid", c4: "horizontal", criteria: "Cekungan pada C2 dan C3. C3 dan C4 trapesium atau persegi panjang horizontal.", timing: "Puncak dalam satu tahun ke depan." },
  { stage: "CS4", concave: [true, true, true], c3: "horizontal", c4: "horizontal", criteria: "Cekungan pada C2, C3 dan C4. C3 dan C4 persegi panjang horizontal.", timing: "Puncak sudah lewat 1 sampai 2 tahun lalu." },
  { stage: "CS5", concave: [true, true, true], c3: "square", c4: "horizontal", criteria: "Cekungan pada C2 sampai C4. Minimal satu dari C3 atau C4 bujur sangkar.", timing: "Puncak berakhir minimal 1 tahun lalu." },
  { stage: "CS6", concave: [true, true, true], c3: "vertical", c4: "square", criteria: "Cekungan pada C2 sampai C4. Minimal satu dari C3 atau C4 persegi panjang vertikal.", timing: "Puncak berakhir minimal 2 tahun lalu." },
];

const SIZE: Record<Shape, [number, number]> = {
  trapezoid: [30, 20],
  horizontal: [30, 18],
  square: [26, 26],
  vertical: [22, 31],
};

/** Vertebral body seen laterally, anterior to the right; a concave lower border dips upward. */
function body(x: number, y: number, shape: Shape, concave: boolean): string {
  const [w, h] = SIZE[shape];
  const topRight = shape === "trapezoid" ? y + h * 0.4 : y;
  const bottom = concave ? `Q ${x + w / 2} ${y + h - 7} ${x} ${y + h}` : `L ${x} ${y + h}`;
  return `M ${x} ${y} L ${x + w} ${topRight} L ${x + w} ${y + h} ${bottom} Z`;
}

function Drawing({ d }: { d: StageDef }) {
  const x = 22;
  const c3y = 46;
  const c3h = SIZE[d.c3][1];
  const c4y = c3y + c3h + 8;
  const c2Bottom = d.concave[0] ? `Q ${x + 15} 31 ${x} 38` : `L ${x} 38`;
  return (
    <svg width={80} height={c4y + SIZE[d.c4][1] + 8} viewBox={`0 0 80 ${c4y + SIZE[d.c4][1] + 8}`} aria-hidden="true">
      <g fill="var(--accent-soft)" stroke="var(--accent)" strokeWidth={1.5}>
        {/* C2 with the dens */}
        <path d={`M ${x + 6} 0 L ${x + 18} 0 L ${x + 18} 12 L ${x + 30} 16 L ${x + 30} 38 ${c2Bottom} Z`} />
        <path d={body(x, c3y, d.c3, d.concave[1])} />
        <path d={body(x, c4y, d.c4, d.concave[2])} />
      </g>
      <g fontSize={9} fill="var(--muted)">
        <text x={2} y={28}>C2</text>
        <text x={2} y={c3y + 12}>C3</text>
        <text x={2} y={c4y + 12}>C4</text>
      </g>
    </svg>
  );
}

export function CvmGuide({ value, onPick }: { value?: CVMStage; onPick: (s: CVMStage) => void }) {
  return (
    <details>
      <summary className="small">Panduan tahap (Baccetti 2005)</summary>
      <p className="small muted">Wajah menghadap ke kanan. Bandingkan tepi bawah C2 sampai C4 dan bentuk korpus C3 dan C4. Klik satu tahap untuk memilihnya.</p>
      <div className="cvm-grid">
        {STAGES.map((d) => (
          <button key={d.stage} type="button" className="cvm-card" aria-pressed={value === d.stage} onClick={() => onPick(d.stage)}>
            <b>{d.stage}</b>
            <Drawing d={d} />
            <span className="small">{d.criteria}</span>
            <span className="small muted">{d.timing}</span>
          </button>
        ))}
      </div>
    </details>
  );
}
