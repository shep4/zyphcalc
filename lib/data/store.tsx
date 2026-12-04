"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import type { Amount, AppData, Favorite, Food, LogEntry, Meal, Profile, Settings } from "../core/types";
import { DEFAULT_SETTINGS, emptyData, mergeData, normalizeData, restoreMissing, sameData, stripFood } from "../core/merge";
import { localDateStr } from "../core/nutrition";
import { getSyncCode, parkUnreadable, readLocal, setSyncCode as storeSyncCode, snapshotDaily, wipeLocal, writeLocal } from "./localStore";
import { deleteCloud, syncCloud } from "./cloud";
import { processImage, readLocalAvatar, removeAvatarRemote, uploadAvatar, writeLocalAvatar } from "./avatar";

export { DEFAULT_SETTINGS };

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export type Action =
  | { type: "load"; data: AppData }
  | { type: "merge"; data: AppData }
  | { type: "addEntry"; entry: LogEntry }
  | { type: "updateEntry"; entry: LogEntry }
  | { type: "deleteEntry"; id: string }
  | { type: "copyMeal"; from: string; to: string; meal: Meal }
  | { type: "saveFood"; food: Food }
  | { type: "deleteFood"; id: string }
  | { type: "setWeight"; date: string; lb: number | null }
  | { type: "setSettings"; settings: Partial<Settings> }
  | { type: "setProfile"; profile: Partial<Profile> }
  | { type: "toggleFavorite"; fav: Favorite }
  | { type: "setFavorite"; fav: Favorite }
  | { type: "addWater"; date: string; oz: number }
  | { type: "setWater"; date: string; oz: number };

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
      return { ...s, entries: [...s.entries, { source: "manual", ...a.entry, food: stripFood(a.entry.food), updatedAt: now }] };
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
      return {
        ...s,
        customFoods: s.customFoods.filter((f) => f.id !== a.id),
        favorites: s.favorites.filter((f) => f.id !== a.id),
        deleted: { ...s.deleted, [`f:${a.id}`]: now, ...(s.favorites.some((f) => f.id === a.id) ? { [`fav:${a.id}`]: now } : {}) },
      };
    case "setWeight": {
      const rest = s.weights.filter((w) => w.date !== a.date);
      if (a.lb == null) return { ...s, weights: rest, deleted: { ...s.deleted, [`w:${a.date}`]: now } };
      const weights = [...rest, { date: a.date, lb: a.lb, updatedAt: now, source: "manual" as const }].sort((x, y) =>
        x.date.localeCompare(y.date),
      );
      return { ...s, weights };
    }
    case "setSettings":
      return { ...s, settings: { ...s.settings, ...a.settings, updatedAt: now } };
    case "setProfile":
      return { ...s, profile: { ...s.profile, ...a.profile, createdAt: s.profile.createdAt ?? now, updatedAt: now } };
    case "toggleFavorite": {
      const exists = s.favorites.some((f) => f.id === a.fav.id);
      if (exists)
        return { ...s, favorites: s.favorites.filter((f) => f.id !== a.fav.id), deleted: { ...s.deleted, [`fav:${a.fav.id}`]: now } };
      return { ...s, favorites: [{ ...a.fav, food: stripFood(a.fav.food), updatedAt: now }, ...s.favorites] };
    }
    case "setFavorite":
      return {
        ...s,
        favorites: s.favorites.map((f) => (f.id === a.fav.id ? { ...a.fav, food: stripFood(a.fav.food), updatedAt: now } : f)),
      };
    case "addWater":
    case "setWater": {
      const cur = s.water.find((w) => w.date === a.date)?.oz ?? 0;
      const oz = Math.max(0, Math.round((a.type === "addWater" ? cur + a.oz : a.oz) * 10) / 10);
      const rest = s.water.filter((w) => w.date !== a.date);
      return { ...s, water: [...rest, { date: a.date, oz, updatedAt: now }].sort((x, y) => x.date.localeCompare(y.date)) };
    }
  }
}

/** Kept for import: parse a backup file (any schema version). */
export function validateData(raw: unknown): AppData | null {
  return normalizeData(raw);
}

export type SaveState = { ok: boolean; at?: number; error?: string };
export type SyncState = {
  code: string | null;
  status: "off" | "syncing" | "ok" | "error" | "unavailable" | "update";
  at?: number;
  error?: string;
};

type Store = {
  data: AppData;
  ready: boolean;
  dispatch: (a: Action) => void;
  addEntry: (
    date: string,
    meal: Meal,
    food: Food,
    amount: Amount,
    grams: number | undefined,
    macros: LogEntry["macros"],
    extra?: { ml?: number; est?: string },
  ) => string;
  save: SaveState;
  sync: SyncState;
  syncNow: () => Promise<void>;
  setSyncCode: (code: string | null) => void;
  restoreFrom: (backup: AppData) => number;
  deleteEverything: (alsoCloud: boolean) => Promise<{ ok: boolean; error?: string }>;
  /** Photo to show: local copy when it matches (or isn't uploaded yet), else the server copy id. */
  photo: { dataUrl?: string; id?: string | null; pending: boolean };
  setPhoto: (file: File) => Promise<{ ok: boolean; message: string }>;
  removePhoto: () => Promise<void>;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, dispatch] = useReducer(reducer, undefined, emptyData);
  const [ready, setReady] = useState(false);
  const [save, setSave] = useState<SaveState>({ ok: true });
  const [sync, setSync] = useState<SyncState>({ code: null, status: "off" });
  const dataRef = useRef(data);
  dataRef.current = data;
  const wiping = useRef(false);

  // ---- load (any schema version is migrated by normalizeData) ----
  useEffect(() => {
    try {
      const { data: disk, corrupt, raw } = readLocal();
      if (corrupt && raw) parkUnreadable(raw);
      if (disk) dispatch({ type: "load", data: disk });
      const code = getSyncCode();
      if (code) setSync({ code, status: "syncing" });
    } catch (e) {
      setSave({ ok: false, error: e instanceof Error ? e.message : "Storage unavailable" });
    }
    navigator.storage?.persist?.().catch(() => {});
    setReady(true);
  }, []);

  // ---- save: merge with disk first so a stale tab can't wipe newer entries ----
  useEffect(() => {
    if (!ready || wiping.current) return;
    try {
      let toWrite = data;
      const { data: disk } = readLocal();
      if (disk) {
        snapshotDaily(disk, localDateStr());
        const merged = mergeData(data, disk);
        if (!sameData(merged, data)) {
          dispatch({ type: "load", data: merged });
          toWrite = merged;
        }
      }
      writeLocal(toWrite);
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
        const { data: disk } = readLocal();
        if (disk) dispatch({ type: "merge", data: disk });
      } catch {
        /* ignore */
      }
    };
    const onStorage = (e: StorageEvent) => e.key?.startsWith("zyphcalc:v1") && pull();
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
    if (!code || inFlight.current || wiping.current) return;
    inFlight.current = true;
    setSync((s) => ({ ...s, status: "syncing" }));
    try {
      const r = await syncCloud(code, dataRef.current);
      if (!r.ok) {
        setSync((s) => ({
          ...s,
          status: r.unavailable ? "unavailable" : r.updateRequired ? "update" : "error",
          error: r.error,
        }));
        return;
      }
      if (r.data) {
        dispatch({ type: "merge", data: r.data });
        lastSynced.current = JSON.stringify(mergeData(dataRef.current, r.data));
      }
      setSync((s) => ({ ...s, status: "ok", at: Date.now(), error: undefined }));
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    if (!ready || !sync.code) return;
    if (JSON.stringify(data) === lastSynced.current) return;
    const t = setTimeout(syncNow, lastSynced.current ? 1500 : 0);
    return () => clearTimeout(t);
  }, [data, ready, sync.code, syncNow]);

  useEffect(() => {
    if (!ready || !sync.code) return;
    const onVis = () => document.visibilityState === "visible" && syncNow();
    const onOnline = () => syncNow(); // back from offline: push what was logged meanwhile
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("online", onOnline);
    const iv = setInterval(syncNow, 120000);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("online", onOnline);
      clearInterval(iv);
    };
  }, [ready, sync.code, syncNow]);

  const setSyncCode = useCallback((code: string | null) => {
    try {
      storeSyncCode(code);
    } catch {
      /* ignore */
    }
    lastSynced.current = "";
    setSync(code ? { code, status: "syncing" } : { code: null, status: "off" });
  }, []);

  const restoreFrom = useCallback((backup: AppData) => {
    const r = restoreMissing(dataRef.current, backup);
    if (r.restored) dispatch({ type: "load", data: r.data });
    return r.restored;
  }, []);

  const deleteEverything = useCallback(async (alsoCloud: boolean) => {
    const code = codeRef.current;
    if (alsoCloud && code) {
      const r = await deleteCloud(code);
      if (!r.ok) return { ok: false, error: r.error };
    }
    wiping.current = true;
    try {
      wipeLocal();
    } catch {
      /* ignore */
    }
    lastSynced.current = "";
    setSync({ code: null, status: "off" });
    setLocalPhoto(null);
    dispatch({ type: "load", data: emptyData() });
    setTimeout(() => {
      wiping.current = false;
    }, 0);
    return { ok: true };
  }, []);

  // ---- profile photo ----
  const [localPhoto, setLocalPhoto] = useState(() => (typeof window === "undefined" ? null : readLocalAvatar()));
  const uploading = useRef(false);

  const pushPhoto = useCallback(async () => {
    const code = codeRef.current;
    const lp = readLocalAvatar();
    if (!code || !lp || !lp.pending || uploading.current) return;
    uploading.current = true;
    try {
      const r = await uploadAvatar(code, lp.dataUrl);
      if (r.ok) {
        const next = { id: r.id, dataUrl: lp.dataUrl, pending: false };
        writeLocalAvatar(next);
        setLocalPhoto(next);
        dispatch({ type: "setProfile", profile: { avatarId: r.id } });
      }
    } finally {
      uploading.current = false;
    }
  }, []);

  // upload a photo chosen while offline / before sync was turned on
  useEffect(() => {
    if (ready && sync.code && sync.status === "ok" && localPhoto?.pending) pushPhoto();
  }, [ready, sync.code, sync.status, localPhoto, pushPhoto]);

  const setPhoto = useCallback(
    async (file: File) => {
      let dataUrl: string;
      try {
        dataUrl = await processImage(file);
      } catch (e) {
        return { ok: false, message: e instanceof Error ? e.message : "Couldn't read that image" };
      }
      const lp = { id: null, dataUrl, pending: true };
      writeLocalAvatar(lp);
      setLocalPhoto(lp);
      if (!codeRef.current) {
        dispatch({ type: "setProfile", profile: { avatarId: null } });
        return { ok: true, message: "Photo saved on this device — turn on sync to store it in the cloud" };
      }
      await pushPhoto();
      const after = readLocalAvatar();
      return after && !after.pending
        ? { ok: true, message: "Profile photo saved" }
        : { ok: true, message: "Photo saved here — it'll upload on the next sync" };
    },
    [pushPhoto],
  );

  const removePhoto = useCallback(async () => {
    writeLocalAvatar(null);
    setLocalPhoto(null);
    dispatch({ type: "setProfile", profile: { avatarId: null } });
    if (codeRef.current) await removeAvatarRemote(codeRef.current);
  }, []);

  const serverId = data.profile.avatarId ?? null;
  const photo =
    localPhoto && (localPhoto.pending || localPhoto.id === serverId)
      ? { dataUrl: localPhoto.dataUrl, id: localPhoto.id, pending: localPhoto.pending }
      : { id: serverId, pending: false };

  const value = useMemo<Store>(
    () => ({
      data,
      ready,
      dispatch,
      save,
      sync,
      syncNow,
      setSyncCode,
      restoreFrom,
      deleteEverything,
      photo,
      setPhoto,
      removePhoto,
      addEntry: (date, meal, food, amount, grams, macros, extra) => {
        const id = uid();
        dispatch({
          type: "addEntry",
          entry: { id, date, meal, food, amount, grams, ml: extra?.ml, est: extra?.est, macros, createdAt: Date.now() },
        });
        return id;
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, ready, save, sync, syncNow, setSyncCode, restoreFrom, deleteEverything, photo.dataUrl, photo.id, photo.pending, setPhoto, removePhoto],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside provider");
  return s;
}

/** Most recently logged distinct foods with the amount used last time. */
export function recentFoods(entries: LogEntry[], limit = 25): { food: Food; amount: Amount; meal: Meal }[] {
  const seen = new Set<string>();
  const out: { food: Food; amount: Amount; meal: Meal }[] = [];
  const sorted = [...entries].sort((a, b) => b.createdAt - a.createdAt);
  for (const e of sorted) {
    if (seen.has(e.food.id)) continue;
    seen.add(e.food.id);
    out.push({ food: e.food, amount: e.amount, meal: e.meal });
    if (out.length >= limit) break;
  }
  return out;
}
