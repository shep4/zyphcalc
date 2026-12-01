"use client";

import { createContext, useContext, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import type { Amount, AppData, Food, LogEntry, Meal, Settings, WeighIn } from "./types";

const KEY = "zyphcalc:v1";

export const DEFAULT_SETTINGS: Settings = { kcal: 2450, protein: 210, fat: 70, carbs: null };

const EMPTY: AppData = { version: 1, entries: [], customFoods: [], weights: [], settings: DEFAULT_SETTINGS };

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

type Action =
  | { type: "load"; data: AppData }
  | { type: "addEntry"; entry: LogEntry }
  | { type: "updateEntry"; entry: LogEntry }
  | { type: "deleteEntry"; id: string }
  | { type: "copyMeal"; from: string; to: string; meal: Meal }
  | { type: "saveFood"; food: Food }
  | { type: "deleteFood"; id: string }
  | { type: "setWeight"; date: string; lb: number | null }
  | { type: "setSettings"; settings: Settings };

function reducer(s: AppData, a: Action): AppData {
  switch (a.type) {
    case "load":
      return a.data;
    case "addEntry":
      return { ...s, entries: [...s.entries, a.entry] };
    case "updateEntry":
      return { ...s, entries: s.entries.map((e) => (e.id === a.entry.id ? a.entry : e)) };
    case "deleteEntry":
      return { ...s, entries: s.entries.filter((e) => e.id !== a.id) };
    case "copyMeal": {
      const now = Date.now();
      const copies = s.entries
        .filter((e) => e.date === a.from && e.meal === a.meal)
        .map((e, i) => ({ ...e, id: uid(), date: a.to, createdAt: now + i }));
      return { ...s, entries: [...s.entries, ...copies] };
    }
    case "saveFood": {
      const exists = s.customFoods.some((f) => f.id === a.food.id);
      return {
        ...s,
        customFoods: exists ? s.customFoods.map((f) => (f.id === a.food.id ? a.food : f)) : [a.food, ...s.customFoods],
      };
    }
    case "deleteFood":
      return { ...s, customFoods: s.customFoods.filter((f) => f.id !== a.id) };
    case "setWeight": {
      const rest = s.weights.filter((w) => w.date !== a.date);
      const weights: WeighIn[] = a.lb == null ? rest : [...rest, { date: a.date, lb: a.lb }];
      weights.sort((x, y) => x.date.localeCompare(y.date));
      return { ...s, weights };
    }
    case "setSettings":
      return { ...s, settings: a.settings };
  }
}

export function validateData(raw: unknown): AppData | null {
  const d = raw as Partial<AppData> | null;
  if (!d || typeof d !== "object") return null;
  if (!Array.isArray(d.entries) || !Array.isArray(d.customFoods) || !Array.isArray(d.weights)) return null;
  return {
    version: 1,
    entries: d.entries,
    customFoods: d.customFoods,
    weights: d.weights,
    settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) },
  };
}

type Store = {
  data: AppData;
  ready: boolean;
  dispatch: (a: Action) => void;
  addEntry: (date: string, meal: Meal, food: Food, amount: Amount, grams: number | undefined, macros: LogEntry["macros"]) => void;
};

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, dispatch] = useReducer(reducer, EMPTY);
  const [ready, setReady] = useState(false);
  const first = useRef(true);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = validateData(JSON.parse(raw));
        if (parsed) dispatch({ type: "load", data: parsed });
      }
    } catch {
      /* storage unavailable — run in memory */
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (first.current) {
      first.current = false;
      return;
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      /* quota or private mode */
    }
  }, [data, ready]);

  const value = useMemo<Store>(
    () => ({
      data,
      ready,
      dispatch,
      addEntry: (date, meal, food, amount, grams, macros) =>
        dispatch({
          type: "addEntry",
          entry: { id: uid(), date, meal, food, amount, grams, macros, createdAt: Date.now() },
        }),
    }),
    [data, ready],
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
