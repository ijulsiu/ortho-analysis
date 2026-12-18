import { type Pt, dist, dot, sub } from "./geometry";
import type { Arch } from "./teeth";
import { MOLAR_TO_MOLAR } from "./teeth";
import type { ToothPoints } from "./types";

export type ArchFormId = "bonwill" | "catenary" | "beta" | "tapered" | "ovoid" | "square";

export const ARCH_FORMS: { id: ArchFormId; label: string; note: string }[] = [
  {
    id: "bonwill",
    label: "Bonwill-Hawley",
    note: "Enam gigi anterior pada busur lingkaran berjari-jari jumlah lebar 1+2+3 satu sisi; premolar dan molar pada garis lurus dari kaninus.",
  },
  { id: "catenary", label: "Katenari", note: "Kurva rantai menggantung, dipasang pada lebar molar dan kedalaman lengkung." },
  { id: "beta", label: "Fungsi beta (Braun 1998)", note: "y = 3,0314·D·(½ + x/W)^0,8·(½ − x/W)^0,8, dipasang pada lebar molar W dan kedalaman D." },
  { id: "tapered", label: "Tapered (lancip)", note: "Bentuk umum kawat pabrikan; kaninus sempit terhadap molar." },
  { id: "ovoid", label: "Ovoid", note: "Bentuk umum kawat pabrikan; antara lancip dan persegi." },
  { id: "square", label: "Square (persegi)", note: "Bentuk umum kawat pabrikan; segmen anterior datar dan kaninus lebar." },
];

export const ARCH_FORM_LABEL: Record<ArchFormId, string> = Object.fromEntries(ARCH_FORMS.map((f) => [f.id, f.label])) as Record<ArchFormId, string>;

/** exponent of the generic power curve y = D·(1 − |x/w|^n) for the wire-catalogue shapes */
const POWER: Partial<Record<ArchFormId, number>> = { tapered: 1.5, ovoid: 2.2, square: 3.5 };

const N = 61;

/**
 * The form in its own frame: x across the arch, y toward the incisors, the two ends at y = 0 and x = ±w,
 * the midline at (0, d). `r` is the Bonwill-Hawley anterior radius in the same units.
 */
export function localCurve(id: ArchFormId, w: number, d: number, r?: number): Pt[] {
  const out: Pt[] = [];
  if (id === "bonwill") {
    if (!r || r <= 0) return out;
    // the six anterior teeth fill an arc of length 2r: 1 radian each side of the midline
    const cy = d - r;
    const canine = { x: r * Math.sin(1), y: cy + r * Math.cos(1) };
    const side = 10;
    for (let i = 0; i <= side; i++) out.push({ x: -w + (i / side) * (w - canine.x), y: (i / side) * canine.y });
    for (let i = 1; i < N - 1; i++) {
      const t = -1 + (2 * i) / (N - 1);
      out.push({ x: r * Math.sin(t), y: cy + r * Math.cos(t) });
    }
    for (let i = 0; i <= side; i++) out.push({ x: canine.x + (i / side) * (w - canine.x), y: canine.y * (1 - i / side) });
    return out;
  }
  if (id === "catenary") {
    // y = d − a·(cosh(x/a) − 1) with y(±w) = 0: solve a·(cosh(w/a) − 1) = d
    let lo = w / 50;
    let hi = w * 100;
    for (let k = 0; k < 40; k++) {
      const a = Math.sqrt(lo * hi);
      if (a * (Math.cosh(w / a) - 1) > d) lo = a;
      else hi = a;
    }
    const a = Math.sqrt(lo * hi);
    for (let i = 0; i < N; i++) {
      const x = -w + (2 * w * i) / (N - 1);
      out.push({ x, y: d - a * (Math.cosh(x / a) - 1) });
    }
    return out;
  }
  if (id === "beta") {
    const W = 2 * w;
    for (let i = 0; i < N; i++) {
      const x = -w + (2 * w * i) / (N - 1);
      const u = Math.max(0, 0.5 + x / W);
      const v = Math.max(0, 0.5 - x / W);
      out.push({ x, y: 3.0314 * d * u ** 0.8 * v ** 0.8 });
    }
    return out;
  }
  const n = POWER[id]!;
  for (let i = 0; i < N; i++) {
    const x = -w + (2 * w * i) / (N - 1);
    out.push({ x, y: d * (1 - Math.abs(x / w) ** n) });
  }
  return out;
}

/** Shortest distance from p to a polyline. */
export function distToPolyline(p: Pt, poly: Pt[]): number {
  return Math.sqrt(dist2ToPolyline(p, poly));
}

function dist2ToPolyline(p: Pt, poly: Pt[]): number {
  let best = Infinity;
  for (let i = 1; i < poly.length; i++) {
    const a = poly[i - 1];
    const ab = sub(poly[i], a);
    const l2 = dot(ab, ab);
    const t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0;
    const dx = p.x - (a.x + ab.x * t);
    const dy = p.y - (a.y + ab.y * t);
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  return best;
}

/** Minimise f by the Nelder-Mead simplex method. */
export function nelderMead(f: (x: number[]) => number, x0: number[], steps: number[], iters = 800): number[] {
  const n = x0.length;
  let simplex = [x0, ...steps.map((s, i) => x0.map((v, j) => (j === i ? v + s : v)))].map((x) => ({ x, f: f(x) }));
  for (let it = 0; it < iters; it++) {
    simplex.sort((a, b) => a.f - b.f);
    const best = simplex[0];
    const worst = simplex[n];
    const c = Array.from({ length: n }, (_, j) => simplex.slice(0, n).reduce((s, p) => s + p.x[j], 0) / n);
    const at = (k: number) => c.map((v, j) => v + k * (worst.x[j] - v));
    const r = at(-1);
    const fr = f(r);
    if (fr < best.f) {
      const e = at(-2);
      const fe = f(e);
      simplex[n] = fe < fr ? { x: e, f: fe } : { x: r, f: fr };
    } else if (fr < simplex[n - 1].f) {
      simplex[n] = { x: r, f: fr };
    } else {
      const k = at(fr < worst.f ? -0.5 : 0.5);
      const fk = f(k);
      if (fk < Math.min(fr, worst.f)) simplex[n] = { x: k, f: fk };
      else simplex = simplex.map((p, i) => (i === 0 ? p : { x: p.x.map((v, j) => best.x[j] + 0.5 * (v - best.x[j])), f: 0 })).map((p, i) => (i === 0 ? p : { x: p.x, f: f(p.x) }));
    }
    const fs = simplex.map((p) => p.f);
    const lo = Math.min(...fs);
    if (Math.max(...fs) - lo <= 1e-4 * lo + 1e-3) break;
  }
  simplex.sort((a, b) => a.f - b.f);
  return simplex[0].x;
}

export interface ArchFormFit {
  id: ArchFormId;
  /** the fitted form in image coordinates */
  curve: Pt[];
  /** mean distance of the traced contact points from the form, image pixels */
  meanPx: number;
  maxPx: number;
  /** the same in millimetres when the photo is scaled */
  meanMm: number | null;
  maxMm: number | null;
}

export interface ArchFormResult {
  fits: ArchFormFit[];
  best: ArchFormId;
  points: number;
  /** forms that could not be fitted, with the reason */
  skipped: { id: ArchFormId; why: string }[];
}

const centre = (t: ToothPoints | undefined): Pt | null => (t?.m && t?.d ? { x: (t.m.x + t.d.x) / 2, y: (t.m.y + t.d.y) / 2 } : (t?.m ?? t?.d ?? null));
const outer = (t: ToothPoints | undefined): Pt | null => t?.d ?? t?.m ?? null;

/**
 * Fits each arch form to the traced contact points of one arch (first molar to first molar).
 * Position, rotation, arch width and depth are fitted freely, so the comparison is of shape; the
 * Bonwill-Hawley anterior radius comes from the patient's own 1+2+3 widths.
 */
export function fitArchForms(arch: Arch, points: Record<number, ToothPoints>, mmPerPx: number | null): ArchFormResult | null {
  const teeth = MOLAR_TO_MOLAR[arch];
  const data = teeth.flatMap((t) => [points[t]?.m, points[t]?.d]).filter((p): p is Pt => !!p);
  const [rMolar, lMolar] = [teeth[0], teeth[teeth.length - 1]];
  const centrals = arch === "upper" ? [11, 21] : [41, 31];
  const e1 = outer(points[rMolar]);
  const e2 = outer(points[lMolar]);
  const inc = centrals.map((t) => points[t]?.m ?? centre(points[t])).filter((p): p is Pt => !!p);
  if (!e1 || !e2 || !inc.length || data.length < 8) return null;
  const apex = { x: inc.reduce((s, p) => s + p.x, 0) / inc.length, y: inc.reduce((s, p) => s + p.y, 0) / inc.length };
  const o = { x: (e1.x + e2.x) / 2, y: (e1.y + e2.y) / 2 };
  const w0 = dist(e1, e2) / 2;
  const phi0 = Math.atan2(e2.y - e1.y, e2.x - e1.x);
  // y points toward the incisors: pick the normal on the incisor side
  const nx = -Math.sin(phi0);
  const ny = Math.cos(phi0);
  const sgn = (apex.x - o.x) * nx + (apex.y - o.y) * ny >= 0 ? 1 : -1;
  const d0 = Math.abs((apex.x - o.x) * nx + (apex.y - o.y) * ny);
  if (w0 < 1 || d0 < 1) return null;

  // Bonwill-Hawley radius: mean of the right and left 1+2+3 widths, in pixels
  const anterior = (arch === "upper" ? [[11, 12, 13], [21, 22, 23]] : [[41, 42, 43], [31, 32, 33]]).map((side) => {
    let s = 0;
    for (const t of side) {
      const p = points[t];
      if (!p?.m || !p?.d) return null;
      s += dist(p.m, p.d);
    }
    return s;
  });
  const sides = anterior.filter((x): x is number => x != null);
  const radius = sides.length ? sides.reduce((a, b) => a + b, 0) / sides.length : null;

  const toImage = (local: Pt[], p: number[]): Pt[] => {
    const [ox, oy, phi] = p;
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    return local.map((q) => ({ x: ox + q.x * c - sgn * q.y * s, y: oy + q.x * s + sgn * q.y * c }));
  };

  const fits: ArchFormFit[] = [];
  const skipped: { id: ArchFormId; why: string }[] = [];
  for (const f of ARCH_FORMS) {
    if (f.id === "bonwill" && radius == null) {
      skipped.push({ id: f.id, why: `perlu lebar ${arch === "upper" ? "11–13 atau 21–23" : "41–43 atau 31–33"}` });
      continue;
    }
    const cost = (p: number[]) => {
      const [, , , w, d] = p;
      if (w <= 0 || d <= 0) return 1e12;
      const poly = toImage(localCurve(f.id, w, d, radius ?? undefined), p);
      if (poly.length < 2) return 1e12;
      let s = 0;
      for (const q of data) s += dist2ToPolyline(q, poly);
      return s / data.length;
    };
    const x0 = [o.x, o.y, phi0, w0, d0];
    const best = nelderMead(cost, x0, [w0 * 0.05, w0 * 0.05, 0.05, w0 * 0.05, d0 * 0.05]);
    const curve = toImage(localCurve(f.id, best[3], best[4], radius ?? undefined), best);
    const ds = data.map((q) => distToPolyline(q, curve));
    const meanPx = ds.reduce((a, b) => a + b, 0) / ds.length;
    const maxPx = Math.max(...ds);
    fits.push({ id: f.id, curve, meanPx, maxPx, meanMm: mmPerPx ? meanPx * mmPerPx : null, maxMm: mmPerPx ? maxPx * mmPerPx : null });
  }
  if (!fits.length) return null;
  const best = [...fits].sort((a, b) => a.meanPx - b.meanPx)[0].id;
  return { fits, best, points: data.length, skipped };
}

const cache = new Map<string, ArchFormResult | null>();

/** fitArchForms with a small cache: the report and the tab ask for the same arch many times */
export function archFormsCached(arch: Arch, points: Record<number, ToothPoints>, mmPerPx: number | null): ArchFormResult | null {
  const key = `${arch}|${mmPerPx}|${JSON.stringify(points)}`;
  if (cache.has(key)) return cache.get(key)!;
  const r = fitArchForms(arch, points, mmPerPx);
  if (cache.size > 16) cache.delete(cache.keys().next().value!);
  cache.set(key, r);
  return r;
}
