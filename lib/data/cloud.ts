// Cloud copy + sync. Today: a private sync code (single user). Later: an authenticated account —
// only this module and the /api/sync route change; screens and calculations stay the same.
import type { AppData } from "../core/types";
import { normalizeData } from "../core/merge";
import { apiJson } from "./api";

export type CloudResult =
  | { ok: true; data: AppData | null }
  | { ok: false; status: number; error: string; unavailable?: boolean; updateRequired?: boolean };

async function call(body: Record<string, unknown>): Promise<CloudResult> {
  try {
    const r = await apiJson<{ data?: unknown; error?: string }>("/api/sync", { method: "POST", body: JSON.stringify(body) });
    if (r.status === 501) return { ok: false, status: 501, error: r.data.error || "Cloud storage not connected", unavailable: true };
    if (r.status === 426) return { ok: false, status: 426, error: r.data.error || "Update required", updateRequired: true };
    if (!r.ok) return { ok: false, status: r.status, error: r.data.error || `Sync failed (${r.status})` };
    return { ok: true, data: r.data.data == null ? null : normalizeData(r.data.data) };
  } catch (e) {
    return { ok: false, status: 0, error: e instanceof Error ? e.message : "Network error" };
  }
}

/** Push local data, get back the merged cloud copy. */
export const syncCloud = (code: string, data: AppData) => call({ code, data });
/** Restore points kept server-side (one per day, last 14 days). */
export const listRestorePoints = (code: string) =>
  apiJson<{ points?: string[]; error?: string }>("/api/sync", { method: "POST", body: JSON.stringify({ code, action: "points" }) });
export const fetchRestorePoint = (code: string, day: string) => call({ code, action: "restore", day });
/** Permanently delete the cloud copy and its restore points. */
export const deleteCloud = (code: string) => call({ code, action: "delete" });

export function newSyncCode(): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return "zc-" + Array.from(bytes, (b) => chars[b % chars.length]).join("");
}
