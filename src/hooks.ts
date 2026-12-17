import { createContext, useContext, useEffect, useState } from "react";
import { imageUrl } from "./lib/storage";
import type { CsvStyle } from "./lib/export";
import type { AppData, Patient, Settings, Visit } from "./lib/types";

export function useImageUrl(id: string | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    if (!id) {
      setUrl(null);
      return;
    }
    imageUrl(id).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [id]);
  return url;
}

export interface Store {
  data: AppData;
  patient: Patient;
  visit: Visit;
  visits: Visit[];
  settings: Settings;
  apiKey: string;
  updateVisit: (fn: (v: Visit) => void) => void;
  updatePatient: (fn: (p: Patient) => void) => void;
  updateSettings: (fn: (s: Settings) => void) => void;
}

export const StoreContext = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(StoreContext);
  if (!s) throw new Error("Store not available");
  return s;
}

/** Tracks one async AI task: busy flag and error message. */
export function useTask() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>, toMessage: (e: unknown) => string) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(toMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}

/** Separator style for CSV downloads, remembered on this computer. */
export function useCsvStyle(): [CsvStyle, (s: CsvStyle) => void] {
  const [style, setStyle] = useState<CsvStyle>(() => (localStorage.getItem("ortho-csv") === "intl" ? "intl" : "id"));
  return [
    style,
    (s) => {
      localStorage.setItem("ortho-csv", s);
      setStyle(s);
    },
  ];
}
