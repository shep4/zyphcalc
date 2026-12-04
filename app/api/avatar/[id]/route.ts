import { avatarKey, redis, redisEnv } from "@/lib/server/redis";

// Serve a profile photo by its public id. Ids are random and change on every upload,
// so responses can be cached forever.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!/^[a-f0-9]{32}$/.test(id)) return new Response("Not found", { status: 404 });
  const env = redisEnv();
  if (!env) return new Response("Not configured", { status: 501 });
  try {
    const v: string | null = await redis(env, ["GET", avatarKey(id)]);
    if (!v) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
    const [type, b64] = v.split(";");
    return new Response(Buffer.from(b64, "base64"), {
      headers: { "Content-Type": `image/${type}`, "Cache-Control": "public, max-age=31536000, immutable" },
    });
  } catch {
    return new Response("Error", { status: 502 });
  }
}
