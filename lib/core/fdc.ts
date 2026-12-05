// Normalizes USDA FoodData Central (FDC) API responses into zyphcalc foods.
// Works for every FDC data type: Foundation, SR Legacy, Survey (FNDDS), Branded.
import type { Food, Macros, Portion } from "./types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

const IDS = {
  kcal: [1008, 2047, 2048],
  kcalNum: ["208", "957", "958"],
  kj: [1062],
  kjNum: ["268"],
  protein: [1003],
  proteinNum: ["203"],
  fat: [1004],
  fatNum: ["204"],
  carbs: [1005, 1050],
  carbsNum: ["205", "205.2"],
  fiber: [1079],
  fiberNum: ["291"],
  sugar: [2000, 1063],
  sugarNum: ["269", "269.3"],
  sodium: [1093],
  sodiumNum: ["307"],
};

type Row = { id?: number; num?: string; unit: string; value: number };

function rows(foodNutrients: Any[] | undefined): Row[] {
  if (!Array.isArray(foodNutrients)) return [];
  const out: Row[] = [];
  for (const n of foodNutrients) {
    const id = n?.nutrientId ?? n?.nutrient?.id;
    const num = String(n?.nutrientNumber ?? n?.nutrient?.number ?? n?.number ?? "");
    const unit = String(n?.unitName ?? n?.nutrient?.unitName ?? "").toLowerCase();
    const value = Number(n?.value ?? n?.amount);
    if (!Number.isFinite(value)) continue;
    out.push({ id: typeof id === "number" ? id : Number(id) || undefined, num, unit, value });
  }
  return out;
}

function pick(rs: Row[], ids: number[], nums: string[], unit?: string): number | undefined {
  // respect the priority order of ids
  for (let i = 0; i < Math.max(ids.length, nums.length); i++) {
    const r = rs.find(
      (x) => (x.id === ids[i] || (nums[i] && x.num === nums[i])) && (!unit || x.unit === unit),
    );
    if (r) return r.value;
  }
  return undefined;
}

/** Nutrients per 100 g from an FDC nutrient list (search or detail format). */
export function per100gFromNutrients(foodNutrients: Any[] | undefined): Macros | undefined {
  const rs = rows(foodNutrients);
  if (rs.length === 0) return undefined;
  // USDA "carbs by difference" can come out slightly negative (e.g. -0.4) — clamp to 0
  const nonNeg = (v: number | undefined) => Math.max(0, v ?? 0);
  const protein = nonNeg(pick(rs, IDS.protein, IDS.proteinNum));
  const fat = nonNeg(pick(rs, IDS.fat, IDS.fatNum));
  const carbs = nonNeg(pick(rs, IDS.carbs, IDS.carbsNum));
  let kcal = pick(rs, IDS.kcal, IDS.kcalNum, "kcal");
  if (kcal == null) {
    const kj = pick(rs, IDS.kj, IDS.kjNum);
    kcal = kj != null ? kj / 4.184 : protein * 4 + carbs * 4 + fat * 9;
  }
  return {
    kcal,
    protein,
    carbs,
    fat,
    fiber: pick(rs, IDS.fiber, IDS.fiberNum) ?? 0,
    sugar: pick(rs, IDS.sugar, IDS.sugarNum) ?? 0,
    sodium: pick(rs, IDS.sodium, IDS.sodiumNum) ?? 0,
  };
}

function normUnit(u: unknown): "g" | "ml" | null {
  const s = String(u ?? "").trim().toLowerCase();
  if (["g", "gm", "grm", "gram", "grams"].includes(s)) return "g";
  if (["ml", "mlt", "milliliter", "milliliters"].includes(s)) return "ml";
  return null;
}

function fmtNum(n: number): string {
  return String(Math.round(n * 100) / 100);
}

function cleanName(s: string): string {
  const t = String(s || "").trim();
  // Branded items are often ALL CAPS — make them readable.
  if (t && t === t.toUpperCase() && /[A-Z]/.test(t)) {
    return t.toLowerCase().replace(/(^|[\s,(/-])([a-z])/g, (_, a, b) => a + b.toUpperCase());
  }
  return t;
}

/** Household measures ("1 cup, chopped" = 128 g) from an FDC detail response. */
export function portionsFromDetail(d: Any): Portion[] {
  const out: Portion[] = [];
  const seen = new Set<string>();
  const add = (label: string, grams: number) => {
    label = label.replace(/\s+/g, " ").trim();
    if (!label || !(grams > 0)) return;
    const key = label.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ label, grams });
  };

  if (Array.isArray(d?.foodPortions)) {
    const sorted = [...d.foodPortions].sort((a: Any, b: Any) => (a?.sequenceNumber ?? 0) - (b?.sequenceNumber ?? 0));
    for (const p of sorted) {
      const grams = Number(p?.gramWeight);
      const desc = String(p?.portionDescription ?? "").trim();
      if (desc && !/quantity not specified/i.test(desc)) {
        add(desc, grams);
        continue;
      }
      if (/quantity not specified/i.test(desc)) continue;
      const amt = Number(p?.amount);
      const unitName = String(p?.measureUnit?.name ?? "").trim();
      const modifier = String(p?.modifier ?? "").trim();
      let unit = unitName && unitName.toLowerCase() !== "undetermined" ? unitName : "";
      if (unit.toUpperCase() === "RACC") unit = "standard serving (RACC)";
      const amtStr = Number.isFinite(amt) && amt > 0 ? fmtNum(amt) : "1";
      const label = [amtStr, unit, unit && modifier ? `, ${modifier}` : modifier].join(" ").replace(" ,", ",");
      add(label, grams);
    }
  }

  // Survey search results carry "foodMeasures" instead
  if (Array.isArray(d?.foodMeasures)) {
    for (const m of d.foodMeasures) {
      const text = String(m?.disseminationText ?? "").trim();
      if (/quantity not specified/i.test(text)) continue;
      add(text, Number(m?.gramWeight));
    }
  }
  return out;
}

function brandedServing(d: Any): { label: string; size: number; unit: "g" | "ml" } | undefined {
  const size = Number(d?.servingSize);
  const unit = normUnit(d?.servingSizeUnit);
  if (!(size > 0) || !unit) return undefined;
  const hh = cleanServingText(String(d?.householdServingFullText ?? ""));
  return { label: hh || "1 serving", size, unit };
}

/**
 * Manufacturers' serving text arrives with USDA unit codes and shouting: "4 ONZ", "25 GRM", "2 TORTILLAS", "1 TBSP".
 * Turn the codes into the units people know and drop the capitals; numbers and wording are left alone.
 */
export function cleanServingText(raw: string): string {
  const CODES: Record<string, string> = { onz: "oz", oza: "fl oz", grm: "g", gm: "g", mlt: "ml", lbr: "lb", pkg: "package", pc: "piece", pcs: "pieces", ea: "each" };
  let t = raw.replace(/\s+/g, " ").trim();
  if (!t) return "";
  // only lower-case text that is mostly capitals, so "3/4 cup" or "1 Tbsp" stay as written
  const letters = t.replace(/[^a-zA-Z]/g, "");
  if (letters.length > 1 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.7) t = t.toLowerCase();
  return t.replace(/[a-zA-Z]+/g, (w) => CODES[w.toLowerCase()] ?? w).replace(/\bfl\.? ?oz\b/gi, "fl oz");
}

/** Nutrition Facts panel values for one serving (branded foods), when FDC provides them. */
function labelServing(d: Any, fallback: Macros, size: number): Macros | undefined {
  const L = d?.labelNutrients;
  const v = (k: string): number | undefined => {
    const x = Number(L?.[k]?.value);
    return Number.isFinite(x) && x >= 0 ? x : undefined;
  };
  if (!L || v("calories") == null) return undefined;
  const f = size / 100;
  return {
    kcal: v("calories")!,
    protein: v("protein") ?? fallback.protein * f,
    carbs: v("carbohydrates") ?? fallback.carbs * f,
    fat: v("fat") ?? fallback.fat * f,
    fiber: v("fiber") ?? fallback.fiber * f,
    sugar: v("sugars") ?? fallback.sugar * f,
    sodium: v("sodium") ?? fallback.sodium * f,
  };
}

/** FDC food (detail or search hit) → zyphcalc Food. */
export function normalizeFood(d: Any): Food | null {
  const fdcId = d?.fdcId;
  if (!fdcId) return null;
  const per100g = per100gFromNutrients(d?.foodNutrients);
  if (!per100g) return null;
  const dataType = String(d?.dataType ?? "");
  const brand = cleanName(d?.brandName || d?.brandOwner || "") || undefined;

  const food: Food = {
    id: `usda:${fdcId}`,
    source: "usda",
    name: cleanName(d?.description ?? "Unnamed food"),
    brand,
    dataType,
    per100g,
    portions: portionsFromDetail(d),
  };

  const serving = brandedServing(d);
  if (serving) {
    food.servingLabel = serving.label;
    food.servingGrams = serving.size;
    // FDC states branded nutrients per 100 g, or per 100 ml when the serving is by volume.
    if (serving.unit === "ml") food.basis = "ml";
    // Prefer the package label for one serving, so "1 serving" matches what's printed;
    // per-100 values are then derived from the label so every unit agrees with it.
    const label = labelServing(d, per100g, serving.size);
    if (label) {
      food.perServing = label;
      food.per100g = {
        kcal: (label.kcal / serving.size) * 100,
        protein: (label.protein / serving.size) * 100,
        carbs: (label.carbs / serving.size) * 100,
        fat: (label.fat / serving.size) * 100,
        fiber: (label.fiber / serving.size) * 100,
        sugar: (label.sugar / serving.size) * 100,
        sodium: (label.sodium / serving.size) * 100,
      };
    }
  }
  return food;
}

/** Compact row for search lists. */
export type SearchHit = {
  fdcId: number;
  name: string;
  brand?: string;
  dataType: string;
  kcal100: number;
  protein100: number;
  carbs100: number;
  fat100: number;
  serving?: string;
  /** Calories in one labelled serving (branded foods) — the number people compare with the package. */
  servingKcal?: number;
  per: "g" | "ml"; // values are per 100 g or per 100 ml
};

export function searchHit(d: Any): SearchHit | null {
  const f = normalizeFood(d);
  if (!f || !f.per100g) return null;
  const unit = f.basis === "ml" ? "ml" : "g";
  const size = f.servingGrams && f.servingGrams > 0 ? f.servingGrams : undefined;
  // search results carry no label panel, so one serving is priced from the per-100 values
  const sk = f.perServing?.kcal ?? (size ? (f.per100g.kcal * size) / 100 : undefined);
  return {
    fdcId: Number(d.fdcId),
    name: f.name,
    brand: f.brand,
    dataType: f.dataType ?? "",
    kcal100: Math.round(f.per100g.kcal),
    protein100: Math.round(f.per100g.protein * 10) / 10,
    carbs100: Math.round(f.per100g.carbs * 10) / 10,
    fat100: Math.round(f.per100g.fat * 10) / 10,
    serving: f.servingLabel && size && !/\(/.test(f.servingLabel) ? `${f.servingLabel} (${Math.round(size * 10) / 10} ${unit})` : f.servingLabel,
    servingKcal: sk != null && sk > 0 ? Math.round(sk) : undefined,
    per: unit,
  };
}

export const GENERIC_TYPES = ["Foundation", "SR Legacy", "Survey (FNDDS)"];
export const BRANDED_TYPES = ["Branded"];

// ---------- search ranking ----------

const PREP_WORD = /\b(raw|cooked|roasted|grilled|baked|boiled|fried|steamed|braised|stewed|broiled|sauteed|rotisserie|canned|dried|frozen)\b/;
const stem = (w: string) => w.replace(/ies$/, "y").replace(/oes$/, "o").replace(/s$/, "");
const nameWords = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9%]+/)
    .filter(Boolean)
    .map(stem);

/**
 * USDA's own relevance order often leads with a derived product ("oats" → "Oat milk", "potato" → "Potato patty").
 * Re-order one page of whole-food results so the plain food comes first: names that are made of the words typed,
 * lead with them, and add the fewest other words. Lab-analysed entries (Foundation, SR Legacy) and — when no
 * preparation was typed — raw entries get a small lift. Only the order changes; no values are touched.
 */
export function rankHits(query: string, hits: SearchHit[]): SearchHit[] {
  const q = nameWords(query);
  if (q.length === 0 || hits.length < 2) return hits;
  const qSet = new Set(q);
  const wantsPrep = PREP_WORD.test(query.toLowerCase());
  return hits
    .map((h, i) => {
      const clean = h.name.replace(/\([^)]*\)?/g, " "); // ignore "(Includes foods for USDA's …)" notes
      const segs = clean.split(",").map(nameWords).filter((s) => s.length > 0);
      const all = segs.flat();
      const have = new Set(all);
      // a typed brand counts as matched ("mission corn tortillas") without the brand's words counting as clutter
      for (const w of nameWords(h.brand ?? "")) have.add(w);
      let s = (q.filter((w) => have.has(w)).length / q.length) * 4;
      const lead = segs[0] ?? [];
      if (lead.length > 0 && lead.every((w) => qSet.has(w))) s += 3;
      else if (lead[0] === q[0]) s += 1;
      s -= Math.min(2.5, all.filter((w) => !qSet.has(w)).length * 0.25);
      if (h.dataType === "Foundation") s += 0.5;
      else if (h.dataType === "SR Legacy") s += 0.3;
      if (!wantsPrep && have.has("raw")) s += 0.6;
      return { h, s: s - i * 0.04, i };
    })
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.h);
}
