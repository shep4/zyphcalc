import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Which build is live right now — an open app compares this with the build it was loaded from. */
export function GET() {
  return NextResponse.json({ build: process.env.VERCEL_GIT_COMMIT_SHA || "dev" }, { headers: { "Cache-Control": "no-store" } });
}
