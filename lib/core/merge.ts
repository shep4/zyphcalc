// Merge-safe data handling: normalizing stored data and combining two copies
// (two tabs, phone + laptop, cloud + device) without losing anything.
import type { AppData, Favorite, Food, LogEntry, Profile, Settings, WaterDay, WeighIn } from "./types";

/** Starting targets for a brand-new profile (editable in onboarding / Targets). Nothing personal lives here. */
export const DEFAULT_SETTINGS: Settings = { kcal: 2000, protein: 150, fat: 65, carbs: null, fiber: 30, water: 96, goalWeight: null, startWeight: null };

/**
 * What schema-1 data implicitly used as its targets. Migration writes these into the
 * data itself, so changing DEFAULT_SETTINGS can never silently change an existing user's targets.
 */
export const V1_IMPLICIT_SETTINGS: Settings = { kcal: 2450, protein: 210, fat: 70, carbs: null, fiber: 35, water: 100, goalWeight: null, startWeight: null };

export const DEFAULT_PROFILE: Profile = { name: "", weightUnit: "lb", waterUnit: "oz", onboarded: false };

export function emptyData(): AppData {
  return {
    version: 2,
    profile: { ...DEFAULT_PROFILE },
    entries: [],
    customFoods: [],
    weights: [],
    settings: { ...DEFAULT_SETTINGS },
    favorites: [],
    water: [],
    deleted: {},
  };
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
function okFav(f: unknown): f is Favorite {
  return isObj(f) && typeof f.id === "string" && okFood(f.food) && isObj(f.amount);
}
function okWater(w: unknown): w is WaterDay {
  return isObj(w) && typeof w.date === "string" && typeof w.oz === "number" && Number.isFinite(w.oz) && w.oz >= 0;
}

/**
 * Accepts anything that looks like saved zyphcalc data (any schema version) and returns a clean,
 * current-version copy — or null if it isn't zyphcalc data. This is the single migration path:
 * device storage, cloud copies and imported backups all go through it.
 */
export function normalizeData(raw: unknown): AppData | null {
  if (!isObj(raw)) return null;
  if (!Array.isArray(raw.entries) || !Array.isArray(raw.customFoods) || !Array.isArray(raw.weights)) return null;
  const fromVersion = typeof raw.version === "number" ? raw.version : 1;

  const deleted: Record<string, number> = {};
  if (isObj(raw.deleted)) {
    for (const [k, v] of Object.entries(raw.deleted)) if (typeof v === "number") deleted[k] = v;
  }
  const entries = raw.entries.filter(okEntry).map((e) => ({
    ...e,
    createdAt: typeof e.createdAt === "number" ? e.createdAt : 0,
    food: stripFood(e.food),
  }));
  const rawSettings = isObj(raw.settings) ? (raw.settings as Partial<Settings>) : {};
  const rawProfile = isObj(raw.profile) ? (raw.profile as Partial<Profile>) : {};

  let settings: Settings;
  let profile: Profile;
  if (fromVersion < 2) {
    // v1 → v2: freeze the targets this user was actually seeing; an existing user is already onboarded.
    settings = { ...V1_IMPLICIT_SETTINGS, ...rawSettings, updatedAt: rawSettings.updatedAt ?? 1 };
    profile = { ...DEFAULT_PROFILE, onboarded: true, updatedAt: 1 }; // beats a blank new-device profile (0)
  } else {
    settings = { ...DEFAULT_SETTINGS, ...rawSettings };
    profile = { ...DEFAULT_PROFILE, ...rawProfile };
  }

  return sortData({
    version: 2,
    profile,
    entries,
    customFoods: raw.customFoods.filter(okFood),
    weights: raw.weights.filter(okWeight),
    settings,
    favorites: Array.isArray(raw.favorites) ? raw.favorites.filter(okFav).map((f) => ({ ...f, food: stripFood(f.food) })) : [],
    water: Array.isArray(raw.water) ? raw.water.filter(okWater) : [],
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
  d.favorites.sort((x, y) => ts(y) - ts(x) || x.id.localeCompare(y.id));
  d.water.sort((x, y) => x.date.localeCompare(y.date));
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
    version: 2,
    profile: (b.profile?.updatedAt ?? 0) > (a.profile?.updatedAt ?? 0) ? b.profile : a.profile,
    entries: mergeBy(a.entries, b.entries, (e) => e.id, "e:", deleted),
    customFoods: mergeBy(a.customFoods, b.customFoods, (f) => f.id, "f:", deleted),
    weights: mergeBy(a.weights, b.weights, (w) => w.date, "w:", deleted),
    favorites: mergeBy(a.favorites ?? [], b.favorites ?? [], (f) => f.id, "fav:", deleted),
    water: mergeBy(a.water ?? [], b.water ?? [], (w) => w.date, "water:", deleted),
    settings: (b.settings.updatedAt ?? 0) > (a.settings.updatedAt ?? 0) ? b.settings : a.settings,
    deleted: sortedDeleted,
  });
}

export function sameData(a: AppData, b: AppData): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Restore from a backup without clobbering anything newer: items in the backup that are missing
 * now (deleted or lost) come back; items that exist now are left as they are.
 */
export function restoreMissing(current: AppData, backup: AppData, now = Date.now()): { data: AppData; restored: number } {
  const deleted = { ...current.deleted };
  let restored = 0;
  const bring = <T extends { updatedAt?: number }>(cur: T[], bak: T[], key: (x: T) => string, prefix: string): T[] => {
    const have = new Set(cur.map(key));
    const back = bak
      .filter((x) => !have.has(key(x)))
      .map((x) => {
        delete deleted[prefix + key(x)];
        restored++;
        return { ...x, updatedAt: now };
      });
    return [...cur, ...back];
  };
  const data = sortData({
    ...current,
    entries: bring(current.entries, backup.entries, (e) => e.id, "e:"),
    customFoods: bring(current.customFoods, backup.customFoods, (f) => f.id, "f:"),
    weights: bring(current.weights, backup.weights, (w) => w.date, "w:"),
    favorites: bring(current.favorites, backup.favorites, (f) => f.id, "fav:"),
    water: bring(current.water, backup.water, (w) => w.date, "water:"),
    deleted,
  });
  return { data, restored };
}
