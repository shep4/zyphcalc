"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import type { Amount, AppData, Food, LogEntry, Meal, Settings } from "./types";
import { DEFAULT_SETTINGS, emptyData, mergeData, normalizeData, sameData, stripFood } from "./merge";

export { DEFAULT_SETTINGS };

const KEY = "zyphcalc:v1";
const SYNC_KEY = "zyphcalc:sync";

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

type Action =
  | { type: "load"; data: AppData }
  | { type: "merge"; data: AppData }
  | { type: "addEntry"; entry: LogEntry }
  | { type: "updateEntry"; entry: LogEntry }
  | { type: "deleteEntry"; id: string }
  | { type: "copyMeal"; from: string; to: string; meal: Meal }
  | { type: "saveFood"; food: Food }
  | { type: "deleteFood"; id: string }
  | { type: "setWeight"; date: string; lb: number | null }
  | { type: "setSettings"; settings: Settings };

function reducer(s: AppData, a: Action): AppData {
  const now = Date.now();
  switch (a.type) {
    case "load":
      return a.data;
    case "merge": {
      const m = mergeData(s, a.data, now);
      return sameData(m, s) ? s : m;
    }
    case "addEntry":
      return { ...s, entries: [...s.entries, { ...a.entry, food: stripFood(a.entry.food), updatedAt: now }] };
    case "updateEntry":
      return { ...s, entries: s.entries.map((e) => (e.id === a.entry.id ? { ...a.entry, updatedAt: now } : e)) };
    case "deleteEntry":
      return { ...s, entries: s.entries.filter((e) => e.id !== a.id), deleted: { ...s.deleted, [`e:${a.id}`]: now } };
    case "copyMeal": {
      const copies = s.entries
        .filter((e) => e.date === a.from && e.meal === a.meal)
        .map((e, i) => ({ ...e, id: uid(), date: a.to, createdAt: now + i, updatedAt: now + i }));
      return { ...s, entries: [...s.entries, ...copies] };
    }
    case "saveFood": {
      const food = { ...a.food, updatedAt: now };
      const exists = s.customFoods.some((f) => f.id === food.id);
      return {
        ...s,
        customFoods: exists ? s.customFoods.map((f) => (f.id === food.id ? food : f)) : [food, ...s.customFoods],
      };
    }
    case "deleteFood":
      return { ...s, customFoods: s.customFoods.filter((f) => f.id !== a.id), deleted: { ...s.deleted, [`f:${a.id}`]: now } };
    case "setWeight": {
      const rest = s.weights.filter((w) => w.date !== a.date);
      if (a.lb == null) return { ...s, weights: rest, deleted: { ...s.deleted, [`w:${a.date}`]: now } };
      const weights = [...rest, { date: a.date, lb: a.lb, updatedAt: now }].sort((x, y) => x.date.localeCompare(y.date));
      return { ...s, weights };
    }
    case "setSettings":
      return { ...s, settings: { ...a.settings, updatedAt: now } };
  }
}

/** Kept for import: parse a backup file. */
export function validateData(raw: unknown): AppData | null {
  return normalizeData(raw);
}

export type SaveState = { ok: boolean; at?: number; error?: string };
export type SyncState = {
  code: string | null;
  status: "off" | "syncing" | "ok" | "error" | "unavailable";
  at?: number;
  error?: string;
};

type Store = {
  data: AppData;
  ready: boolean;
  dispatch: (a: Action) => void;
  addEntry: (date: string, meal: Meal, food: Food, amount: Amount, grams: number | undefined, macros: LogEntry["macros"]) => void;
  save: SaveState;
  sync: SyncState;
  syncNow: () => Promise<void>;
  setSyncCode: (code: string | null) => void;
};

const Ctx = createContext<Store | null>(null);

function readDisk(): { data: AppData | null; corrupt: boolean } {
  const raw = localStorage.getItem(KEY);
  if (!raw) return { data: null, corrupt: false };
  try {
    const d = normalizeData(JSON.parse(raw));
    return { data: d, corrupt: !d };
  } catch {
    return { data: null, corrupt: true };
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, dispatch] = useReducer(reducer, undefined, emptyData);
  const [ready, setReady] = useState(false);
  const [save, setSave] = useState<SaveState>({ ok: true });
  const [sync, setSync] = useState<SyncState>({ code: null, status: "off" });
  const dataRef = useRef(data);
  dataRef.current = data;

  // ---- load ----
  useEffect(() => {
    try {
      const { data: disk, corrupt } = readDisk();
      if (corrupt) {
        // Never overwrite something we couldn't read — park it so it can be recovered.
        const raw = localStorage.getItem(KEY);
        if (raw) localStorage.setItem(`${KEY}:unreadable:${Date.now()}`, raw);
      }
      if (disk) dispatch({ type: "load", data: disk });
      const code = localStorage.getItem(SYNC_KEY);
      if (code) setSync({ code, status: "syncing" });
    } catch (e) {
      setSave({ ok: false, error: e instanceof Error ? e.message : "Storage unavailable" });
    }
    // Ask the browser not to evict our data (honored for home-screen apps / engaged sites).
    navigator.storage?.persist?.().catch(() => {});
    setReady(true);
  }, []);

  // ---- save: merge with whatever is on disk first, so a stale tab can't wipe newer entries ----
  useEffect(() => {
    if (!ready) return;
    try {
      let toWrite = data;
      const { data: disk } = readDisk();
      if (disk) {
        const merged = mergeData(data, disk);
        if (!sameData(merged, data)) {
          dispatch({ type: "load", data: merged });
          toWrite = merged;
        }
      }
      localStorage.setItem(KEY, JSON.stringify(toWrite));
      const check = localStorage.getItem(KEY);
      if (!check || check.length === 0) throw new Error("Write did not stick");
      setSave({ ok: true, at: Date.now() });
    } catch (e) {
      setSave({ ok: false, error: e instanceof Error ? e.message : "Couldn't save" });
    }
  }, [data, ready]);

  // ---- other tabs / coming back to the app ----
  useEffect(() => {
    if (!ready) return;
    const pull = () => {
      try {
        const { data: disk } = readDisk();
        if (disk) dispatch({ type: "merge", data: disk });
      } catch {
        /* ignore */
      }
    };
    const onStorage = (e: StorageEvent) => e.key === KEY && pull();
    const onVis = () => document.visibilityState === "visible" && pull();
    window.addEventListener("storage", onStorage);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [ready]);

  // ---- cloud sync ----
  const inFlight = useRef(false);
  const lastSynced = useRef<string>("");
  const codeRef = useRef<string | null>(null);
  codeRef.current = sync.code;

  const syncNow = useCallback(async () => {
    const code = codeRef.current;
    if (!code || inFlight.current) return;
    inFlight.current = true;
    setSync((s) => ({ ...s, status: "syncing" }));
    try {
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, data: dataRef.current }),
      });
      const j = await res.json().catch(() => ({}));
      if (res.status === 501) {
        setSync((s) => ({ ...s, status: "unavailable", error: j.error }));
        return;
      }
      if (!res.ok) throw new Error(j.error || `Sync failed (${res.status})`);
      const remote = normalizeData(j.data);
      if (remote) {
        dispatch({ type: "merge", data: remote });
        lastSynced.current = JSON.stringify(mergeData(dataRef.current, remote));
      }
      setSync((s) => ({ ...s, status: "ok", at: Date.now(), error: undefined }));
    } catch (e) {
      setSync((s) => ({ ...s, status: "error", error: e instanceof Error ? e.message : "Sync failed" }));
    } finally {
      inFlight.current = false;
    }
  }, []);

  // sync on start, shortly after every change, when the app comes back, and every 2 minutes
  useEffect(() => {
    if (!ready || !sync.code) return;
    if (JSON.stringify(data) === lastSynced.current) return;
    const t = setTimeout(syncNow, lastSynced.current ? 1500 : 0);
    return () => clearTimeout(t);
  }, [data, ready, sync.code, syncNow]);

  useEffect(() => {
    if (!ready || !sync.code) return;
    const onVis = () => document.visibilityState === "visible" && syncNow();
    document.addEventListener("visibilitychange", onVis);
    const iv = setInterval(syncNow, 120000);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      clearInterval(iv);
    };
  }, [ready, sync.code, syncNow]);

  const setSyncCode = useCallback((code: string | null) => {
    try {
      if (code) localStorage.setItem(SYNC_KEY, code);
      else localStorage.removeItem(SYNC_KEY);
    } catch {
      /* ignore */
    }
    lastSynced.current = "";
    setSync(code ? { code, status: "syncing" } : { code: null, status: "off" });
  }, []);

  const value = useMemo<Store>(
    () => ({
      data,
      ready,
      dispatch,
      save,
      sync,
      syncNow,
      setSyncCode,
      addEntry: (date, meal, food, amount, grams, macros) =>
        dispatch({
          type: "addEntry",
          entry: { id: uid(), date, meal, food, amount, grams, macros, createdAt: Date.now() },
        }),
    }),
    [data, ready, save, sync, syncNow, setSyncCode],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside provider");
  return s;
}

/** Most recently logged distinct foods with the amount used last time. */
export function recentFoods(entries: LogEntry[], limit = 25): { food: Food; amount: Amount }[] {
  const seen = new Set<string>();
  const out: { food: Food; amount: Amount }[] = [];
  const sorted = [...entries].sort((a, b) => b.createdAt - a.createdAt);
  for (const e of sorted) {
    if (seen.has(e.food.id)) continue;
    seen.add(e.food.id);
    out.push({ food: e.food, amount: e.amount });
    if (out.length >= limit) break;
  }
  return out;
}
