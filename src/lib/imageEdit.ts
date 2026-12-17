/**
 * Rotate, flip and straighten stored images. The edited image is always redrawn from the original upload with one
 * combined transform, so repeated edits never recompress twice. Points already traced on the image move with it.
 */
import type { Pt } from "./geometry";
import { FACE_IMAGE_KINDS } from "./face";
import { ARCH_IMAGE_KINDS, type ImageRef, type Visit } from "./types";

/** 2D affine [a, b, c, d, e, f]: x' = a·x + c·y + e, y' = b·x + d·y + f (the canvas setTransform order) */
export type Affine = [number, number, number, number, number, number];

export const IDENTITY: Affine = [1, 0, 0, 1, 0, 0];

export type EditOp = { kind: "rotate-cw" } | { kind: "rotate-ccw" } | { kind: "flip-h" } | { kind: "flip-v" } | { kind: "straighten"; deg: number };

export function applyPt(m: Affine, p: Pt): Pt {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

/** the transform that applies m1 first, then m2 */
export function compose(m2: Affine, m1: Affine): Affine {
  const [a2, b2, c2, d2, e2, f2] = m2;
  const [a1, b1, c1, d1, e1, f1] = m1;
  return [a2 * a1 + c2 * b1, b2 * a1 + d2 * b1, a2 * c1 + c2 * d1, b2 * c1 + d2 * d1, a2 * e1 + c2 * f1 + e2, b2 * e1 + d2 * f1 + f2];
}

export function invert(m: Affine): Affine {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

/** One edit step on an image of size w × h: its matrix and the new size. Straightening widens the canvas so no corner is cut. */
export function opMatrix(op: EditOp, w: number, h: number): { m: Affine; w: number; h: number } {
  switch (op.kind) {
    case "rotate-cw":
      return { m: [0, 1, -1, 0, h, 0], w: h, h: w };
    case "rotate-ccw":
      return { m: [0, -1, 1, 0, 0, w], w: h, h: w };
    case "flip-h":
      return { m: [-1, 0, 0, 1, w, 0], w, h };
    case "flip-v":
      return { m: [1, 0, 0, -1, 0, h], w, h };
    case "straighten": {
      const t = (op.deg * Math.PI) / 180;
      const cos = Math.cos(t);
      const sin = Math.sin(t);
      const W = Math.round(Math.abs(w * cos) + Math.abs(h * sin));
      const H = Math.round(Math.abs(w * sin) + Math.abs(h * cos));
      // move the centre to the origin, rotate, move to the centre of the wider canvas
      const e = W / 2 - (cos * w) / 2 + (sin * h) / 2;
      const f = H / 2 - (sin * w) / 2 - (cos * h) / 2;
      return { m: [cos, sin, -sin, cos, e, f], w: W, h: H };
    }
  }
}

/** Chain several steps; the size after each step feeds the next. */
export function opsMatrix(ops: EditOp[], w: number, h: number): { m: Affine; w: number; h: number } {
  let acc = { m: IDENTITY, w, h };
  for (const op of ops) {
    const s = opMatrix(op, acc.w, acc.h);
    acc = { m: compose(s.m, acc.m), w: s.w, h: s.h };
  }
  return acc;
}

/** Move every {x, y} point inside a tracing record. */
function transformTree(node: unknown, m: Affine) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    node.forEach((n) => transformTree(n, m));
    return;
  }
  const o = node as Record<string, unknown>;
  const keys = Object.keys(o);
  if (keys.length === 2 && typeof o.x === "number" && typeof o.y === "number") {
    const p = applyPt(m, o as unknown as Pt);
    o.x = p.x;
    o.y = p.y;
    return;
  }
  for (const k of keys) transformTree(o[k], m);
}

/** Every tracing record of the visit that is drawn on this image, with the image pinned so it stays bound to it. */
function tracingsOn(v: Visit, id: string): object[] {
  const out: object[] = [];
  const first = (kinds: string[]) => kinds.map((k) => v.images.find((i) => i.kind === k)?.id).find(Boolean);
  if ((v.ceph.imageId ?? first(["ceph"])) === id) {
    v.ceph.imageId = id;
    out.push(v.ceph.landmarks, v.ceph.calibration);
  }
  for (const arch of ["upper", "lower"] as const) {
    const m = v.models[arch];
    if ((m.imageId ?? first(ARCH_IMAGE_KINDS[arch])) === id) {
      m.imageId = id;
      out.push(m.points, m.calibration, m.perimeterPoints, m.widthPoints ?? {});
    }
  }
  if (v.face) {
    for (const view of ["profile", "frontal"] as const) {
      const p = v.face[view];
      if ((p.imageId ?? first(FACE_IMAGE_KINDS[view])) === id) {
        p.imageId = id;
        out.push(p.landmarks, p.calibration);
      }
    }
  }
  return out;
}

function renameImage(v: Visit, from: string, to: string) {
  if (v.ceph.imageId === from) v.ceph.imageId = to;
  for (const arch of ["upper", "lower"] as const) if (v.models[arch].imageId === from) v.models[arch].imageId = to;
  if (v.face) for (const view of ["profile", "frontal"] as const) if (v.face[view].imageId === from) v.face[view].imageId = to;
}

/**
 * Record an edit in the visit: move the traced points by step, then point everything at the newly rendered image.
 * total is the full transform from the original upload to the new image.
 */
export function commitEdit(v: Visit, img: ImageRef, newId: string, step: Affine, total: Affine, w: number, h: number) {
  for (const t of tracingsOn(v, img.id)) transformTree(t, step);
  renameImage(v, img.id, newId);
  const ref = v.images.find((i) => i.id === img.id)!;
  ref.edit = { originalId: img.edit?.originalId ?? img.id, matrix: total, width0: img.edit?.width0 ?? img.width, height0: img.edit?.height0 ?? img.height };
  ref.id = newId;
  ref.width = w;
  ref.height = h;
}

/** Undo every edit: points go back with the inverse transform and the original upload is used again. */
export function commitRestore(v: Visit, img: ImageRef) {
  if (!img.edit) return;
  for (const t of tracingsOn(v, img.id)) transformTree(t, invert(img.edit.matrix));
  renameImage(v, img.id, img.edit.originalId);
  const ref = v.images.find((i) => i.id === img.id)!;
  ref.id = img.edit.originalId;
  ref.width = img.edit.width0;
  ref.height = img.edit.height0;
  delete ref.edit;
}

/** Draw the original upload through the transform. Radiographs get a black border, photos a white one. */
export async function renderEdited(original: Blob, m: Affine, w: number, h: number, dark: boolean): Promise<Blob> {
  const bmp = await createImageBitmap(original);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d")!;
  g.fillStyle = dark ? "#000" : "#fff";
  g.fillRect(0, 0, w, h);
  g.setTransform(...m);
  g.imageSmoothingQuality = "high";
  g.drawImage(bmp, 0, 0);
  bmp.close();
  const type = original.type === "image/png" ? "image/png" : "image/jpeg";
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Gambar gagal disimpan."))), type, 0.95));
}
