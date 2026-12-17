import type { AppData } from "./types";

const DB_NAME = "ortho-analysis";
const STATE_KEY = "state";

let dbPromise: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("kv");
      req.result.createObjectStore("images");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function tx<T>(store: "kv" | "images", mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => resolve(req.result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  });
}

export const emptyData = (): AppData => ({
  version: 1,
  patients: [],
  visits: [],
  settings: { model: "claude-opus-5-5", normOverrides: {} },
});

export async function loadData(): Promise<AppData> {
  const d = await tx<AppData | undefined>("kv", "readonly", (s) => s.get(STATE_KEY));
  return d ?? emptyData();
}

export async function saveData(data: AppData): Promise<void> {
  await tx("kv", "readwrite", (s) => s.put(data, STATE_KEY));
}

export async function putImage(id: string, blob: Blob): Promise<void> {
  await tx("images", "readwrite", (s) => s.put(blob, id));
}

export async function getImage(id: string): Promise<Blob | undefined> {
  return tx<Blob | undefined>("images", "readonly", (s) => s.get(id));
}

export async function deleteImage(id: string): Promise<void> {
  await tx("images", "readwrite", (s) => s.delete(id));
}

const urlCache = new Map<string, string>();

export async function imageUrl(id: string): Promise<string | null> {
  const hit = urlCache.get(id);
  if (hit) return hit;
  const blob = await getImage(id);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urlCache.set(id, url);
  return url;
}

export function uid(): string {
  return crypto.randomUUID();
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** Full backup: records plus every image as a data URL. The API key is never included. */
export async function exportBackup(data: AppData): Promise<Blob> {
  const images: Record<string, string> = {};
  for (const v of data.visits) {
    for (const img of v.images) {
      for (const id of [img.id, img.edit?.originalId]) {
        if (!id) continue;
        const b = await getImage(id);
        if (b) images[id] = await blobToDataUrl(b);
      }
    }
  }
  return new Blob([JSON.stringify({ format: "ortho-analysis-backup", data, images })], { type: "application/json" });
}

export async function importBackup(file: File): Promise<AppData> {
  const parsed = JSON.parse(await file.text());
  if (parsed?.format !== "ortho-analysis-backup" || !parsed.data?.patients) throw new Error("File ini bukan cadangan Analisis Ortodonti.");
  for (const [id, dataUrl] of Object.entries(parsed.images as Record<string, string>)) {
    const blob = await (await fetch(dataUrl)).blob();
    await putImage(id, blob);
  }
  return parsed.data as AppData;
}

const KEY_STORAGE = "ortho-analysis.apiKey";
export const getApiKey = () => localStorage.getItem(KEY_STORAGE) ?? "";
export const setApiKey = (k: string) => (k ? localStorage.setItem(KEY_STORAGE, k) : localStorage.removeItem(KEY_STORAGE));
