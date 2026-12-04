// Server-only Upstash Redis (REST) access + user identity.
import { createHash } from "node:crypto";

export type RedisEnv = { url: string; token: string };

export function redisEnv(): RedisEnv | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

export async function redis(env: RedisEnv, cmd: (string | number)[]) {
  const res = await fetch(env.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
    cache: "no-store",
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || `Storage error ${res.status}`);
  return j.result;
}

export const SYNC_CODE_RE = /^zc-[a-z0-9]{20,64}$/;

/**
 * Storage key for one user. Today the identity is a private sync code; with accounts this becomes
 * the authenticated user id. Every per-user key in Redis starts with this.
 */
export function ownerKey(code: string): string {
  return `zyphcalc:${createHash("sha256").update(code).digest("hex")}`;
}

/** Public, unguessable key for a stored profile photo. */
export const avatarKey = (id: string) => `zyphcalc:avatar:${id}`;

/**
 * Small fixed-window counter. Returns false once `limit` is passed for the window.
 * Used only on rare operations (first sync of a new code, photo uploads) so it adds no cost to normal syncs.
 */
export async function withinLimit(env: RedisEnv, bucket: string, limit: number, windowSeconds = 86400): Promise<boolean> {
  const key = `zyphcalc:rl:${bucket}`;
  const n: number = await redis(env, ["INCR", key]);
  if (n === 1) await redis(env, ["EXPIRE", key, windowSeconds]);
  return n <= limit;
}

export function clientHash(req: Request): string {
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
  return createHash("sha256").update(ip).digest("hex").slice(0, 24);
}
