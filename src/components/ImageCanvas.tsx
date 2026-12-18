import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import type { Pt } from "../lib/geometry";
import { useImageUrl } from "../hooks";

export interface CanvasPoint {
  key: string;
  pt: Pt;
  label?: string;
  color?: string;
  ai?: boolean;
}

export interface CanvasLine {
  a: Pt;
  b: Pt;
  color?: string;
  dashed?: boolean;
  label?: string;
  /** extend beyond the two points */
  extend?: boolean;
}

interface Props {
  imageId: string;
  width: number;
  height: number;
  points?: CanvasPoint[];
  lines?: CanvasLine[];
  polylines?: { pts: Pt[]; color?: string }[];
  selectedKey?: string | null;
  onPick?: (pt: Pt) => void;
  onMovePoint?: (key: string, pt: Pt) => void;
  onSelectPoint?: (key: string) => void;
  hint?: ReactNode;
  /** small schematic of where the current point goes, shown above the hint */
  guide?: ReactNode;
  /** removes the last placed point; the button and Ctrl+Z / Cmd+Z appear when this is given */
  onUndo?: () => void;
  canUndo?: boolean;
  /** what the next undo removes, shown in the button tooltip */
  undoLabel?: string;
  /** N / P keys: go to the next or previous point to place */
  onStep?: (dir: 1 | -1) => void;
  /** tracing mode buttons, shown in a strip above the image so they do not cover it */
  modes?: ReactNode;
  toolbar?: ReactNode;
  /** CSS height of the viewer, defaults to filling the window */
  viewerHeight?: string;
  /** one measurement shown on its own: its lines on top, its points kept, everything else dimmed */
  emphasis?: { lines: CanvasLine[]; keys: string[]; caption?: ReactNode } | null;
}

/** View-only image adjustments. The stored file never changes. */
export interface Adjust {
  brightness: number;
  contrast: number;
  /** midtone gamma: above 1 lifts the shadows (soft tissue on a cephalogram), below 1 deepens them */
  gamma: number;
  /** fine unsharp mask, 0 to 2 */
  sharpen: number;
  /** wide unsharp mask, 0 to 1.5: local contrast that brings out faint bone edges */
  local: number;
  invert: boolean;
}

export const ADJUST_DEFAULT: Adjust = { brightness: 100, contrast: 100, gamma: 1, sharpen: 0, local: 0, invert: false };

const ADJUST_PRESETS: [string, Adjust, string][] = [
  ["Normal", ADJUST_DEFAULT, "Gambar asli"],
  ["Tulang & gigi", { brightness: 100, contrast: 125, gamma: 0.85, sharpen: 0.8, local: 0.5, invert: false }, "Tepi kortikal, apeks, dan mahkota lebih tegas"],
  ["Jaringan lunak", { brightness: 110, contrast: 95, gamma: 1.9, sharpen: 0.3, local: 0.4, invert: false }, "Profil jaringan lunak yang gelap pada sefalogram jadi terlihat"],
  ["Tepi tajam", { brightness: 100, contrast: 110, gamma: 1, sharpen: 1.5, local: 1, invert: false }, "Untuk titik samar seperti Or, Po, PNS, Ar"],
];

const ADJUST_KEY = "ortho-img-adjust";

function loadAdjust(imageId: string): Adjust {
  try {
    const all = JSON.parse(localStorage.getItem(ADJUST_KEY) ?? "{}") as Record<string, Partial<Adjust>>;
    return { ...ADJUST_DEFAULT, ...all[imageId] };
  } catch {
    return ADJUST_DEFAULT;
  }
}

function saveAdjust(imageId: string, a: Adjust) {
  try {
    const all = JSON.parse(localStorage.getItem(ADJUST_KEY) ?? "{}") as Record<string, Adjust>;
    if (isDefault(a)) delete all[imageId];
    else all[imageId] = a;
    localStorage.setItem(ADJUST_KEY, JSON.stringify(all));
  } catch {
    // storage full or blocked: the adjustment still applies for this session
  }
}

const isDefault = (a: Adjust) => (Object.keys(ADJUST_DEFAULT) as (keyof Adjust)[]).every((k) => a[k] === ADJUST_DEFAULT[k]);

/** SVG filter for the adjustments, in image pixels, so the magnifier shows the same result. */
function AdjustFilter({ id, a, size }: { id: string; a: Adjust; size: number }) {
  const prims: ReactNode[] = [];
  let input = "SourceGraphic";
  const unsharp = (key: string, radius: number, amount: number) => {
    prims.push(<feGaussianBlur key={`${key}b`} in={input} stdDeviation={radius} edgeMode="duplicate" result={`${key}b`} />);
    prims.push(<feComposite key={key} in={input} in2={`${key}b`} operator="arithmetic" k1={0} k2={1 + amount} k3={-amount} k4={0} result={key} />);
    input = key;
  };
  if (a.local > 0) unsharp("local", Math.max(size / 60, 4), a.local);
  if (a.sharpen > 0) unsharp("sharp", Math.max(size / 1200, 0.8), a.sharpen);
  if (a.gamma !== 1) {
    const e = 1 / a.gamma;
    prims.push(
      <feComponentTransfer key="gamma" in={input} result="gamma">
        <feFuncR type="gamma" amplitude={1} exponent={e} offset={0} />
        <feFuncG type="gamma" amplitude={1} exponent={e} offset={0} />
        <feFuncB type="gamma" amplitude={1} exponent={e} offset={0} />
      </feComponentTransfer>,
    );
    input = "gamma";
  }
  if (a.brightness !== 100 || a.contrast !== 100) {
    const b = a.brightness / 100;
    const c = a.contrast / 100;
    // brightness scales, then contrast stretches about mid grey
    const slope = b * c;
    const intercept = 0.5 * (1 - c);
    prims.push(
      <feComponentTransfer key="bc" in={input} result="bc">
        <feFuncR type="linear" slope={slope} intercept={intercept} />
        <feFuncG type="linear" slope={slope} intercept={intercept} />
        <feFuncB type="linear" slope={slope} intercept={intercept} />
      </feComponentTransfer>,
    );
    input = "bc";
  }
  if (a.invert) {
    prims.push(
      <feComponentTransfer key="inv" in={input} result="inv">
        <feFuncR type="table" tableValues="1 0" />
        <feFuncG type="table" tableValues="1 0" />
        <feFuncB type="table" tableValues="1 0" />
      </feComponentTransfer>,
    );
  }
  return (
    <filter id={id} x="0" y="0" width="1" height="1" colorInterpolationFilters="sRGB">
      {prims}
    </filter>
  );
}

interface VB {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function ImageCanvas({
  imageId,
  width,
  height,
  points = [],
  lines = [],
  polylines = [],
  selectedKey,
  onPick,
  onMovePoint,
  onSelectPoint,
  hint,
  guide,
  onUndo,
  canUndo,
  undoLabel,
  onStep,
  modes,
  toolbar,
  viewerHeight,
  emphasis,
}: Props) {
  const url = useImageUrl(imageId);
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [vb, setVb] = useState<VB>({ x: 0, y: 0, w: width, h: height });
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [adjust, setAdjustState] = useState<Adjust>(() => loadAdjust(imageId));
  const [showAdjust, setShowAdjust] = useState(false);
  useEffect(() => setAdjustState(loadAdjust(imageId)), [imageId]);
  // the key handler keeps an older closure; the ref makes it save to the image shown now
  const imageRef = useRef(imageId);
  imageRef.current = imageId;
  const setAdjust = (a: Adjust) => {
    setAdjustState(a);
    saveAdjust(imageRef.current, a);
  };
  const adjustRef = useRef(adjust);
  adjustRef.current = adjust;
  const filterId = `adj${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const adjusted = !isDefault(adjust);
  const [labels, setLabels] = useState(true);
  const [showGuide, setShowGuide] = useState(true);
  const [loupeOn, setLoupeOn] = useState(true);
  const [showLines, setShowLines] = useState(true);
  const [showKeys, setShowKeys] = useState(false);
  /** cursor position over the image, for the magnifier: stage pixels and image coordinates */
  const [hover, setHover] = useState<{ sx: number; sy: number; p: Pt } | null>(null);
  /** Space held: dragging pans even over a point, and a click does not place */
  const space = useRef(false);
  const [spaceDown, setSpaceDown] = useState(false);
  const drag = useRef<{ mode: "pan" | "point" | "aim"; key?: string; sx: number; sy: number; vb: VB; moved: boolean } | null>(null);
  /** touch points on the screen, for two-finger pinch and pan */
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; cx: number; cy: number; vb: VB } | null>(null);
  const [touchAim, setTouchAim] = useState(false);
  // a finger is wider than a mouse pointer: bigger grab area around points
  const coarse = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;

  const fit = useCallback(() => {
    const el = wrap.current;
    if (!el) return;
    const cw = el.clientWidth;
    const ch = el.clientHeight;
    const k = Math.max(width / cw, height / ch);
    const w = cw * k;
    const h = ch * k;
    setVb({ x: (width - w) / 2, y: (height - h) / 2, w, h });
  }, [width, height]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setSize({ w: el.clientWidth, h: el.clientHeight });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    fit();
  }, [fit, imageId, size.w, size.h]);

  const toImage = (clientX: number, clientY: number): Pt => {
    const s = svg.current!;
    const ctm = s.getScreenCTM()!;
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    return { x: p.x, y: p.y };
  };

  const zoomAt = (factor: number, cx: number, cy: number) => {
    setVb((v) => {
      const w = Math.min(Math.max(v.w * factor, width / 40), width * 4);
      const f = w / v.w;
      const h = v.h * f;
      return { x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f, w, h };
    });
  };

  useEffect(() => {
    const s = svg.current;
    if (!s) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = toImage(e.clientX, e.clientY);
      zoomAt(e.deltaY > 0 ? 1.15 : 1 / 1.15, p.x, p.y);
    };
    s.addEventListener("wheel", onWheel, { passive: false });
    return () => s.removeEventListener("wheel", onWheel);
  });

  useEffect(() => {
    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      return !!el && (!!el.closest?.("input, textarea, select") || el.isContentEditable);
    };
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
        if (!onUndo) return;
        e.preventDefault();
        if (canUndo) onUndo();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === " ") {
        // keep Space for pressing a focused button or link
        if ((e.target as HTMLElement | null)?.closest?.("button, a, summary, [role='tab']")) return;
        e.preventDefault();
        if (!space.current) {
          space.current = true;
          setSpaceDown(true);
        }
        return;
      }
      const key = e.key.toLowerCase();
      if (key === "h") setShowLines((v) => !v);
      else if (key === "i") setAdjust({ ...adjustRef.current, invert: !adjustRef.current.invert });
      else if (key === "m") setLoupeOn((v) => !v);
      else if (key === "n" && onStep) onStep(1);
      else if (key === "p" && onStep) onStep(-1);
      else if (e.key === "?") setShowKeys((v) => !v);
      else if (e.key === "Escape") {
        setShowKeys(false);
        setShowAdjust(false);
      }
      else return;
      e.preventDefault();
    };
    const release = () => {
      space.current = false;
      setSpaceDown(false);
    };
    const onUp = (e: KeyboardEvent) => e.key === " " && release();
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", release);
    };
  }, [onUndo, canUndo, onStep]);

  const k = vb.w / Math.max(size.w, 1);

  const startPinch = () => {
    const [a, b] = [...touches.current.values()];
    const rect = wrap.current!.getBoundingClientRect();
    pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2 - rect.left, cy: (a.y + b.y) / 2 - rect.top, vb };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    if (e.pointerType === "touch") {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size === 2) {
        // second finger: zoom and pan, never place
        drag.current = null;
        setHover(null);
        setTouchAim(false);
        startPinch();
        return;
      }
      if (touches.current.size > 2) return;
    }
    const key = (e.target as Element).getAttribute("data-key");
    if (key && onMovePoint && !space.current) {
      drag.current = { mode: "point", key, sx: e.clientX, sy: e.clientY, vb, moved: false };
    } else if (e.pointerType === "touch" && onPick) {
      // one finger aims: the magnifier shows what is under the finger, lifting places the point
      drag.current = { mode: "aim", sx: e.clientX, sy: e.clientY, vb, moved: false };
      setTouchAim(true);
      const rect = wrap.current!.getBoundingClientRect();
      setHover({ sx: e.clientX - rect.left, sy: e.clientY - rect.top, p: toImage(e.clientX, e.clientY) });
    } else {
      drag.current = { mode: "pan", sx: e.clientX, sy: e.clientY, vb, moved: false };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === "touch" && touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const pc = pinch.current;
      if (pc && touches.current.size >= 2) {
        const [a, b] = [...touches.current.values()];
        const rect = wrap.current!.getBoundingClientRect();
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        const cx = (a.x + b.x) / 2 - rect.left;
        const cy = (a.y + b.y) / 2 - rect.top;
        const k0 = pc.vb.w / Math.max(size.w, 1);
        const f = Math.min(Math.max(pc.d / d, (width / 40) / pc.vb.w), (width * 4) / pc.vb.w);
        // keep the image point under the first centre under the current centre
        const ix = pc.vb.x + pc.cx * k0;
        const iy = pc.vb.y + pc.cy * k0;
        const k1 = k0 * f;
        setVb({ x: ix - cx * k1, y: iy - cy * k1, w: pc.vb.w * f, h: pc.vb.h * f });
        return;
      }
    }
    const d = drag.current;
    if (d?.mode === "aim") {
      const rect = wrap.current!.getBoundingClientRect();
      setHover({ sx: e.clientX - rect.left, sy: e.clientY - rect.top, p: toImage(e.clientX, e.clientY) });
      d.moved = true;
      return;
    }
    if (onPick && wrap.current && d?.mode !== "pan") {
      const rect = wrap.current.getBoundingClientRect();
      setHover({ sx: e.clientX - rect.left, sy: e.clientY - rect.top, p: toImage(e.clientX, e.clientY) });
    }
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved && d.mode === "point" && d.key) onSelectPoint?.(d.key);
    d.moved = true;
    if (d.mode === "pan") {
      setHover(null);
      setVb({ ...d.vb, x: d.vb.x - dx * k, y: d.vb.y - dy * k });
    } else if (d.key && onMovePoint) {
      onMovePoint(d.key, toImage(e.clientX, e.clientY));
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") {
      touches.current.delete(e.pointerId);
      if (pinch.current) {
        // the pinch ends when the fingers lift; a finger left on the screen does nothing until lifted
        if (touches.current.size < 2) pinch.current = null;
        drag.current = null;
        return;
      }
    }
    const d = drag.current;
    drag.current = null;
    if (d?.mode === "aim") {
      setTouchAim(false);
      setHover(null);
      const p = toImage(e.clientX, e.clientY);
      if (onPick && p.x >= 0 && p.y >= 0 && p.x <= width && p.y <= height) onPick(p);
      return;
    }
    if (!d || d.moved || space.current) return;
    // A click without a drag places the current point, even on top of another one
    // (incisor tips and contact points overlap). Without a pick handler it selects.
    if (onPick) {
      const p = toImage(e.clientX, e.clientY);
      if (p.x >= 0 && p.y >= 0 && p.x <= width && p.y <= height) onPick(p);
    } else if (d.mode === "point" && d.key) onSelectPoint?.(d.key);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const c = { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 };
    if (e.key === "+" || e.key === "=") zoomAt(1 / 1.25, c.x, c.y);
    else if (e.key === "-") zoomAt(1.25, c.x, c.y);
    else if (e.key === "0") fit();
    else if (selectedKey && onMovePoint && e.key.startsWith("Arrow")) {
      const p = points.find((q) => q.key === selectedKey);
      if (!p) return;
      const step = e.shiftKey ? 5 : 1;
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      onMovePoint(selectedKey, { x: p.pt.x + dx, y: p.pt.y + dy });
    } else return;
    e.preventDefault();
  };

  const extendLine = (l: CanvasLine): [Pt, Pt] => {
    if (!l.extend) return [l.a, l.b];
    const dx = l.b.x - l.a.x;
    const dy = l.b.y - l.a.y;
    const n = Math.hypot(dx, dy) || 1;
    const ext = Math.max(width, height) * 0.08;
    return [
      { x: l.a.x - (dx / n) * ext, y: l.a.y - (dy / n) * ext },
      { x: l.b.x + (dx / n) * ext, y: l.b.y + (dy / n) * ext },
    ];
  };


  const keep = new Set(emphasis?.keys ?? []);
  const dimOthers = !!emphasis;
  /** The image and its tracing at a given scale (image units per screen pixel). The magnifier reuses it without hit areas or labels. */
  const scene = (kk: number, main: boolean) => {
    const rr = 5 * kk;
    return (
      <>
        {url && <image href={url} x={0} y={0} width={width} height={height} filter={adjusted ? `url(#${filterId})` : undefined} />}
        {showLines &&
          polylines.map((pl, i) => (
            <polyline key={`pl${i}`} opacity={dimOthers ? 0.25 : 1} points={pl.pts.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke={pl.color ?? "#f2c14e"} strokeWidth={2 * kk} strokeLinejoin="round" strokeLinecap="round" />
          ))}
        {showLines &&
          lines.map((l, i) => {
            const [a, b] = extendLine(l);
            return (
              <g key={`l${i}`}>
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={l.color ?? "#5ec8d1"}
                  strokeWidth={1.5 * kk}
                  strokeDasharray={l.dashed ? `${6 * kk} ${4 * kk}` : undefined}
                  opacity={dimOthers ? 0.2 : 0.9}
                />
                {main && labels && l.label && (
                  <text x={b.x + 4 * kk} y={b.y - 4 * kk} fontSize={11 * kk} fill={l.color ?? "#5ec8d1"}>
                    {l.label}
                  </text>
                )}
              </g>
            );
          })}
        {emphasis &&
          emphasis.lines.map((l, i) => {
            const [a, b] = extendLine(l);
            const dash = l.dashed ? `${6 * kk} ${4 * kk}` : undefined;
            return (
              <g key={`e${i}`} pointerEvents="none">
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#000000" strokeOpacity={0.55} strokeWidth={4.5 * kk} strokeDasharray={dash} strokeLinecap="round" />
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={l.color ?? "#ffd23f"} strokeWidth={2.5 * kk} strokeDasharray={dash} strokeLinecap="round" />
              </g>
            );
          })}
        {points.map((p) => {
          const sel = p.key === selectedKey;
          const color = p.ai ? "#c39bff" : (p.color ?? "#ff6b5e");
          const faded = dimOthers && !keep.has(p.key);
          return (
            <g key={p.key} opacity={faded ? 0.3 : 1}>
              <circle cx={p.pt.x} cy={p.pt.y} r={sel ? rr * 1.6 : rr} fill="none" stroke={color} strokeWidth={1.5 * kk} />
              <circle cx={p.pt.x} cy={p.pt.y} r={1.2 * kk} fill={color} />
              {main && (
                <circle data-key={p.key} cx={p.pt.x} cy={p.pt.y} r={rr * (coarse ? 3 : 1.4)} fill="transparent" style={{ cursor: onMovePoint && !spaceDown ? "move" : undefined }} />
              )}
              {main && labels && p.label && (
                <text x={p.pt.x + rr * 1.6} y={p.pt.y - rr * 1.2} fontSize={12 * kk} fill={color} fontWeight={sel ? 700 : 400} pointerEvents="none">
                  {p.label}
                </text>
              )}
            </g>
          );
        })}
      </>
    );
  };

  // magnifier: 4× the current view, beside the cursor, flipped away from the edges
  const LOUPE = 170;
  const LZ = 4;
  let loupe: ReactNode = null;
  if (onPick && (loupeOn || touchAim) && hover && !spaceDown) {
    const kl = k / LZ;
    const half = (LOUPE / 2) * kl;
    // under a finger the magnifier sits well above the touch, clear of the hand
    let left = touchAim ? hover.sx - LOUPE / 2 : hover.sx + 24;
    let top = touchAim ? hover.sy - LOUPE - 70 : hover.sy - LOUPE - 24;
    if (left + LOUPE > size.w - 4) left = touchAim ? size.w - LOUPE - 4 : hover.sx - LOUPE - 24;
    if (left < 4) left = 4;
    if (top < 4) top = touchAim ? Math.min(hover.sy + 70, size.h - LOUPE - 4) : hover.sy + 24;
    loupe = (
      <div className="loupe" style={{ left, top, width: LOUPE, height: LOUPE }} aria-hidden="true">
        <svg viewBox={`${hover.p.x - half} ${hover.p.y - half} ${2 * half} ${2 * half}`}>
          {scene(kl, false)}
          <g stroke="#ffffff" strokeWidth={kl} opacity={0.9}>
            <line x1={hover.p.x - half} y1={hover.p.y} x2={hover.p.x - 6 * kl} y2={hover.p.y} />
            <line x1={hover.p.x + 6 * kl} y1={hover.p.y} x2={hover.p.x + half} y2={hover.p.y} />
            <line x1={hover.p.x} y1={hover.p.y - half} x2={hover.p.x} y2={hover.p.y - 6 * kl} />
            <line x1={hover.p.x} y1={hover.p.y + 6 * kl} x2={hover.p.x} y2={hover.p.y + half} />
          </g>
        </svg>
      </div>
    );
  }

  const KEYS: [string, string][] = [
    ["Klik", "tempatkan titik"],
    ["Satu jari (tablet)", "sentuh dan geser untuk membidik dengan kaca pembesar, angkat untuk menempatkan"],
    ["Dua jari", "cubit untuk zoom, geser untuk menggeser gambar"],
    ["Seret", "geser gambar, atau pindahkan titik"],
    ["Spasi + seret", "geser gambar walau di atas titik"],
    ["Scroll, + / −", "zoom; 0 pas layar"],
    ["Panah (Shift)", "geser titik terpilih 1 (5) px"],
    ...(onStep ? ([["N / P", "titik berikutnya / sebelumnya"]] as [string, string][]) : []),
    ...(onUndo ? ([["Ctrl+Z", "batalkan titik terakhir"]] as [string, string][]) : []),
    ["H", "sembunyikan / tampilkan garis"],
    ["I", "negatif (gambar terbalik terang-gelap)"],
    ...(onPick ? ([["M", "kaca pembesar"]] as [string, string][]) : []),
    ["?", "daftar pintasan"],
  ];

  return (
    <div className="viewer" style={viewerHeight ? { height: viewerHeight } : undefined}>
      {modes && (
        <div className="modebar" role="toolbar" aria-label="Mode tracing">
          {modes}
        </div>
      )}
      <div className="toolbar" role="toolbar" aria-label="Alat gambar">
        <button type="button" onClick={() => zoomAt(1 / 1.25, vb.x + vb.w / 2, vb.y + vb.h / 2)} aria-label="Perbesar">+</button>
        <button type="button" onClick={() => zoomAt(1.25, vb.x + vb.w / 2, vb.y + vb.h / 2)} aria-label="Perkecil">−</button>
        <button type="button" onClick={fit}>Pas layar</button>
        {onUndo && (
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-keyshortcuts="Control+Z Meta+Z"
            title={canUndo ? `Hapus titik terakhir${undoLabel ? ` (${undoLabel})` : ""}. Pintasan: Ctrl+Z` : "Belum ada titik yang bisa dibatalkan"}
          >
            Batalkan titik
          </button>
        )}
        <button type="button" aria-expanded={showAdjust} onClick={() => setShowAdjust((v) => !v)} title="Kecerahan, kontras, gamma, ketajaman, negatif">
          Tampilan gambar{adjusted ? " · diubah" : ""}
        </button>
        <label>
          <input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} /> Label
        </label>
        <label title="Pintasan: H">
          <input type="checkbox" checked={showLines} onChange={(e) => setShowLines(e.target.checked)} /> Garis
        </label>
        {onPick && (
          <label title="Pintasan: M">
            <input type="checkbox" checked={loupeOn} onChange={(e) => setLoupeOn(e.target.checked)} /> Kaca pembesar
          </label>
        )}
        {guide && (
          <label>
            <input type="checkbox" checked={showGuide} onChange={(e) => setShowGuide(e.target.checked)} /> Panduan
          </label>
        )}
        {toolbar}
        <button type="button" aria-expanded={showKeys} onClick={() => setShowKeys((v) => !v)} aria-keyshortcuts="?">
          Pintasan
        </button>
      </div>
      <div className="stage" ref={wrap}>
        <svg
          ref={svg}
          viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={(e) => {
            touches.current.delete(e.pointerId);
            if (touches.current.size < 2) pinch.current = null;
            drag.current = null;
            setTouchAim(false);
          }}
          onPointerLeave={() => setHover(null)}
          onKeyDown={onKeyDown}
          tabIndex={0}
          role="application"
          aria-label="Penampil gambar. Klik untuk menempatkan titik, seret untuk menggeser, scroll atau tombol plus dan minus untuk zoom, 0 untuk pas layar, tombol panah menggeser titik terpilih. Tanda tanya menampilkan semua pintasan."
          style={{ cursor: spaceDown ? "grab" : onPick ? "crosshair" : "grab" }}
        >
          {adjusted && (
            <defs>
              <AdjustFilter id={filterId} a={adjust} size={Math.max(width, height)} />
            </defs>
          )}
          {scene(k, true)}
        </svg>
        {loupe}
        {emphasis?.caption && <div className="emphasis-caption" role="status">{emphasis.caption}</div>}
        {showAdjust && (
          <div className="adjust" role="dialog" aria-label="Tampilan gambar">
            <div className="row">
              {ADJUST_PRESETS.map(([name, a, why]) => (
                <button key={name} type="button" title={why} aria-pressed={(Object.keys(a) as (keyof Adjust)[]).every((x) => adjust[x] === a[x])} onClick={() => setAdjust(a)}>
                  {name}
                </button>
              ))}
            </div>
            {(
              [
                ["brightness", "Kecerahan", 40, 200, 1, (v: number) => `${v}%`],
                ["contrast", "Kontras", 40, 250, 1, (v: number) => `${v}%`],
                ["gamma", "Gamma (bayangan)", 0.4, 3, 0.05, (v: number) => v.toFixed(2)],
                ["sharpen", "Ketajaman", 0, 2, 0.05, (v: number) => v.toFixed(2)],
                ["local", "Kontras lokal", 0, 1.5, 0.05, (v: number) => v.toFixed(2)],
              ] as [Exclude<keyof Adjust, "invert">, string, number, number, number, (v: number) => string][]
            ).map(([key, label, min, max, step, fmt]) => (
              <label key={key} className="adjust-row">
                <span>{label}</span>
                <input type="range" min={min} max={max} step={step} value={adjust[key]} onChange={(e) => setAdjust({ ...adjust, [key]: +e.target.value })} />
                <output className="num">{fmt(adjust[key])}</output>
              </label>
            ))}
            <label className="check">
              <input type="checkbox" checked={adjust.invert} onChange={(e) => setAdjust({ ...adjust, invert: e.target.checked })} /> Negatif (pintasan: I)
            </label>
            <p className="small">Hanya tampilan: file asli tidak berubah. Disimpan per gambar di browser ini. Kontras lokal tinggi bisa memperlambat geser dan zoom pada gambar besar.</p>
            <div className="row">
              <button type="button" disabled={!adjusted} onClick={() => setAdjust(ADJUST_DEFAULT)}>Kembalikan normal</button>
              <button type="button" onClick={() => setShowAdjust(false)}>Tutup</button>
            </div>
          </div>
        )}
        {showKeys && (
          <div className="keys" role="dialog" aria-label="Pintasan keyboard">
            <table>
              <tbody>
                {KEYS.map(([key, what]) => (
                  <tr key={key}>
                    <th scope="row">{key}</th>
                    <td>{what}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <button type="button" onClick={() => setShowKeys(false)}>Tutup</button>
          </div>
        )}
        {(hint || (guide && showGuide)) && (
          <div className="foot">
            {guide && showGuide && <div className="viewer-guide">{guide}</div>}
            {hint && <div className="hint">{hint}</div>}
          </div>
        )}
      </div>
    </div>
  );
}
