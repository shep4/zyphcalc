import { NextResponse } from "next/server";
import { mergeData, normalizeData } from "@/lib/core/merge";
import { SCHEMA_VERSION } from "@/lib/core/types";
import { avatarKey, clientHash, ownerKey, redis, redisEnv, SYNC_CODE_RE, withinLimit } from "@/lib/server/redis";

// Cloud copy of one user's log. Identity today = a private sync code (single user).
// When accounts arrive, ownerKey() takes the authenticated user id — nothing else here changes.
// Server-side merge means two devices syncing at once can't erase each other's entries.
// A restore point is kept for each day there were changes (14 days).

const MAX_BYTES = 3_000_000;
const RESTORE_DAYS = 14;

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
  if (!SYNC_CODE_RE.test(code)) return NextResponse.json({ error: "Invalid sync code" }, { status: 400 });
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
      const avatarId: string | null = await redis(env, ["GET", `${key}:avatar`]);
      await redis(env, ["DEL", key, `${key}:avatar`, ...keys, ...(avatarId ? [avatarKey(avatarId)] : [])]);
      return NextResponse.json({ data: null, deleted: true });
    }

    const storedRaw = await redis(env, ["GET", key]);
    const stored = storedRaw ? normalizeData(JSON.parse(storedRaw)) : null;
    const incoming = body.data != null ? normalizeData(body.data) : null;
    if (body.data != null && !incoming) return NextResponse.json({ error: "Bad data" }, { status: 400 });

    // A code nobody has used before creates a new cloud copy — cap how many one network can create per day,
    // so the free storage can't be filled by someone scripting random codes.
    if (!stored && incoming && !(await withinLimit(env, `new:${clientHash(req)}`, 20))) {
      return NextResponse.json({ error: "Too many new sync codes from this network today. Try again tomorrow." }, { status: 429 });
    }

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
