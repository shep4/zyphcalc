// Server-only helpers for calling USDA FoodData Central.
const BASE = process.env.FDC_BASE_URL || "https://api.nal.usda.gov/fdc/v1";

export function apiKey(): { key: string; demo: boolean } {
  const key = process.env.FDC_API_KEY?.trim();
  return key ? { key, demo: false } : { key: "DEMO_KEY", demo: true };
}

export class UsdaError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function handle(res: Response, demo: boolean) {
  if (res.ok) return res.json();
  if (res.status === 429 || res.status === 403) {
    throw new UsdaError(
      demo
        ? "USDA rate limit hit on the shared demo key. Add your free FDC_API_KEY in Vercel settings."
        : "USDA rate limit hit. Try again in a minute.",
      429,
    );
  }
  if (res.status === 404) throw new UsdaError("Food not found", 404);
  throw new UsdaError(`USDA error ${res.status}`, 502);
}

export async function fdcSearch(query: string, dataType: string[], pageSize: number, pageNumber = 1) {
  const { key, demo } = apiKey();
  const res = await fetch(`${BASE}/foods/search?api_key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, dataType, pageSize, pageNumber }),
    next: { revalidate: 86400 },
  });
  return handle(res, demo);
}

export async function fdcFood(fdcId: number) {
  const { key, demo } = apiKey();
  const res = await fetch(`${BASE}/food/${fdcId}?api_key=${encodeURIComponent(key)}`, {
    next: { revalidate: 604800 },
  });
  return handle(res, demo);
}
