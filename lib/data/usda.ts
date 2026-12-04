// Client-side access to the USDA proxy (/api/search, /api/food) with a per-session cache, so repeat searches and
// re-opened foods are instant.
import type { SearchHit } from "../core/fdc";
import type { Food } from "../core/types";
import { apiUrl } from "./api";

export type SearchKind = "all" | "generic" | "branded";

const searchCache = new Map<string, { hits: SearchHit[]; total: number }>();
const foodCache = new Map<number, Food>();

export async function getFood(fdcId: number): Promise<Food> {
  const hit = foodCache.get(fdcId);
  if (hit) return hit;
  const res = await fetch(apiUrl(`/api/food/${fdcId}`));
  const j = await res.json();
  if (!res.ok) throw new Error(j.error || "Couldn't load that food");
  foodCache.set(fdcId, j.food);
  return j.food as Food;
}

export async function searchFoods(q: string, kind: SearchKind, page: number, signal?: AbortSignal) {
  const key = `${kind}|${page}|${q.toLowerCase()}`;
  const hit = searchCache.get(key);
  if (hit) return hit;
  const res = await fetch(apiUrl(`/api/search?q=${encodeURIComponent(q)}&type=${kind}&page=${page}`), { signal });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error || "Search failed");
  const out = { hits: j.hits as SearchHit[], total: (j.total as number) || 0 };
  searchCache.set(key, out);
  return out;
}
