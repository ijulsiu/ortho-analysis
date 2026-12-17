import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LANDMARK_BY_ID, TRACING_LINES } from "../lib/ceph/landmarks";
import { CEPH_SCHEMA_POINT, LANDMARK_TIP } from "../lib/guides";
import type { Pt } from "../lib/geometry";
import { type Arch, MEAN_WIDTH } from "../lib/teeth";
import { FACE_LANDMARKS, FACE_LINES, type FaceView } from "../lib/face";

/*
  Point guides: a schematic of where each tracing point goes. The diagrams are drawn in code
  (no radiograph or patient photo is bundled) and use the same colours as the tracing canvas,
  so the dot in the guide looks like the dot the user is about to place.
*/

const C = {
  bg: "#121417",
  bone: "#8d969f",
  soft: "#6c757e",
  tooth: "#262b31",
  target: "#ff6b5e",
  line: "#5ec8d1",
  yellow: "#f2c14e",
  width: "#7fd1ff",
  text: "#c5cbd1",
};

function Target({ p, r = 4 }: { p: Pt; r?: number }) {
  return (
    <g>
      <circle cx={p.x} cy={p.y} r={r * 2.2} fill="none" stroke={C.target} strokeWidth={r * 0.35} />
      <circle cx={p.x} cy={p.y} r={r * 0.75} fill={C.target} />
    </g>
  );
}

/* ---------- lateral cephalogram ---------- */

export function CephDiagram({ id, className }: { id: string; className?: string }) {
  const P = CEPH_SCHEMA_POINT;
  const target = P[id];
  const lines = TRACING_LINES.filter(([a, b]) => a === id || b === id);
  return (
    <svg viewBox="20 14 290 330" className={className ?? "guide-diagram"} role="img" aria-label={`Skema sefalogram lateral, titik ${id} ditandai`}>
      <rect x="20" y="14" width="290" height="330" fill={C.bg} />
      <g fill="none" stroke={C.bone} strokeWidth="1.6" strokeLinecap="round">
        <path d="M226,96 C232,62 212,30 162,24 C104,18 54,46 42,104 C36,140 46,178 88,198" />
        <path d="M106,104 C104,126 136,128 136,106 C160,104 196,102 222,98" />
        <path d="M104,110 C98,140 92,170 88,198" />
        <ellipse cx="197" cy="121" rx="16" ry="19" />
        <circle cx="60" cy="158" r="8" />
        <path d="M226,96 L250,140" />
        <path d="M142,196 C170,192 215,190 243,190 C234,196 231,203 235,207 C238,214 240,224 240,232" />
        <circle cx="95" cy="166" r="6" />
        <path d="M97,172 C92,185 98,200 101,220 C104,248 104,276 112,290 C140,305 185,320 218,325 C230,324 238,316 236,304 C234,294 225,288 227,281 C229,270 233,258 237,252" />
        <path d="M128,182 C132,210 145,238 172,256" />
      </g>
      <g fill={C.tooth} stroke={C.bone} strokeWidth="1.2" strokeLinejoin="round">
        <path d="M226,207 C224,222 230,236 236,244 L243,249 C244,240 242,232 239,224 C236,216 230,209 226,207 Z" />
        <path d="M219,292 C224,276 230,258 236,246 L238,244 C240,254 236,266 232,276 C228,286 222,292 219,292 Z" />
        <path d="M172,222 L202,222 L202,238 L195,243 L188,239 L181,243 L172,238 Z" />
        <path d="M174,266 L204,266 L204,251 L197,247 L190,251 L183,247 L174,251 Z" />
        <path d="M207,224 L218,224 L218,239 L213,244 L207,239 Z" />
        <path d="M208,264 L219,264 L219,251 L214,246 L208,251 Z" />
      </g>
      <path
        d="M240,36 C246,52 247,64 246,74 C245,88 240,98 242,108 C258,128 282,148 293,165 C292,174 288,179 284,181 C279,185 274,189 269,192 C273,203 276,214 274,224 C270,234 265,240 263,245 C267,250 271,256 270,262 C266,274 256,281 256,288 C260,296 265,303 264,310 C262,322 254,332 244,336 C236,338 226,336 220,334"
        fill="none"
        stroke={C.soft}
        strokeWidth="1.6"
        strokeDasharray="5 3"
      />
      {lines.map(([a, b]) => (
        <line key={a + b} x1={P[a].x} y1={P[a].y} x2={P[b].x} y2={P[b].y} stroke={C.line} strokeWidth="1.4" strokeDasharray="5 3" />
      ))}
      {Object.entries(P).map(([k, p]) => (k === id ? null : <circle key={k} cx={p.x} cy={p.y} r="2" fill={C.text} opacity=".55" />))}
      {target && <Target p={target} r={4} />}
    </svg>
  );
}

export function cephGuideText(id: string) {
  const def = LANDMARK_BY_ID[id];
  const lines = TRACING_LINES.filter(([a, b, l]) => l && (a === id || b === id)).map(([, , l]) => l);
  return { title: def ? `${id} · ${def.name}` : id, what: def?.hint ?? "", how: LANDMARK_TIP[id] ?? "", lines };
}

export function CephGuideCard({ id }: { id: string }) {
  const g = cephGuideText(id);
  return (
    <div className="guide-card">
      <div className="guide-title">{g.title}</div>
      <CephDiagram id={id} />
      <p>{g.what}</p>
      {g.how && <p><b>Cara:</b> {g.how}</p>}
      {g.lines.length > 0 && <p className="small muted">Dipakai untuk: {g.lines.join(", ")}.</p>}
      <p className="small muted">Skema, tidak berskala. Wajah menghadap ke kanan.</p>
    </div>
  );
}

/* ---------- occlusal arch ---------- */

export type ArchTarget =
  | { kind: "calibrate" }
  | { kind: "tooth"; tooth: number; side: "m" | "d" }
  | { kind: "perimeter" }
  | { kind: "canine" | "premolar" | "molar" };

const BL: Record<Arch, number[]> = {
  upper: [7, 6.5, 8, 9, 9, 11],
  lower: [6, 6, 7, 7.5, 8, 10.5],
};

interface Slot {
  fdi: number;
  m: Pt;
  d: Pt;
  c: Pt;
  /** unit vector pointing distally along the arch */
  t: Pt;
  /** unit vector pointing buccally */
  o: Pt;
  w: number;
  bl: number;
}

function layout(arch: Arch): Slot[] {
  const c = arch === "upper" ? 0.055 : 0.062;
  // upper occlusal photos show the incisors at the top, lower occlusal photos at the bottom
  const [ys, y0] = arch === "upper" ? [1, 0] : [-1, 42];
  const at = (s: number, side: 1 | -1) => {
    // walk the parabola y = c x² until arc length s
    let x = 0;
    let len = 0;
    const dx = 0.05;
    while (len < s) {
      const dy = c * ((x + dx) ** 2 - x ** 2);
      len += Math.hypot(dx, dy);
      x += dx;
    }
    const n = Math.hypot(1, 2 * c * x);
    return {
      p: { x: side * x, y: y0 + ys * c * x * x },
      t: { x: side / n, y: (ys * 2 * c * x) / n },
      o: { x: (side * 2 * c * x) / n, y: -ys / n },
    };
  };
  const out: Slot[] = [];
  for (const side of [-1, 1] as const) {
    const q = arch === "upper" ? (side < 0 ? 1 : 2) : side < 0 ? 4 : 3;
    let s = 0;
    for (let i = 1; i <= 6; i++) {
      const fdi = q * 10 + i;
      const w = MEAN_WIDTH[fdi];
      const mid = at(s + w / 2, side);
      out.push({ fdi, m: at(s, side).p, d: at(s + w, side).p, c: mid.p, t: mid.t, o: mid.o, w, bl: BL[arch][i - 1] });
      s += w;
    }
  }
  return out;
}

const add = (a: Pt, b: Pt, k = 1): Pt => ({ x: a.x + b.x * k, y: a.y + b.y * k });

function archTargets(arch: Arch, target: ArchTarget, slots: Slot[]): { pts: Pt[]; color: string; hl: number[] } {
  const by = (n: number) => slots.filter((s) => s.fdi % 10 === n);
  if (target.kind === "tooth") {
    const s = slots.find((x) => x.fdi === target.tooth);
    if (!s) return { pts: [], color: C.target, hl: [] };
    return { pts: [target.side === "m" ? s.m : s.d], color: C.target, hl: [s.fdi] };
  }
  if (target.kind === "canine") {
    const t = by(3);
    return { pts: t.map((s) => add(s.c, s.o, s.bl * 0.3)), color: C.width, hl: t.map((s) => s.fdi) };
  }
  if (target.kind === "premolar") {
    const t = by(4);
    return {
      pts: t.map((s) => (arch === "upper" ? add(s.c, s.t, s.w * 0.22) : s.d)),
      color: C.width,
      hl: arch === "upper" ? t.map((s) => s.fdi) : [...t, ...by(5)].map((s) => s.fdi),
    };
  }
  if (target.kind === "molar") {
    const t = by(6);
    return {
      pts: t.map((s) => (arch === "upper" ? add(s.c, s.t, -s.w * 0.22) : add(add(s.c, s.t, s.w * 0.22), s.o, s.bl * 0.3))),
      color: C.width,
      hl: t.map((s) => s.fdi),
    };
  }
  return { pts: [], color: C.yellow, hl: [] };
}

export function ArchDiagram({ arch, target, className }: { arch: Arch; target: ArchTarget; className?: string }) {
  const slots = layout(arch);
  const { pts, color, hl } = archTargets(arch, target, slots);
  const quad = (n: number) => slots.filter((s) => Math.floor(s.fdi / 10) === n);
  const [qr, ql] = arch === "upper" ? [1, 2] : [4, 3];
  // ideal arch line: mesial of the right first molar, through the contacts, to mesial of the left first molar
  const curve = [...quad(qr).map((s) => s.m).reverse(), ...quad(ql).slice(0, 5).map((s) => s.d)];
  const sel = target.kind === "tooth" ? slots.find((s) => s.fdi === target.tooth) : undefined;
  return (
    <svg viewBox="-36 -9 72 60" className={className ?? "guide-diagram"} role="img" aria-label="Skema lengkung gigi dari oklusal">
      <rect x="-36" y="-9" width="72" height="60" fill={C.bg} />
      {slots.map((s) => {
        const ang = (Math.atan2(s.t.y, s.t.x) * 180) / Math.PI;
        const on = hl.includes(s.fdi);
        // incisor labels collide on the narrow lower incisors; the canine and posterior labels orient the user
        const label = on || s.fdi % 10 >= 3 || (s.fdi % 10 === 1 && arch === "upper");
        return (
          <g key={s.fdi}>
            <ellipse
              cx={s.c.x}
              cy={s.c.y}
              rx={s.w / 2 - 0.15}
              ry={s.bl / 2}
              transform={`rotate(${ang} ${s.c.x} ${s.c.y})`}
              fill={on ? "#3a3f46" : C.tooth}
              stroke={on ? C.text : C.bone}
              strokeWidth={on ? 0.45 : 0.3}
            />
            {label && <text x={add(s.c, s.o, -s.bl / 2 - 2.2).x} y={add(s.c, s.o, -s.bl / 2 - 2.2).y + 1} fontSize="2.9" fill={C.text} textAnchor="middle" opacity={on ? 1 : 0.6}>
              {s.fdi}
            </text>}
          </g>
        );
      })}
      {target.kind === "perimeter" && (
        <>
          <polyline points={curve.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke={C.yellow} strokeWidth="0.6" />
          {[curve[0], curve[curve.length - 1]].map((p, i) => <Target key={i} p={p} r={0.9} />)}
        </>
      )}
      {sel && (
        <line x1={sel.m.x} y1={sel.m.y} x2={sel.d.x} y2={sel.d.y} stroke={C.target} strokeWidth="0.45" strokeDasharray="1 0.6" />
      )}
      {pts.length === 2 && <line x1={pts[0].x} y1={pts[0].y} x2={pts[1].x} y2={pts[1].y} stroke={color} strokeWidth="0.45" strokeDasharray="1.2 0.8" />}
      {pts.map((p, i) => <Target key={i} p={p} r={0.9} />)}
      {target.kind === "calibrate" && (
        <g transform={arch === "upper" ? undefined : "translate(0 -33)"}>
          <rect x="-14" y="38" width="28" height="5" fill="#d9c58f" opacity=".85" />
          {Array.from({ length: 29 }, (_, i) => (
            <line key={i} x1={-14 + i} y1="38" x2={-14 + i} y2={38 + (i % 5 === 0 ? 2.4 : 1.2)} stroke="#2b2b2b" strokeWidth="0.15" />
          ))}
          <Target p={{ x: -10, y: 38.4 }} r={0.8} />
          <Target p={{ x: 0, y: 38.4 }} r={0.8} />
          <text x="-5" y="47.5" fontSize="2.6" fill={C.text} textAnchor="middle">contoh: 10 mm</text>
        </g>
      )}
      <text x="-34" y={arch === "upper" ? 49 : -5} fontSize="2.6" fill={C.text}>Kanan pasien</text>
      <text x="34" y={arch === "upper" ? 49 : -5} fontSize="2.6" fill={C.text} textAnchor="end">Kiri pasien</text>
      <text x="0" y={arch === "upper" ? -6 : 49.5} fontSize="2.6" fill={C.text} textAnchor="middle">depan (insisif)</text>
    </svg>
  );
}

const MESIAL_DISTAL =
  "Mesial = sisi gigi yang menghadap garis tengah (ke arah insisif sentral); distal = sisi yang menghadap ke belakang. Klik titik kontak pada diameter mesiodistal terlebar, bukan di leher gigi.";

export function archGuideText(arch: Arch, target: ArchTarget): { title: string; what: string; how: string } {
  const up = arch === "upper";
  switch (target.kind) {
    case "calibrate":
      return {
        title: "Kalibrasi penggaris",
        what: "Dua tanda pada penggaris dengan jarak yang diketahui, misalnya garis 0 dan 10 mm.",
        how: "Penggaris harus setinggi bidang oklusal dan sejajar permukaan foto. Klik tanda pertama, lalu tanda kedua, lalu isi jaraknya di panel Skala foto.",
      };
    case "tooth":
      return {
        title: `${target.tooth} · titik kontak ${target.side === "m" ? "mesial" : "distal"}`,
        what: MESIAL_DISTAL,
        how: "Urutan otomatis: mesial lalu distal, dari molar pertama kanan ke molar pertama kiri. Bila gigi berjejal, ambil titik terlebar mahkota walaupun tidak tepat di kontak.",
      };
    case "perimeter":
      return {
        title: "Perimeter lengkung",
        what: "Garis lengkung ideal dari kontak mesial molar pertama kanan ke kontak mesial molar pertama kiri.",
        how: "Klik berurutan beberapa titik (sekitar 8–12) mengikuti tempat gigi seharusnya berada: lewati titik kontak gigi posterior dan tepi insisal gigi anterior yang tersusun baik. Gigi yang keluar lengkung tidak diikuti.",
      };
    case "canine":
      return {
        title: "Lebar interkaninus 3–3",
        what: "Jarak transversal antara ujung tonjol kaninus kanan dan kiri.",
        how: "Klik ujung tonjol kaninus kanan, lalu kiri. Bila tonjol aus, pakai titik tengah permukaan aus.",
      };
    case "premolar":
      return up
        ? { title: "Lebar interpremolar 4–4 (Pont)", what: "Rahang atas: pit distal (ujung distal fisura sentral) premolar pertama kanan dan kiri.", how: "Klik pit distal premolar pertama kanan, lalu kiri." }
        : { title: "Lebar interpremolar 4–4 (Pont)", what: "Rahang bawah: titik kontak premolar pertama dan kedua, sisi bukal.", how: "Klik titik kontak 44/45 sisi bukal, lalu 34/35." };
    case "molar":
      return up
        ? { title: "Lebar intermolar 6–6 (Pont)", what: "Rahang atas: pit mesial (fosa mesial) molar pertama kanan dan kiri.", how: "Klik pit mesial molar pertama kanan, lalu kiri." }
        : { title: "Lebar intermolar 6–6 (Pont)", what: "Rahang bawah: ujung tonjol distobukal molar pertama kanan dan kiri.", how: "Klik ujung tonjol distobukal 46, lalu 36." };
  }
}

export function ArchGuideCard({ arch, target }: { arch: Arch; target: ArchTarget }) {
  const g = archGuideText(arch, target);
  return (
    <div className="guide-card">
      <div className="guide-title">{g.title}</div>
      <ArchDiagram arch={arch} target={target} />
      <p>{g.what}</p>
      <p><b>Cara:</b> {g.how}</p>
      <p className="small muted">Skema {arch === "upper" ? "rahang atas" : "rahang bawah"} dilihat dari oklusal, tidak berskala.</p>
    </div>
  );
}

/* ---------- hover popover ---------- */

/** Shows a guide card beside the hovered or focused sidebar item. */
export function useHoverGuide() {
  const [state, setState] = useState<{ content: ReactNode; rect: DOMRect } | null>(null);
  const bind = (content: () => ReactNode) => {
    const show = (e: { currentTarget: Element }) => setState({ content: content(), rect: e.currentTarget.getBoundingClientRect() });
    const hide = () => setState(null);
    return {
      onMouseEnter: show,
      onMouseLeave: hide,
      onFocus: show,
      onBlur: hide,
      onKeyDown: (e: { key: string }) => e.key === "Escape" && hide(),
    };
  };
  return { bind, popover: state ? <Popover rect={state.rect}>{state.content}</Popover> : null };
}

function Popover({ rect, children }: { rect: DOMRect; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left: number;
    let top: number;
    if (rect.left - w - 12 >= 8) {
      left = rect.left - w - 12;
      top = rect.top + rect.height / 2 - h / 2;
    } else if (rect.right + w + 12 <= vw - 8) {
      left = rect.right + 12;
      top = rect.top + rect.height / 2 - h / 2;
    } else {
      left = Math.min(Math.max(8, rect.left), vw - w - 8);
      top = rect.bottom + 8 + h > vh ? rect.top - h - 8 : rect.bottom + 8;
    }
    setPos({ left, top: Math.min(Math.max(8, top), vh - h - 8) });
  }, [rect]);
  return createPortal(
    <div ref={ref} className="guide-popover" role="tooltip" style={pos ? { left: pos.left, top: pos.top } : { left: -9999, top: 0 }}>
      {children}
    </div>,
    document.body,
  );
}

/* ---------- face photos ---------- */

const FACE_DEF = (view: FaceView, id: string) => FACE_LANDMARKS[view].find((l) => l.id === id);

export function FaceDiagram({ view, id, className }: { view: FaceView; id: string; className?: string }) {
  const defs = FACE_LANDMARKS[view];
  const P = Object.fromEntries(defs.map((d) => [d.id, d.at])) as Record<string, Pt>;
  const target = P[id];
  const lines = FACE_LINES[view].filter(([a, b]) => a === id || b === id);
  const path = (pts: Pt[]) => "M" + pts.map((p) => `${p.x},${p.y}`).join(" L");
  return (
    <svg viewBox={view === "profile" ? "20 10 200 290" : "10 10 220 290"} className={className ?? "guide-diagram"} role="img" aria-label={`Skema foto ${view === "profile" ? "profil" : "frontal"}, titik ${id} ditandai`}>
      <rect x="0" y="0" width="240" height="300" fill={C.bg} />
      {view === "profile" ? (
        <g fill="none" stroke={C.bone} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          {/* back of the head, crown, then the profile line from trichion to the neck */}
          <path d={`M60,${300} C52,250 40,200 42,150 C44,80 70,30 118,32`} />
          <path d={path([P.Tr, { x: 140, y: 50 }, P.Gs, P.Ns, { x: 170, y: 125 }, P.Prn, P.Cm, P.Sn, { x: 163, y: 178 }, P.Ls, P.Stm, P.Li, { x: 160, y: 216 }, P.Sm, { x: 158, y: 236 }, P.Pgs, { x: 156, y: 260 }, P.Mes, { x: 118, y: 274 }, { x: 102, y: 300 }])} />
          <path d="M120,112 C126,108 134,108 138,112" />
          <path d="M84,140 C72,138 68,160 76,174 C80,180 88,178 90,170" />
        </g>
      ) : (
        <g fill="none" stroke={C.bone} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M120,24 C70,24 46,70 48,130 C50,190 74,262 120,276 C166,262 190,190 192,130 C194,70 170,24 120,24 Z" />
          <path d="M66,30 C80,18 160,18 174,30" />
          <path d="M66,104 C78,96 98,96 108,102" />
          <path d="M132,102 C142,96 162,96 174,104" />
          <ellipse cx="88" cy="114" rx="16" ry="6" />
          <ellipse cx="152" cy="114" rx="16" ry="6" />
          <path d="M112,120 L110,156 M128,120 L130,156" />
          <path d="M103,164 C108,172 132,172 137,164" />
          <path d="M97,206 C108,200 132,200 143,206 C132,214 108,214 97,206 Z" />
        </g>
      )}
      {lines.map(([a, b]) => (
        <line key={a + b} x1={P[a].x} y1={P[a].y} x2={P[b].x} y2={P[b].y} stroke={a === "Prn" ? C.yellow : C.line} strokeWidth="1.4" strokeDasharray="5 3" />
      ))}
      {defs.map((d) => (d.id === id ? null : <circle key={d.id} cx={d.at.x} cy={d.at.y} r="2" fill={C.text} opacity=".55" />))}
      {target && <Target p={target} r={4} />}
    </svg>
  );
}

export function faceGuideText(view: FaceView, id: string): { title: string; what: string; how: string } {
  const d = FACE_DEF(view, id);
  return { title: d ? `${d.id} · ${d.name}` : id, what: d?.hint ?? "", how: d?.tip ?? "" };
}

export function FaceGuideCard({ view, id }: { view: FaceView; id: string }) {
  const g = faceGuideText(view, id);
  return (
    <div className="guide-card">
      <div className="guide-title">{g.title}</div>
      <FaceDiagram view={view} id={id} />
      <p>{g.what}</p>
      {g.how && <p><b>Cara:</b> {g.how}</p>}
      <p className="small muted">{view === "profile" ? "Skema, tidak berskala. Wajah menghadap ke kanan." : "Skema, tidak berskala. Kanan pasien ada di kiri gambar."}</p>
    </div>
  );
}
