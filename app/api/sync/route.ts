import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { mergeData, normalizeData } from "@/lib/merge";

// Cloud copy of the log, keyed by a private sync code. Storage: Upstash Redis (Vercel Marketplace).
// Server-side merge means two devices syncing at once can't erase each other's entries.

const MAX_BYTES = 3_000_000;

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

export async function POST(req: Request) {
  const env = redisEnv();
  if (!env) {
    return NextResponse.json({ error: "Cloud storage isn't connected to this deployment yet." }, { status: 501 });
  }

  const text = await req.text();
  if (text.length > MAX_BYTES) return NextResponse.json({ error: "Data too large" }, { status: 413 });
  let body: { code?: unknown; data?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!/^zc-[a-z0-9]{20,64}$/.test(code)) return NextResponse.json({ error: "Invalid sync code" }, { status: 400 });

  const key = `zyphcalc:${createHash("sha256").update(code).digest("hex")}`;

  try {
    const storedRaw = await redis(env, ["GET", key]);
    const stored = storedRaw ? normalizeData(JSON.parse(storedRaw)) : null;
    const incoming = body.data != null ? normalizeData(body.data) : null;
    if (body.data != null && !incoming) return NextResponse.json({ error: "Bad data" }, { status: 400 });

    let merged = stored;
    if (incoming) merged = stored ? mergeData(stored, incoming) : incoming;
    if (merged && (!stored || JSON.stringify(merged) !== JSON.stringify(stored))) {
      await redis(env, ["SET", key, JSON.stringify(merged)]);
    }
    return NextResponse.json({ data: merged, savedAt: Date.now() });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Sync failed" }, { status: 502 });
  }
}
