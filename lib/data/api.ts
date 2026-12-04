// One place that knows where the backend lives. On the web it's the same origin; a packaged
// iOS app (Capacitor) sets NEXT_PUBLIC_API_BASE to the deployed URL.
import { SCHEMA_VERSION } from "../core/types";

export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE || "").replace(/\/$/, "");

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export async function apiJson<T = unknown>(path: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: T }> {
  const res = await fetch(apiUrl(path), {
    ...init,
    headers: { "Content-Type": "application/json", "X-Zyphcalc-Schema": String(SCHEMA_VERSION), ...(init?.headers || {}) },
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, data };
}
