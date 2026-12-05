import { NextResponse } from "next/server";
import { BRANDED_TYPES, GENERIC_TYPES, searchHit, type SearchHit, rankHits } from "@/lib/core/fdc";
import { apiKey, fdcSearch, UsdaError } from "@/lib/server/usda";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

function hits(json: Any): SearchHit[] {
  const foods: Any[] = Array.isArray(json?.foods) ? json.foods : [];
  return foods.map(searchHit).filter((h): h is SearchHit => !!h);
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") || "").trim().slice(0, 120);
  const type = url.searchParams.get("type") || "all";
  const page = Math.max(1, Math.min(50, Number(url.searchParams.get("page")) || 1));
  if (q.length < 2) return NextResponse.json({ hits: [], total: 0 });

  const isUpc = /^\d{8,14}$/.test(q);

  try {
    let results: SearchHit[] = [];
    let total = 0;
    if (isUpc || type === "branded") {
      const j = await fdcSearch(q, BRANDED_TYPES, 25, page);
      // a barcode is an exact lookup; a typed search is re-ordered so product names made of the typed words lead
      results = isUpc ? hits(j) : rankHits(q, hits(j));
      total = j?.totalHits ?? results.length;
    } else if (type === "generic") {
      const j = await fdcSearch(q, GENERIC_TYPES, 25, page);
      results = rankHits(q, hits(j));
      total = j?.totalHits ?? results.length;
    } else {
      // "all": whole foods first, then branded — otherwise brands bury plain "chicken breast"
      const [g, b] = await Promise.all([
        fdcSearch(q, GENERIC_TYPES, 25, page),
        fdcSearch(q, BRANDED_TYPES, 20, page),
      ]);
      // whole foods are re-ordered so the plain food leads (USDA often puts a derived product first)
      results = [...rankHits(q, hits(g)), ...hits(b)];
      total = (g?.totalHits ?? 0) + (b?.totalHits ?? 0);
    }
    return NextResponse.json({ hits: results, total, demoKey: apiKey().demo });
  } catch (e) {
    const status = e instanceof UsdaError ? e.status : 500;
    const message = e instanceof Error ? e.message : "Search failed";
    return NextResponse.json({ error: message, hits: [], total: 0 }, { status });
  }
}
