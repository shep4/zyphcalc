// Device storage (browser localStorage today; a native key-value store in an iOS wrapper later).
import type { AppData } from "../core/types";
import { normalizeData } from "../core/merge";

export const DATA_KEY = "zyphcalc:v1"; // key name kept from v1 so existing data is found
export const SYNC_CODE_KEY = "zyphcalc:sync";
const SNAPSHOT_PREFIX = "zyphcalc:snapshot:";

export type DiskRead = { data: AppData | null; corrupt: boolean; raw: string | null };

export function readLocal(): DiskRead {
  const raw = localStorage.getItem(DATA_KEY);
  if (!raw) return { data: null, corrupt: false, raw };
  try {
    const d = normalizeData(JSON.parse(raw));
    return { data: d, corrupt: !d, raw };
  } catch {
    return { data: null, corrupt: true, raw };
  }
}

/** Never overwrite something we couldn't read — park it under a separate key for recovery. */
export function parkUnreadable(raw: string) {
  localStorage.setItem(`${DATA_KEY}:unreadable:${Date.now()}`, raw);
}

export function writeLocal(d: AppData) {
  const json = JSON.stringify(d);
  localStorage.setItem(DATA_KEY, json);
  if (localStorage.getItem(DATA_KEY)?.length !== json.length) throw new Error("Write did not stick");
}

/**
 * Keep one local snapshot per day for the last 3 days with data — a device-side safety net
 * independent of the cloud. Taken before the first change of each day.
 */
export function snapshotDaily(d: AppData, today: string) {
  const key = SNAPSHOT_PREFIX + today;
  if (localStorage.getItem(key)) return;
  if (d.entries.length === 0 && d.weights.length === 0) return;
  try {
    localStorage.setItem(key, JSON.stringify(d));
  } catch {
    return; // storage full — snapshots are best-effort
  }
  const keys = Object.keys(localStorage)
    .filter((k) => k.startsWith(SNAPSHOT_PREFIX))
    .sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - 3))) localStorage.removeItem(k);
}

export function listSnapshots(): { date: string; data: AppData | null }[] {
  return Object.keys(localStorage)
    .filter((k) => k.startsWith(SNAPSHOT_PREFIX))
    .sort()
    .reverse()
    .map((k) => {
      let data: AppData | null = null;
      try {
        data = normalizeData(JSON.parse(localStorage.getItem(k) || "null"));
      } catch {
        /* ignore */
      }
      return { date: k.slice(SNAPSHOT_PREFIX.length), data };
    });
}

export function getSyncCode(): string | null {
  return localStorage.getItem(SYNC_CODE_KEY);
}
export function setSyncCode(code: string | null) {
  if (code) localStorage.setItem(SYNC_CODE_KEY, code);
  else localStorage.removeItem(SYNC_CODE_KEY);
}

/** Remove everything zyphcalc keeps on this device. */
export function wipeLocal() {
  for (const k of Object.keys(localStorage)) if (k.startsWith("zyphcalc:")) localStorage.removeItem(k);
}
