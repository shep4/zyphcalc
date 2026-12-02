// Merge-safe data handling: normalizing stored data and combining two copies
// (two tabs, phone + laptop, cloud + device) without losing anything.
import type { AppData, Food, LogEntry, Settings, WeighIn } from "./types";

export const DEFAULT_SETTINGS: Settings = { kcal: 2450, protein: 210, fat: 70, carbs: null };

export function emptyData(): AppData {
  return { version: 1, entries: [], customFoods: [], weights: [], settings: { ...DEFAULT_SETTINGS }, deleted: {} };
}

const TOMBSTONE_TTL_MS = 180 * 86400000;

/** Logged entries only need the food's nutrition, not a batch's full ingredient list. */
export function stripFood(food: Food): Food {
  if (!food.ingredients) return food;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { ingredients, ...rest } = food;
  return rest;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

function okEntry(e: unknown): e is LogEntry {
  return (
    isObj(e) &&
    typeof e.id === "string" &&
    typeof e.date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
    isObj(e.food) &&
    isObj(e.macros) &&
    isObj(e.amount)
  );
}
function okFood(f: unknown): f is Food {
  return isObj(f) && typeof f.id === "string" && typeof f.name === "string";
}
function okWeight(w: unknown): w is WeighIn {
  return isObj(w) && typeof w.date === "string" && typeof w.lb === "number" && Number.isFinite(w.lb);
}

/** Accepts anything that looks like saved zyphcalc data and returns a clean copy, or null if it isn't. */
export function normalizeData(raw: unknown): AppData | null {
  if (!isObj(raw)) return null;
  if (!Array.isArray(raw.entries) || !Array.isArray(raw.customFoods) || !Array.isArray(raw.weights)) return null;
  const deleted: Record<string, number> = {};
  if (isObj(raw.deleted)) {
    for (const [k, v] of Object.entries(raw.deleted)) if (typeof v === "number") deleted[k] = v;
  }
  const entries = raw.entries.filter(okEntry).map((e) => ({
    ...e,
    createdAt: typeof e.createdAt === "number" ? e.createdAt : 0,
    food: stripFood(e.food),
  }));
  const settings = { ...DEFAULT_SETTINGS, ...(isObj(raw.settings) ? (raw.settings as Partial<Settings>) : {}) };
  return sortData({
    version: 1,
    entries,
    customFoods: raw.customFoods.filter(okFood),
    weights: raw.weights.filter(okWeight),
    settings,
    deleted,
  });
}

function ts(x: { updatedAt?: number; createdAt?: number }): number {
  return x.updatedAt ?? x.createdAt ?? 0;
}

function mergeBy<T extends { updatedAt?: number; createdAt?: number }>(
  a: T[],
  b: T[],
  key: (x: T) => string,
  prefix: string,
  deleted: Record<string, number>,
): T[] {
  const map = new Map<string, T>();
  for (const x of [...a, ...b]) {
    const k = key(x);
    const cur = map.get(k);
    if (!cur || ts(x) > ts(cur)) map.set(k, x);
  }
  return [...map.values()].filter((x) => {
    const tomb = deleted[prefix + key(x)];
    return tomb == null || ts(x) > tomb;
  });
}

function sortData(d: AppData): AppData {
  d.entries.sort((x, y) => x.createdAt - y.createdAt || x.id.localeCompare(y.id));
  d.customFoods.sort((x, y) => ts(y) - ts(x) || x.id.localeCompare(y.id));
  d.weights.sort((x, y) => x.date.localeCompare(y.date));
  return d;
}

/** Union of two copies. Newest version of each item wins; deletions win over older copies. */
export function mergeData(a: AppData, b: AppData, now = Date.now()): AppData {
  const deleted: Record<string, number> = {};
  for (const src of [a.deleted, b.deleted]) {
    for (const [k, v] of Object.entries(src || {})) {
      if (now - v > TOMBSTONE_TTL_MS) continue;
      deleted[k] = Math.max(deleted[k] ?? 0, v);
    }
  }
  const sortedDeleted: Record<string, number> = {};
  for (const k of Object.keys(deleted).sort()) sortedDeleted[k] = deleted[k];
  return sortData({
    version: 1,
    entries: mergeBy(a.entries, b.entries, (e) => e.id, "e:", deleted),
    customFoods: mergeBy(a.customFoods, b.customFoods, (f) => f.id, "f:", deleted),
    weights: mergeBy(a.weights, b.weights, (w) => w.date, "w:", deleted),
    settings: (b.settings.updatedAt ?? 0) > (a.settings.updatedAt ?? 0) ? b.settings : a.settings,
    deleted: sortedDeleted,
  });
}

export function sameData(a: AppData, b: AppData): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
