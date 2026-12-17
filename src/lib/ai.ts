import Anthropic from "@anthropic-ai/sdk";
import type { Pt } from "./geometry";
import { LANDMARKS } from "./ceph/landmarks";
import { ARCH_ORDER, type Arch, TOOTH_STATUSES, type ToothStatus } from "./teeth";
import type { Clinical, ImageKind } from "./types";

export const MODELS = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5 (bawaan)" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5 (lebih cepat, lebih murah)" },
  { id: "claude-fable-5-2", label: "Claude Fable 5.2 (paling mampu, paling mahal)" },
];

/** High-resolution vision tier limits (Claude 4.7 and later). */
const MAX_EDGE = 2576;
const MAX_TOKENS = 4784;

/** Size Claude would resize an image to; sending at this size keeps returned pixel coordinates exact. */
export function resizedSize(width: number, height: number, maxEdge = MAX_EDGE, maxTokens = MAX_TOKENS): [number, number] {
  const fits = (w: number, h: number) =>
    Math.ceil(w / 28) * 28 <= maxEdge && Math.ceil(h / 28) * 28 <= maxEdge && Math.ceil(w / 28) * Math.ceil(h / 28) <= maxTokens;
  if (fits(width, height)) return [width, height];
  if (height > width) {
    const [h, w] = resizedSize(height, width, maxEdge, maxTokens);
    return [w, h];
  }
  const aspect = width / height;
  let lo = 1;
  let hi = width;
  while (lo + 1 < hi) {
    const m = Math.floor((lo + hi) / 2);
    if (fits(m, Math.max(Math.round(m / aspect), 1))) lo = m;
    else hi = m;
  }
  return [lo, Math.max(Math.round(lo / aspect), 1)];
}

interface Prepared {
  data: string;
  width: number;
  height: number;
  /** multiply returned coordinates by this to get original image pixels */
  scale: number;
}

async function prepare(blob: Blob): Promise<Prepared> {
  const bmp = await createImageBitmap(blob);
  const [w, h] = resizedSize(bmp.width, bmp.height);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
  const scale = bmp.width / w;
  bmp.close();
  const dataUrl = canvas.toDataURL("image/jpeg", 0.92);
  return { data: dataUrl.slice(dataUrl.indexOf(",") + 1), width: w, height: h, scale };
}

function client(apiKey: string) {
  if (!apiKey) throw new Error("Tambahkan Anthropic API key Anda di Pengaturan untuk memakai fitur AI.");
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
}

const SYSTEM =
  "You assist a licensed orthodontist with record analysis. Your output is a draft the clinician reviews and corrects before any clinical use. Be precise, say when a structure is not visible, and never invent findings.";

async function structured<T>(
  apiKey: string,
  model: string,
  content: Anthropic.Beta.BetaContentBlockParam[],
  schema: Record<string, unknown>,
  effort: "medium" | "high" = "high",
): Promise<T> {
  const stream = client(apiKey).beta.messages.stream({
    model,
    max_tokens: 64000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM,
    output_config: { effort, format: { type: "json_schema", schema } },
    messages: [{ role: "user", content }],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") throw new Error("Model menolak permintaan ini.");
  if (msg.stop_reason === "max_tokens") throw new Error("Respons terpotong. Coba lagi.");
  const text = msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  return JSON.parse(text) as T;
}

const imageBlock = (p: Prepared): Anthropic.Beta.BetaContentBlockParam => ({
  type: "image",
  source: { type: "base64", media_type: "image/jpeg", data: p.data },
});

const pointSchema = {
  type: "object",
  additionalProperties: false,
  required: ["x", "y"],
  properties: { x: { type: "number" }, y: { type: "number" } },
};

export async function aiCephLandmarks(apiKey: string, model: string, blob: Blob): Promise<Record<string, Pt>> {
  const p = await prepare(blob);
  const list = LANDMARKS.map((l) => `- ${l.id}: ${l.name}. ${l.hint}`).join("\n");
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["landmarks"],
    properties: {
      landmarks: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["id", "x", "y", "visible"],
          properties: { id: { type: "string" }, x: { type: "number" }, y: { type: "number" }, visible: { type: "boolean" } },
        },
      },
    },
  };
  const out = await structured<{ landmarks: { id: string; x: number; y: number; visible: boolean }[] }>(apiKey, model, [
    imageBlock(p),
    {
      type: "text",
      text: `This is a lateral cephalogram, ${p.width} x ${p.height} pixels. Locate each landmark below and give its position as absolute pixel coordinates in this image (origin top-left, x to the right, y down). Set visible to false when a landmark cannot be identified.\n\nLandmarks:\n${list}`,
    },
  ], schema);
  const known = new Set(LANDMARKS.map((l) => l.id));
  const result: Record<string, Pt> = {};
  for (const l of out.landmarks) {
    if (!l.visible || !known.has(l.id)) continue;
    const x = Math.min(Math.max(l.x, 0), p.width) * p.scale;
    const y = Math.min(Math.max(l.y, 0), p.height) * p.scale;
    result[l.id] = { x, y };
  }
  return result;
}

export async function aiToothPoints(
  apiKey: string,
  model: string,
  blob: Blob,
  arch: Arch,
): Promise<Record<number, { m: Pt; d: Pt }>> {
  const p = await prepare(blob);
  const teeth = ARCH_ORDER[arch].filter((t) => t % 10 <= 7);
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["teeth"],
    properties: {
      teeth: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["fdi", "mesial", "distal"],
          properties: { fdi: { type: "integer" }, mesial: pointSchema, distal: pointSchema },
        },
      },
    },
  };
  const out = await structured<{ teeth: { fdi: number; mesial: Pt; distal: Pt }[] }>(apiKey, model, [
    imageBlock(p),
    {
      type: "text",
      text: `This is an occlusal view of the ${arch} dental arch (photo or cast), ${p.width} x ${p.height} pixels. Occlusal photos may be mirrored or taken directly at an angle; use the tooth anatomy, not the image side, to decide left and right. For each visible tooth among FDI ${teeth.join(", ")}, give the mesial and distal contact points of its largest mesiodistal crown diameter as absolute pixel coordinates (origin top-left). Omit teeth that are not visible.`,
    },
  ], schema);
  const result: Record<number, { m: Pt; d: Pt }> = {};
  const allowed = new Set(teeth);
  const s = (q: Pt) => ({ x: q.x * p.scale, y: q.y * p.scale });
  for (const t of out.teeth) if (allowed.has(t.fdi)) result[t.fdi] = { m: s(t.mesial), d: s(t.distal) };
  return result;
}

export async function aiPanoReview(
  apiKey: string,
  model: string,
  blob: Blob,
): Promise<{ teeth: Record<number, ToothStatus>; findings: string }> {
  const p = await prepare(blob);
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["teeth", "findings"],
    properties: {
      teeth: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["fdi", "status"],
          properties: { fdi: { type: "integer" }, status: { type: "string", enum: TOOTH_STATUSES } },
        },
      },
      findings: { type: "string" },
    },
  };
  const out = await structured<{ teeth: { fdi: number; status: ToothStatus }[]; findings: string }>(apiKey, model, [
    imageBlock(p),
    {
      type: "text",
      text: "This is a panoramic radiograph. On a panoramic the patient's right is on the image left. For every permanent tooth FDI 11–48, give its status. Then write short findings relevant to orthodontic planning: third molar position and development, root length or resorption, missing or supernumerary teeth, retained deciduous teeth, caries or periapical lesions, bone level, condyles. Plain sentences, no markdown. Write the findings in Bahasa Indonesia using standard Indonesian dental terminology.",
    },
  ], schema);
  const teeth: Record<number, ToothStatus> = {};
  for (const t of out.teeth) teeth[t.fdi] = t.status;
  return { teeth, findings: out.findings };
}

export async function aiPhotoReview(
  apiKey: string,
  model: string,
  photos: { kind: ImageKind; blob: Blob }[],
): Promise<{ clinical: Partial<Clinical>; notes: string }> {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  for (const ph of photos) {
    content.push({ type: "text", text: `Photo: ${ph.kind}` });
    content.push(imageBlock(await prepare(ph.blob)));
  }
  const cls = { type: "string", enum: ["I", "II-half", "II-full", "III-half", "III-full", "unknown"] };
  const schema = {
    type: "object",
    additionalProperties: false,
    required: ["molarRight", "molarLeft", "canineRight", "canineLeft", "overjetEstimate", "overbiteEstimate", "profile", "lipCompetence", "smileLine", "facialSymmetry", "posteriorCrossbiteRight", "posteriorCrossbiteLeft", "anteriorCrossbite", "notes"],
    properties: {
      molarRight: cls,
      molarLeft: cls,
      canineRight: cls,
      canineLeft: cls,
      overjetEstimate: { type: ["number", "null"] },
      overbiteEstimate: { type: ["number", "null"] },
      profile: { type: "string", enum: ["convex", "straight", "concave", "unknown"] },
      lipCompetence: { type: "string", enum: ["competent", "potentially competent", "incompetent", "unknown"] },
      smileLine: { type: "string", enum: ["low", "average", "high", "unknown"] },
      facialSymmetry: { type: "string", enum: ["symmetric", "mild asymmetry", "marked asymmetry", "unknown"] },
      posteriorCrossbiteRight: { type: "boolean" },
      posteriorCrossbiteLeft: { type: "boolean" },
      anteriorCrossbite: { type: "boolean" },
      notes: { type: "string" },
    },
  };
  content.push({
    type: "text",
    text: "From these clinical photos, estimate the occlusal and facial findings. Use 'unknown' when a photo does not show it. Overjet and overbite are rough estimates in mm, or null. In notes, list crowding, rotations, displaced or ectopic teeth, spacing, midline shifts, gingival and hygiene observations, in plain sentences. Write the notes in Bahasa Indonesia using standard Indonesian dental terminology.",
  });
  const out = await structured<Record<string, unknown>>(apiKey, model, content, schema, "medium");
  const pick = <T,>(v: unknown): T | undefined => (v === "unknown" || v == null ? undefined : (v as T));
  return {
    clinical: {
      molarRight: pick(out.molarRight),
      molarLeft: pick(out.molarLeft),
      canineRight: pick(out.canineRight),
      canineLeft: pick(out.canineLeft),
      overjet: pick(out.overjetEstimate),
      overbite: pick(out.overbiteEstimate),
      profile: pick(out.profile),
      lipCompetence: pick(out.lipCompetence),
      smileLine: pick(out.smileLine),
      facialSymmetry: pick(out.facialSymmetry),
      posteriorCrossbiteRight: out.posteriorCrossbiteRight as boolean,
      posteriorCrossbiteLeft: out.posteriorCrossbiteLeft as boolean,
      anteriorCrossbite: out.anteriorCrossbite as boolean,
    },
    notes: String(out.notes ?? ""),
  };
}

export async function aiReport(apiKey: string, model: string, summary: string): Promise<string> {
  const stream = client(apiKey).beta.messages.stream({
    model,
    max_tokens: 64000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM,
    output_config: { effort: "high" },
    messages: [
      {
        role: "user",
        content: `Below are the computed orthodontic records of one patient: cephalometric values with norms, space analysis, Bolton, clinical findings, panoramic findings and a rule-based extraction suggestion.\n\nWrite a case analysis for the orthodontist with these sections: Diagnosis summary; Problem list (skeletal, dental, soft tissue, transverse, vertical); Space and extraction assessment (agree or disagree with the rule-based suggestion and explain, name the teeth); Treatment objectives; Treatment options with pros and cons; Anchorage and retention; Records still needed. Point out inconsistent or implausible values that suggest a tracing error. Use plain text with section headings, short paragraphs and lists, no tables. Write the whole analysis in Bahasa Indonesia using standard Indonesian orthodontic terminology (for example: maloklusi, berjejal, diastema, gigitan dalam, gigitan terbuka, penjangkaran, retraksi).\n\n${summary}`,
      },
    ],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") throw new Error("Model menolak permintaan ini.");
  return msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
}

export function aiErrorMessage(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return "API key ditolak. Periksa di Pengaturan.";
  if (e instanceof Anthropic.PermissionDeniedError) return "API key ini tidak bisa memakai model yang dipilih.";
  if (e instanceof Anthropic.RateLimitError) return "Batas permintaan API tercapai. Tunggu sebentar lalu coba lagi.";
  if (e instanceof Anthropic.BadRequestError) return `API menolak permintaan: ${e.message}`;
  if (e instanceof Anthropic.APIConnectionError) return "Tidak bisa terhubung ke Anthropic API. Periksa koneksi.";
  if (e instanceof Anthropic.APIError) return `API error ${e.status}: ${e.message}`;
  if (e instanceof Error) return e.message;
  return String(e);
}
