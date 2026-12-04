import { NextResponse } from "next/server";
import { normalizeFood } from "@/lib/core/fdc";
import { fdcFood, UsdaError } from "@/lib/server/usda";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const fdcId = Number(id);
  if (!Number.isInteger(fdcId) || fdcId <= 0) {
    return NextResponse.json({ error: "Bad id" }, { status: 400 });
  }
  try {
    const raw = await fdcFood(fdcId);
    const food = normalizeFood(raw);
    if (!food) return NextResponse.json({ error: "USDA has no nutrient data for this food" }, { status: 422 });
    return NextResponse.json({ food });
  } catch (e) {
    const status = e instanceof UsdaError ? e.status : 500;
    const message = e instanceof Error ? e.message : "Lookup failed";
    return NextResponse.json({ error: message }, { status });
  }
}
