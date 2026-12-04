// "498 grams of beef tenderloin, 200 g jasmine rice and 100 grams of frozen vegetables — split with my girlfriend"
// → items with a weight each. Pure text handling: no network, no AI. The AI path (lib/data/ai.ts) returns the same shape,
// so the review screen doesn't care where the items came from.

export type WeightSource = "stated" | "scale" | "label" | "estimated" | "missing";

export type MealItem = {
  /** Short name, as the person would say it. */
  name: string;
  /** Plain phrase to search USDA with. */
  query: string;
  /** Total weight of this food in grams (before any split), if known. */
  grams: number | null;
  source: WeightSource;
  prep: "raw" | "cooked" | null;
  /** Only from AI, only used when no database match is chosen: rough per-100 g values. */
  estimate?: { kcal: number; protein: number; carbs: number; fat: number };
};

export type MealParse = {
  items: MealItem[];
  /** How many people the food is split between (1 = all of it is eaten by the user). */
  split: number;
  note?: string;
};

const G_PER: Record<string, number> = { g: 1, gram: 1, grams: 1, gr: 1, kg: 1000, kilo: 1000, kilos: 1000, kilogram: 1000, kilograms: 1000, oz: 28.3495, ounce: 28.3495, ounces: 28.3495, lb: 453.592, lbs: 453.592, pound: 453.592, pounds: 453.592 };
const UNIT = "(kilograms?|kilos?|kg|grams?|gr|g|ounces?|oz|pounds?|lbs?|lb)";
const NUM = "(\\d+(?:[.,]\\d+)?)";
// "498 grams of beef"  /  "498g beef"
const LEAD = new RegExp(`^${NUM}\\s*${UNIT}\\b\\.?\\s*(?:of\\s+)?(.+)$`, "i");
// "beef tenderloin 498 grams"  /  "beef tenderloin, 498 g"  /  "beef tenderloin was 498 grams"
const TRAIL = new RegExp(`^(.+?)[\\s,:-]+(?:(?:was|is|weighs|weighed|at|about|around)\\s+)*${NUM}\\s*${UNIT}\\b\\.?$`, "i");
const FILLER = /^(?:(?:so|and|then|also|plus|with|hey|okay|ok|i|i've|i'm|we|just|got|have|had|having|ate|eating|did|made|it's|it is|there's|there is|about|around|roughly|a|an|some|the|my)\s+)+/i;
const COOKED_W = /\b(cooked|grilled|baked|roasted|boiled|fried|air[- ]?fried|seared|steamed|sauteed|sautéed|smoked|braised)\b/i;
const RAW_W = /\b(raw|uncooked)\b/i;

const WORD_NUM: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6 };

/** "divide by 2", "split with my girlfriend", "half of it", "for two", "split 3 ways" → number of equal shares. */
export function detectSplit(text: string): number {
  const t = text.toLowerCase();
  let m = t.match(/(?:divide[ds]?|dividing|split|splitting)\s+(?:it\s+|that\s+|this\s+)?(?:by|in|into|between)\s+(\d+|two|three|four|five|six)/) || t.match(/(?:split|shared?|sharing)\s+(\d+|two|three|four|five|six)\s+ways/) || t.match(/÷\s*(\d+)/);
  if (m) return clampSplit(WORD_NUM[m[1]] ?? Number(m[1]));
  m = t.match(/\bfor\s+(\d+|two|three|four|five|six)\s+(?:people|of us|persons)?\b/);
  if (m && /people|of us|persons/.test(m[0])) return clampSplit(WORD_NUM[m[1]] ?? Number(m[1]));
  if (/\b(?:split|splitting|shar(?:e|ed|ing))\b[^.]*\bwith\s+(?:my\s+)?(?:girlfriend|boyfriend|wife|husband|partner|friend|roommate|mom|dad|brother|sister|her|him)\b/.test(t)) return 2;
  if (/\b(?:half of (?:it|that|this|everything|each)|i(?:'m| am)? (?:only )?(?:having|eating|getting) half|in half)\b/.test(t)) return 2;
  return 1;
}
const clampSplit = (n: number) => (Number.isFinite(n) && n >= 1 && n <= 12 ? Math.round(n) : 1);

function clean(name: string): string {
  return name
    .replace(/\(.*?\)/g, " ")
    .replace(FILLER, "")
    .replace(/\b(?:that'?s it|please|thanks|thank you)\b.*$/i, "")
    .replace(/[.;!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Split free text into foods with weights. Understands g / kg / oz / lb with the weight before or after the food.
 * Anything without a weight is still returned (source "missing") so the review screen can ask for it.
 */
export function parseMealText(text: string): MealParse {
  const split = detectSplit(text);
  const body = text
    .replace(/[“”"]/g, " ")
    // drop the sentence that talks about splitting so it doesn't become a food
    .replace(/(?:\b(?:but|and|so|then|we|we're|we are|we'll|i|i'm|i am|i'll|it's|going|gonna|to|will|have|need|only|just|technically)\s+)*\b(?:divid\w*|split\w*|shar(?:e|ed|ing)|in half|half of (?:it|that|this|everything))\b[^.,;\n]*/gi, " ")
    .replace(/(\d),(\d{3})\b/g, "$1$2");
  const parts = body
    .split(/\n|;|,(?!\d)|\.(?!\d)|\s+(?:and then|and also|and|plus|then|also)\s+(?=(?:about |around |roughly )?\d)|\s+&\s+/i)
    .map((s) => s.trim())
    .filter(Boolean);
  const items: MealItem[] = [];
  for (const raw of parts) {
    const part = raw.replace(FILLER, "").trim();
    if (!part || /^(?:hey|hi|hello|okay|ok|so|yeah|yes|alright|all right|um+|uh+|well|and|then|also)$/i.test(part)) continue;
    let name = "";
    let grams: number | null = null;
    const a = part.match(LEAD);
    const b = a ? null : part.match(TRAIL);
    if (a) {
      grams = Number(a[1].replace(",", ".")) * G_PER[a[2].toLowerCase()];
      name = a[3];
    } else if (b) {
      grams = Number(b[2].replace(",", ".")) * G_PER[b[3].toLowerCase()];
      name = b[1];
    } else {
      name = part;
    }
    name = clean(name);
    if (name.length < 2 || !/[a-z]/i.test(name)) continue;
    if (grams != null && !(grams > 0 && grams < 20000)) grams = null;
    const prep = RAW_W.test(name) ? "raw" : COOKED_W.test(name) ? "cooked" : null;
    items.push({ name: name.charAt(0).toUpperCase() + name.slice(1), query: name.toLowerCase(), grams: grams != null ? Math.round(grams * 10) / 10 : null, source: grams != null ? "stated" : "missing", prep });
  }
  return { items, split };
}
