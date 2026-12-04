// Optional AI assistant ("bring your own key"). The key is kept in this device's storage only — it is not part of the
// synced document or the backup file — and requests go straight from this device to the AI provider, never through
// the zyphcalc server. Today the only provider is Anthropic (Claude); `provider` is stored so others can be added.
import type { MealItem, MealParse, WeightSource } from "../core/mealtext";

export const AI_KEY = "zyphcalc:ai";
const AI_BASE = (process.env.NEXT_PUBLIC_AI_BASE || "https://api.anthropic.com").replace(/\/$/, "");

export const AI_MODELS = [
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", hint: "recommended" },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", hint: "cheapest" },
  { id: "claude-opus-5-5", label: "Claude Opus 5.5", hint: "most capable" },
] as const;
export const DEFAULT_MODEL = AI_MODELS[0].id;

export type AiConfig = { provider: "anthropic"; key: string; model: string };

export function loadAi(): AiConfig | null {
  try {
    const raw = localStorage.getItem(AI_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw);
    if (typeof j?.key !== "string" || !j.key) return null;
    return { provider: "anthropic", key: j.key, model: typeof j.model === "string" && j.model ? j.model : DEFAULT_MODEL };
  } catch {
    return null;
  }
}
export function saveAi(cfg: AiConfig | null) {
  if (cfg) localStorage.setItem(AI_KEY, JSON.stringify(cfg));
  else localStorage.removeItem(AI_KEY);
}
/** "sk-ant-…1a2b" — enough to recognise a key without showing it. */
export const maskKey = (k: string) => (k.length > 12 ? `${k.slice(0, 7)}…${k.slice(-4)}` : "…");
/** Claude API keys start with sk-ant-. This only catches paste mistakes; the real check is the test request. */
export const looksLikeKey = (k: string) => /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(k.trim());

export class AiError extends Error {
  constructor(
    message: string,
    public kind: "key" | "billing" | "rate" | "offline" | "bad-response" | "other",
  ) {
    super(message);
  }
}

type Block = { type: "text"; text: string } | { type: "image"; source: { type: "base64"; media_type: string; data: string } };

async function callClaude(cfg: AiConfig, system: string, content: Block[], maxTokens: number): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${AI_BASE}/v1/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": cfg.key,
        "anthropic-version": "2023-06-01",
        // the key belongs to the person using this device, so calling from the browser is the intended set-up
        "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({ model: cfg.model, max_tokens: maxTokens, system, messages: [{ role: "user", content }] }),
    });
  } catch {
    throw new AiError(typeof navigator !== "undefined" && !navigator.onLine ? "You're offline — the assistant needs a connection." : "Couldn't reach Claude. Check your connection and try again.", "offline");
  }
  const j = await res.json().catch(() => null);
  if (!res.ok) {
    const msg: string = j?.error?.message || `Claude returned an error (${res.status}).`;
    if (res.status === 401 || res.status === 403) throw new AiError("Claude rejected this API key. Check it in Targets → AI assistant.", "key");
    if (/credit|billing|balance/i.test(msg)) throw new AiError("Your Claude API account has no credit left. Add credit in the Claude Console.", "billing");
    if (res.status === 429 || res.status === 529) throw new AiError("Claude is busy or rate-limited right now. Try again in a moment.", "rate");
    if (res.status === 404 && /model/i.test(msg)) throw new AiError("This key can't use the selected model. Pick another model in Targets → AI assistant.", "other");
    throw new AiError(msg, "other");
  }
  const text = Array.isArray(j?.content)
    ? j.content
        .filter((b: { type?: string }) => b?.type === "text")
        .map((b: { text?: string }) => b.text || "")
        .join("\n")
    : "";
  if (!text.trim()) throw new AiError("Claude sent back an empty answer. Try again.", "bad-response");
  return text;
}

/** A one-token request that proves the key works. */
export async function testAi(cfg: AiConfig): Promise<void> {
  await callClaude(cfg, "Reply with the single word OK.", [{ type: "text", text: "ping" }], 16);
}

const SYSTEM = `You turn a description and/or photo of food into items for a nutrition log. The app looks the nutrition up in the USDA database itself, so your job is to identify each food and its weight — not to calculate calories.

Rules:
- One item per distinct food the person will eat.
- "name": short, the way the person would say it (e.g. "Beef tenderloin").
- "usda_query": a plain search phrase for USDA FoodData Central that names the food and, if known, its state (e.g. "beef tenderloin steak raw", "rice white jasmine cooked", "vegetables mixed frozen"). No brand names unless the food is a branded product.
- "grams": the TOTAL weight of that food in grams, before any sharing. Convert oz, lb and kg.
- "weight_source": "stated" if the person gave the weight in words; "scale" if you read it off a scale display in the photo; "label" if you read it off packaging; "estimated" if you are judging the amount by eye; "missing" if you cannot tell (then "grams" is null).
- A weight the person states always wins over what the photo suggests. Never present a visual guess as stated.
- "prep": "raw", "cooked" or null, from what the person says or what is clearly visible.
- "per100g_estimate": only for mixed or restaurant dishes that USDA is unlikely to have as one entry: your best estimate of kcal, protein, carbs and fat per 100 g. Otherwise omit it.
- "split": the number of people the food is shared equally between (1 if the person eats all of it). "Splitting it with my girlfriend", "divide by 2", "I'm having half" all mean 2.
- "note": one short sentence only if something needs the person's attention (e.g. a weight you could not read).
- If the photo shows no food, return an empty "items" list and say so in "note".

Answer with ONLY a JSON object, no code fences, in this exact shape:
{"items":[{"name":"","usda_query":"","grams":0,"weight_source":"stated","prep":null}],"split":1,"note":""}`;

const SOURCES: WeightSource[] = ["stated", "scale", "label", "estimated", "missing"];
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Tolerant reader for the model's JSON: takes the outermost {...}, checks every field, drops what doesn't fit. */
export function readMealJson(text: string): MealParse {
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b <= a) throw new AiError("Claude's answer wasn't in the expected format. Try again.", "bad-response");
  let j: { items?: unknown; split?: unknown; note?: unknown };
  try {
    j = JSON.parse(text.slice(a, b + 1));
  } catch {
    throw new AiError("Claude's answer wasn't in the expected format. Try again.", "bad-response");
  }
  const items: MealItem[] = [];
  for (const raw of Array.isArray(j.items) ? j.items.slice(0, 20) : []) {
    const it = raw as Record<string, unknown>;
    const name = typeof it.name === "string" ? it.name.trim().slice(0, 80) : "";
    if (!name) continue;
    let grams = n(it.grams);
    if (grams != null && !(grams > 0 && grams < 20000)) grams = null;
    let source = SOURCES.includes(it.weight_source as WeightSource) ? (it.weight_source as WeightSource) : grams != null ? "estimated" : "missing";
    if (grams == null) source = "missing";
    const e = it.per100g_estimate as Record<string, unknown> | undefined;
    const est = e && n(e.kcal) != null && n(e.kcal)! > 0 && n(e.kcal)! < 950 ? { kcal: n(e.kcal)!, protein: Math.max(0, n(e.protein) ?? 0), carbs: Math.max(0, n(e.carbs) ?? 0), fat: Math.max(0, n(e.fat) ?? 0) } : undefined;
    items.push({
      name,
      query: typeof it.usda_query === "string" && it.usda_query.trim() ? it.usda_query.trim().slice(0, 80) : name.toLowerCase(),
      grams: grams != null ? Math.round(grams * 10) / 10 : null,
      source,
      prep: it.prep === "raw" || it.prep === "cooked" ? it.prep : null,
      estimate: est,
    });
  }
  const s = n(j.split);
  return { items, split: s != null && s >= 1 && s <= 12 ? Math.round(s) : 1, note: typeof j.note === "string" && j.note.trim() ? j.note.trim().slice(0, 240) : undefined };
}

/** Ask Claude to read a description and/or one photo. `image` is a JPEG data URL (already downsized). */
export async function analyzeMeal(cfg: AiConfig, input: { text?: string; image?: string }): Promise<MealParse> {
  const content: Block[] = [];
  if (input.image) {
    const m = input.image.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
    if (!m) throw new AiError("That photo couldn't be read. Try taking it again.", "other");
    content.push({ type: "image", source: { type: "base64", media_type: m[1], data: m[2] } });
  }
  const said = (input.text || "").trim();
  content.push({ type: "text", text: said ? `What the person said or typed:\n${said}` : "The person gave no description. Use the photo only; read any scale display or label you can see." });
  return readMealJson(await callClaude(cfg, SYSTEM, content, 1200));
}

/** Downsize a photo to at most `max` px on its long edge and re-encode as JPEG (also turns HEIC from the camera into JPEG). */
export async function photoToJpeg(file: Blob, max = 1280, quality = 0.82): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("decode"));
      i.src = url;
    });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", quality);
  } catch {
    throw new AiError("That photo couldn't be opened on this device.", "other");
  } finally {
    URL.revokeObjectURL(url);
  }
}
