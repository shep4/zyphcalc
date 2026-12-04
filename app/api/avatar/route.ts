import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { SCHEMA_VERSION } from "@/lib/core/types";
import { avatarKey, ownerKey, redis, redisEnv, SYNC_CODE_RE, withinLimit } from "@/lib/server/redis";

// Upload / remove the profile photo for one user. The image is stored under a random public id
// (served by /api/avatar/[id]); the user's own key remembers which id is theirs so the old photo
// is removed on change and everything is removed on account deletion.

const MAX_BASE64 = 900_000; // ~660 KB image; the app sends ~40–120 KB

export async function POST(req: Request) {
  const env = redisEnv();
  if (!env) return NextResponse.json({ error: "Cloud storage isn't connected yet." }, { status: 501 });
  if (Number(req.headers.get("x-zyphcalc-schema") || 0) < SCHEMA_VERSION)
    return NextResponse.json({ error: "Update the app to change your photo." }, { status: 426 });

  let body: { code?: unknown; image?: unknown; remove?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (!SYNC_CODE_RE.test(code)) return NextResponse.json({ error: "Invalid sync code" }, { status: 400 });
  const userKey = `${ownerKey(code)}:avatar`;

  try {
    const oldId: string | null = await redis(env, ["GET", userKey]);
    if (body.remove === true) {
      await redis(env, ["DEL", userKey, ...(oldId ? [avatarKey(oldId)] : [])]);
      return NextResponse.json({ id: null });
    }
    const image = typeof body.image === "string" ? body.image : "";
    const m = image.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return NextResponse.json({ error: "Send a JPEG, PNG or WebP image" }, { status: 400 });
    if (m[2].length > MAX_BASE64) return NextResponse.json({ error: "Image too large" }, { status: 413 });

    // photos can only be attached to a code that already has a cloud copy, and not endlessly
    if (!(await redis(env, ["EXISTS", ownerKey(code)]))) return NextResponse.json({ error: "Sync this device first" }, { status: 409 });
    if (!(await withinLimit(env, `avatar:${ownerKey(code).slice(-24)}`, 30))) return NextResponse.json({ error: "Too many photo changes today" }, { status: 429 });

    const id = randomBytes(16).toString("hex");
    await redis(env, ["SET", avatarKey(id), `${m[1]};${m[2]}`]);
    await redis(env, ["SET", userKey, id]);
    if (oldId && oldId !== id) await redis(env, ["DEL", avatarKey(oldId)]);
    return NextResponse.json({ id });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Upload failed" }, { status: 502 });
  }
}
