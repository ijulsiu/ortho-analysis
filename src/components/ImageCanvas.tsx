import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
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
  /** tracing mode buttons, shown in a strip above the image so they do not cover it */
  modes?: ReactNode;
  toolbar?: ReactNode;
  /** CSS height of the viewer, defaults to filling the window */
  viewerHeight?: string;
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
  modes,
  toolbar,
  viewerHeight,
}: Props) {
  const url = useImageUrl(imageId);
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [vb, setVb] = useState<VB>({ x: 0, y: 0, w: width, h: height });
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [invert, setInvert] = useState(false);
  const [labels, setLabels] = useState(true);
  const [showGuide, setShowGuide] = useState(true);
  const drag = useRef<{ mode: "pan" | "point"; key?: string; sx: number; sy: number; vb: VB; moved: boolean } | null>(null);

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
    if (!onUndo) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== "z") return;
      // leave Ctrl+Z to text fields, where it undoes typing
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, select") || t.isContentEditable)) return;
      e.preventDefault();
      if (canUndo) onUndo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onUndo, canUndo]);

  const k = vb.w / Math.max(size.w, 1);
  const r = 5 * k;

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const key = (e.target as Element).getAttribute("data-key");
    if (key && onMovePoint) {
      drag.current = { mode: "point", key, sx: e.clientX, sy: e.clientY, vb, moved: false };
    } else {
      drag.current = { mode: "pan", sx: e.clientX, sy: e.clientY, vb, moved: false };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    if (!d.moved && d.mode === "point" && d.key) onSelectPoint?.(d.key);
    d.moved = true;
    if (d.mode === "pan") {
      setVb({ ...d.vb, x: d.vb.x - dx * k, y: d.vb.y - dy * k });
    } else if (d.key && onMovePoint) {
      onMovePoint(d.key, toImage(e.clientX, e.clientY));
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved) return;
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

  return (
    <div className="viewer" style={viewerHeight ? { height: viewerHeight } : undefined}>
      {modes && (
        <div className="modebar" role="toolbar" aria-label="Mode tracing">
          {modes}
        </div>
      )}
      <div className="stage" ref={wrap}>
        <svg
          ref={svg}
          viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onKeyDown={onKeyDown}
          tabIndex={0}
          role="application"
          aria-label="Penampil gambar. Klik untuk menempatkan titik, seret untuk menggeser, scroll atau tombol plus dan minus untuk zoom, 0 untuk pas layar, tombol panah menggeser titik terpilih."
          style={{ cursor: onPick ? "crosshair" : "grab" }}
        >
          {url && (
            <image
              href={url}
              x={0}
              y={0}
              width={width}
              height={height}
              style={{ filter: `brightness(${brightness}%) contrast(${contrast}%)${invert ? " invert(1)" : ""}` }}
            />
          )}
          {polylines.map((pl, i) => (
            <polyline
              key={i}
              points={pl.pts.map((p) => `${p.x},${p.y}`).join(" ")}
              fill="none"
              stroke={pl.color ?? "#f2c14e"}
              strokeWidth={2 * k}
            />
          ))}
          {lines.map((l, i) => {
            const [a, b] = extendLine(l);
            return (
              <g key={i}>
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={l.color ?? "#5ec8d1"}
                  strokeWidth={1.5 * k}
                  strokeDasharray={l.dashed ? `${6 * k} ${4 * k}` : undefined}
                  opacity={0.9}
                />
                {labels && l.label && (
                  <text x={b.x + 4 * k} y={b.y - 4 * k} fontSize={11 * k} fill={l.color ?? "#5ec8d1"}>
                    {l.label}
                  </text>
                )}
              </g>
            );
          })}
          {points.map((p) => {
            const sel = p.key === selectedKey;
            const color = p.ai ? "#c39bff" : (p.color ?? "#ff6b5e");
            return (
              <g key={p.key}>
                <circle cx={p.pt.x} cy={p.pt.y} r={sel ? r * 1.6 : r} fill="none" stroke={color} strokeWidth={1.5 * k} />
                <circle cx={p.pt.x} cy={p.pt.y} r={1.2 * k} fill={color} />
                <circle
                  data-key={p.key}
                  cx={p.pt.x}
                  cy={p.pt.y}
                  r={r * 1.4}
                  fill="transparent"
                  style={{ cursor: onMovePoint ? "move" : undefined }}
                />
                {labels && p.label && (
                  <text x={p.pt.x + r * 1.6} y={p.pt.y - r * 1.2} fontSize={12 * k} fill={color} fontWeight={sel ? 700 : 400} pointerEvents="none">
                    {p.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        <div className="toolbar">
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
          <label>
            Kecerahan
            <input type="range" min={40} max={200} value={brightness} onChange={(e) => setBrightness(+e.target.value)} />
          </label>
          <label>
            Kontras
            <input type="range" min={40} max={250} value={contrast} onChange={(e) => setContrast(+e.target.value)} />
          </label>
          <label>
            <input type="checkbox" checked={invert} onChange={(e) => setInvert(e.target.checked)} /> Negatif
          </label>
          <label>
            <input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} /> Label
          </label>
          {guide && (
            <label>
              <input type="checkbox" checked={showGuide} onChange={(e) => setShowGuide(e.target.checked)} /> Panduan
            </label>
          )}
          {toolbar}
        </div>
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
