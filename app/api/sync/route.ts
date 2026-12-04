import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { mergeData, normalizeData } from "@/lib/core/merge";
import { SCHEMA_VERSION } from "@/lib/core/types";

// Cloud copy of one user's log. Identity today = a private sync code (single user).
// When accounts arrive, `ownerKey()` becomes the authenticated user id — nothing else here changes.
// Storage: Upstash Redis (REST). Server-side merge means two devices syncing at once can't erase
// each other's entries. A restore point is kept for each day there were changes (14 days).

const MAX_BYTES = 3_000_000;
const RESTORE_DAYS = 14;

function redisEnv(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

async function redis(env: { url: string; token: string }, cmd: (string | number)[]) {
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

function ownerKey(code: string): string {
  return `zyphcalc:${createHash("sha256").update(code).digest("hex")}`;
}

const dayUTC = () => new Date().toISOString().slice(0, 10);

export async function POST(req: Request) {
  const env = redisEnv();
  if (!env) return NextResponse.json({ error: "Cloud storage isn't connected to this deployment yet." }, { status: 501 });

  // Old cached app versions don't send the schema header — make them refresh instead of
  // writing data shaped by older rules.
  const clientSchema = Number(req.headers.get("x-zyphcalc-schema") || 0);
  if (clientSchema < SCHEMA_VERSION) {
    return NextResponse.json({ error: "This copy of zyphcalc is out of date. Close and reopen the app to update." }, { status: 426 });
  }

  const text = await req.text();
  if (text.length > MAX_BYTES) return NextResponse.json({ error: "Data too large" }, { status: 413 });
  let body: { code?: unknown; data?: unknown; action?: unknown; day?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!/^zc-[a-z0-9]{20,64}$/.test(code)) return NextResponse.json({ error: "Invalid sync code" }, { status: 400 });
  const key = ownerKey(code);
  const action = typeof body.action === "string" ? body.action : "sync";

  try {
    if (action === "points") {
      const keys: string[] = (await redis(env, ["KEYS", `${key}:bak:*`])) || [];
      const points = keys.map((k) => k.slice(k.lastIndexOf(":") + 1)).sort().reverse();
      return NextResponse.json({ points });
    }
    if (action === "restore") {
      const day = typeof body.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.day) ? body.day : "";
      if (!day) return NextResponse.json({ error: "Bad day" }, { status: 400 });
      const raw = await redis(env, ["GET", `${key}:bak:${day}`]);
      return NextResponse.json({ data: raw ? normalizeData(JSON.parse(raw)) : null });
    }
    if (action === "delete") {
      const keys: string[] = (await redis(env, ["KEYS", `${key}:bak:*`])) || [];
      await redis(env, ["DEL", key, ...keys]);
      return NextResponse.json({ data: null, deleted: true });
    }

    const storedRaw = await redis(env, ["GET", key]);
    const stored = storedRaw ? normalizeData(JSON.parse(storedRaw)) : null;
    const incoming = body.data != null ? normalizeData(body.data) : null;
    if (body.data != null && !incoming) return NextResponse.json({ error: "Bad data" }, { status: 400 });

    let merged = stored;
    if (incoming) merged = stored ? mergeData(stored, incoming) : incoming;
    if (merged && (!stored || JSON.stringify(merged) !== JSON.stringify(stored))) {
      // keep the state from before today's first change as today's restore point
      if (storedRaw) await redis(env, ["SET", `${key}:bak:${dayUTC()}`, storedRaw, "EX", RESTORE_DAYS * 86400, "NX"]);
      await redis(env, ["SET", key, JSON.stringify(merged)]);
    }
    return NextResponse.json({ data: merged, savedAt: Date.now() });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Sync failed" }, { status: 502 });
  }
}
