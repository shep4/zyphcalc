import type { Amount, AmountMode, BatchIngredient, Food, LogEntry, Macros, Settings, WeighIn } from "./types";

export const OZ_TO_G = 28.349523125;
export const KCAL_PER_LB = 3500;

export const ZERO: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0, fiber: 0, sugar: 0, sodium: 0 };

export function addMacros(a: Macros, b: Macros): Macros {
  return {
    kcal: a.kcal + b.kcal,
    protein: a.protein + b.protein,
    carbs: a.carbs + b.carbs,
    fat: a.fat + b.fat,
    fiber: a.fiber + b.fiber,
    sugar: a.sugar + b.sugar,
    sodium: a.sodium + b.sodium,
  };
}

export function scaleMacros(m: Macros, f: number): Macros {
  return {
    kcal: m.kcal * f,
    protein: m.protein * f,
    carbs: m.carbs * f,
    fat: m.fat * f,
    fiber: m.fiber * f,
    sugar: m.sugar * f,
    sodium: m.sodium * f,
  };
}

export function sumMacros(list: Macros[]): Macros {
  return list.reduce(addMacros, ZERO);
}

/** Calories implied by macros (4/4/9). */
export function atwaterKcal(protein: number, carbs: number, fat: number): number {
  return protein * 4 + carbs * 4 + fat * 9;
}

export function r0(n: number): number {
  return Math.round(n);
}
export function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

export const ML_PER_FLOZ = 29.5735295625;

// ---------- weight vs volume ----------

/** Is this food's nutrition stated per weight (g) or per volume (ml)? */
export function foodBasis(food: Food): "g" | "ml" {
  if (food.basis) return food.basis;
  // foods saved before `basis` existed: branded volume servings were labelled "… (240 ml)"
  if (food.source === "usda" && food.dataType === "Branded" && /\(\s*[\d.]+\s*ml\s*\)\s*$/i.test(food.servingLabel ?? "")) return "ml";
  return "g";
}

/**
 * Typical densities (g per ml) used ONLY to estimate grams for foods whose label is by volume.
 * First match wins; the result is always shown to the user as an estimate with this number.
 */
const DENSITIES: [RegExp, number, string][] = [
  [/\b(honey|agave)\b/i, 1.42, "honey"],
  [/\b(maple syrup|syrup|molasses)\b/i, 1.33, "syrup"],
  [/\boil\b/i, 0.92, "oil"],
  [/\b(mayo|mayonnaise)\b/i, 0.94, "mayonnaise"],
  [/\b(soy sauce|tamari|teriyaki)\b/i, 1.18, "soy sauce"],
  [/\b(ketchup|catsup|bbq|barbecue)\b/i, 1.15, "thick sauce"],
  [/\b(vodka|whiskey|whisky|rum|gin|tequila|bourbon|brandy)\b/i, 0.95, "spirits"],
  [/\b(heavy|whipping) cream\b/i, 0.99, "cream"],
  [/\b(yogurt|yoghurt|kefir|smoothie)\b/i, 1.04, "yogurt drink"],
  [/\b(milk|creamer|half and half|half & half|shake|eggnog)\b/i, 1.03, "milk"],
  [/\b(diet|zero sugar|sugar free|unsweetened)\b/i, 1.0, "water-like"],
  [/\b(juice|nectar|lemonade|cola|soda|energy drink|sweet tea|punch)\b/i, 1.04, "sweetened drink"],
  [/\b(egg whites?|liquid egg)\b/i, 1.03, "liquid egg"],
  [/\b(dressing|vinaigrette|salsa|hot sauce|sauce|marinade)\b/i, 1.05, "sauce"],
  [/\b(beer|ale|lager|wine|cider|seltzer)\b/i, 1.0, "beer/wine"],
  [/\b(water|coffee|tea|broth|stock|bouillon|vinegar|sports drink)\b/i, 1.0, "water-like"],
];

export function densityFor(name: string): { gPerMl: number; kind: string; known: boolean } {
  for (const [re, d, kind] of DENSITIES) if (re.test(name)) return { gPerMl: d, kind, known: true };
  return { gPerMl: 1, kind: "water", known: false };
}

export type ModeOption = { mode: AmountMode; label: string; short: string; portionLabel?: string; estimated?: boolean };

/** Ways this food can be measured, most natural first. */
export function modeOptions(food: Food): ModeOption[] {
  const opts: ModeOption[] = [];
  const basis = foodBasis(food);
  const u = basis;
  const measurable = !!food.per100g || (!!food.perServing && !!food.servingGrams);
  const servingOpt = (): ModeOption | null => {
    if (!(food.perServing || (food.per100g && food.servingGrams))) return null;
    const label = food.servingLabel || "serving";
    const hasSize = /\d\s*(g|ml)\s*\)/i.test(label);
    const size = food.servingGrams && !hasSize ? ` (${r1(food.servingGrams)} ${u})` : "";
    return { mode: "serving", label: `${label}${size}`, short: label.length > 14 ? "serving" : label };
  };

  if (basis === "ml") {
    const sv = servingOpt();
    if (sv) opts.push(sv);
    if (measurable) {
      opts.push({ mode: "ml", label: "ml", short: "ml" });
      opts.push({ mode: "floz", label: "fl oz", short: "fl oz" });
      opts.push({ mode: "g", label: "grams (estimate)", short: "≈ g", estimated: true });
    }
    return opts;
  }

  if (measurable) {
    opts.push({ mode: "g", label: "grams", short: "g" });
    opts.push({ mode: "oz", label: "oz (weight)", short: "oz" });
  }
  const sv = servingOpt();
  if (sv) opts.push(sv);
  if (measurable) {
    for (const p of food.portions) {
      opts.push({ mode: "portion", label: `${p.label} (${r1(p.grams)} g)`, short: p.label, portionLabel: p.label });
    }
  }
  return opts;
}

export function defaultAmount(food: Food): Amount {
  if (foodBasis(food) === "ml") {
    if (food.perServing || food.servingGrams) return { mode: "serving", qty: 1 };
    return { mode: "ml", qty: 100 };
  }
  if (food.source !== "usda" && food.perServing) return { mode: "serving", qty: 1 };
  if (food.per100g) return { mode: "g", qty: 100 };
  return { mode: "serving", qty: 1 };
}

export type Resolved =
  | { ok: true; grams?: number; ml?: number; macros: Macros; estimated?: string }
  | { ok: false; error: string };

/** Turn "food + how much" into an amount and macros. This is the single source of calorie math. */
export function resolveAmount(food: Food, amount: Amount): Resolved {
  const qty = Number(amount.qty);
  if (!Number.isFinite(qty) || qty < 0) return { ok: false, error: "Enter an amount" };
  const basis = foodBasis(food);

  /** `n` is in the food's own basis unit (g for weight foods, ml for volume foods). */
  const fromBase = (n: number, extra: { grams?: number; estimated?: string } = {}): Resolved => {
    const where = basis === "ml" ? { ml: n, grams: extra.grams } : { grams: n };
    if (food.per100g) return { ok: true, ...where, macros: scaleMacros(food.per100g, n / 100), estimated: extra.estimated };
    if (food.perServing && food.servingGrams)
      return { ok: true, ...where, macros: scaleMacros(food.perServing, n / food.servingGrams), estimated: extra.estimated };
    return {
      ok: false,
      error:
        basis === "ml"
          ? "This food has no serving volume — log it by serving, or add the serving's ml"
          : "This food has no gram weight — log it by serving, or add the serving's grams",
    };
  };

  if (basis === "ml") {
    switch (amount.mode) {
      case "ml":
        return fromBase(qty);
      case "floz":
        return fromBase(qty * ML_PER_FLOZ);
      case "g":
      case "oz": {
        // The label is by volume, so grams need a density. Never assumed silently.
        const grams = amount.mode === "oz" ? qty * OZ_TO_G : qty;
        const d = densityFor(food.name);
        return fromBase(grams / d.gPerMl, {
          grams,
          estimated: d.known
            ? `Estimate: label is per ml; grams converted at ~${d.gPerMl} g/ml (typical ${d.kind}).`
            : `Rough estimate: label is per ml and this food's density isn't known, so 1 g = 1 ml (water) was assumed.`,
        });
      }
      case "serving": {
        if (food.perServing) return { ok: true, ml: food.servingGrams ? qty * food.servingGrams : undefined, macros: scaleMacros(food.perServing, qty) };
        if (food.servingGrams) return fromBase(qty * food.servingGrams);
        return { ok: false, error: "No serving size for this food" };
      }
      case "portion":
        return { ok: false, error: "Pick a unit" };
    }
  }

  switch (amount.mode) {
    case "g":
      return fromBase(qty);
    case "oz":
      return fromBase(qty * OZ_TO_G);
    case "ml":
    case "floz":
      return { ok: false, error: "This food is measured by weight — use grams, or one of its listed portions" };
    case "portion": {
      const p = food.portions.find((x) => x.label === amount.portionLabel);
      if (!p) return { ok: false, error: "Pick a portion" };
      return fromBase(qty * p.grams);
    }
    case "serving": {
      if (food.perServing) {
        return {
          ok: true,
          grams: food.servingGrams ? qty * food.servingGrams : undefined,
          macros: scaleMacros(food.perServing, qty),
        };
      }
      if (food.servingGrams) return fromBase(qty * food.servingGrams);
      return { ok: false, error: "No serving size for this food" };
    }
  }
}

export function describeAmount(food: Food, amount: Amount): string {
  const q = r1(amount.qty);
  const est = foodBasis(food) === "ml" ? "≈ " : "";
  switch (amount.mode) {
    case "g":
      return `${est}${q} g`;
    case "oz":
      return `${est}${q} oz`;
    case "ml":
      return `${q} ml`;
    case "floz":
      return `${q} fl oz`;
    case "portion":
      return `${q} × ${amount.portionLabel}`;
    case "serving":
      return `${q} × ${food.servingLabel || "serving"}`;
  }
}

/**
 * Calories on a label vs calories implied by macros (4/4/9). A gap is normal for alcohol,
 * fiber, sugar alcohols and label rounding — the app always uses the stated calories.
 */
export function energyCheck(m: Macros): { fromMacros: number; diff: number; notable: boolean } {
  const fromMacros = atwaterKcal(m.protein, m.carbs, m.fat);
  const diff = m.kcal - fromMacros;
  const notable = Math.abs(diff) > Math.max(25, 0.2 * Math.max(m.kcal, fromMacros));
  return { fromMacros, diff, notable };
}

export type LabelInput = {
  name: string;
  brand?: string;
  servingLabel: string;
  servingGrams?: number; // size of one serving, in grams — or in ml when servingUnit is "ml"
  servingUnit?: "g" | "ml";
  kcal?: number; // blank -> computed from macros
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  sugar?: number;
  sodium?: number;
};

/** Build a food from a nutrition label (values per serving). Adding the serving's grams unlocks weighing. */
export function foodFromLabel(input: LabelInput, id: string): Food {
  const perServing: Macros = {
    kcal: input.kcal != null && Number.isFinite(input.kcal) ? input.kcal : atwaterKcal(input.protein, input.carbs, input.fat),
    protein: input.protein,
    carbs: input.carbs,
    fat: input.fat,
    fiber: input.fiber ?? 0,
    sugar: input.sugar ?? 0,
    sodium: input.sodium ?? 0,
  };
  const g = input.servingGrams && input.servingGrams > 0 ? input.servingGrams : undefined;
  return {
    id,
    source: "custom",
    name: input.name.trim(),
    brand: input.brand?.trim() || undefined,
    perServing,
    servingLabel: input.servingLabel.trim() || "serving",
    servingGrams: g,
    per100g: g ? scaleMacros(perServing, 100 / g) : undefined,
    basis: input.servingUnit === "ml" ? "ml" : undefined,
    portions: [],
  };
}

/** Meal-prep batch: total of all ingredients split across N containers. Cooked weight lets you weigh portions later. */
export function buildBatch(
  name: string,
  ingredients: BatchIngredient[],
  containers: number,
  cookedWeight: number | undefined,
  id: string,
): Food {
  const total = sumMacros(ingredients.map((i) => i.macros));
  const n = containers > 0 ? containers : 1;
  const cw = cookedWeight && cookedWeight > 0 ? cookedWeight : undefined;
  return {
    id,
    source: "batch",
    name: name.trim() || "Batch",
    perServing: scaleMacros(total, 1 / n),
    servingLabel: "1 container",
    servingGrams: cw ? cw / n : undefined,
    per100g: cw ? scaleMacros(total, 100 / cw) : undefined,
    portions: [],
    ingredients,
    containers: n,
    cookedWeight: cw,
  };
}

export function resolveTargets(s: Settings): { kcal: number; protein: number; carbs: number; fat: number } {
  const carbs = s.carbs ?? Math.max(0, (s.kcal - s.protein * 4 - s.fat * 9) / 4);
  return { kcal: s.kcal, protein: s.protein, carbs, fat: s.fat };
}

// ---------- dates (always local time, never UTC) ----------

export function localDateStr(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s: string, n: number): string {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return localDateStr(d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86400000);
}

// ---------- weight + maintenance ----------

/** Trailing 7-day average of weigh-ins, for each weigh-in date. */
export function sevenDayAverages(weights: WeighIn[]): { date: string; lb: number; avg: number }[] {
  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map((w) => {
    const from = addDays(w.date, -6);
    const win = sorted.filter((x) => x.date >= from && x.date <= w.date);
    return { date: w.date, lb: w.lb, avg: win.reduce((s, x) => s + x.lb, 0) / win.length };
  });
}

export type Maintenance =
  | {
      ok: true;
      tdee: number;
      avgIntake: number;
      lbPerWeek: number;
      loggedDays: number;
      weighIns: number;
      windowDays: number;
      spanDays: number;
      lightDays: number; // logged days under 1,200 kcal — often incomplete logging
      confidence: "preliminary" | "solid";
    }
  | { ok: false; reason: string; loggedDays: number; weighIns: number; needDays: number; needWeighIns: number };

export const MAINT_MIN_DAYS = 14;
export const MAINT_MIN_WEIGHINS = 8;
export const MAINT_MIN_SPAN = 14;

/**
 * Estimated maintenance = average logged intake − (weight trend × 3,500 kcal/lb).
 * Uses the last `windowDays` complete days (today excluded, it's still being logged).
 * Weight trend is a least-squares slope so single-day water swings don't move it much.
 * Needs at least 2 weeks of logging and weigh-ins; "solid" once there are 3+ weeks.
 */
export function estimateMaintenance(
  entries: LogEntry[],
  weights: WeighIn[],
  today: string,
  windowDays = 28,
): Maintenance {
  const end = addDays(today, -1);
  const start = addDays(today, -windowDays);

  const byDay = new Map<string, number>();
  for (const e of entries) {
    if (e.date >= start && e.date <= end) byDay.set(e.date, (byDay.get(e.date) ?? 0) + e.macros.kcal);
  }
  const loggedDays = byDay.size;

  const ws = weights.filter((w) => w.date >= start && w.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const weighIns = ws.length;
  const need = { loggedDays, weighIns, needDays: MAINT_MIN_DAYS, needWeighIns: MAINT_MIN_WEIGHINS };

  if (loggedDays < MAINT_MIN_DAYS)
    return { ok: false, reason: `Log food on at least ${MAINT_MIN_DAYS} of the last ${windowDays} days (you have ${loggedDays}).`, ...need };
  if (weighIns < MAINT_MIN_WEIGHINS)
    return { ok: false, reason: `Need at least ${MAINT_MIN_WEIGHINS} weigh-ins in the last ${windowDays} days (you have ${weighIns}).`, ...need };
  const span = daysBetween(ws[0].date, ws[ws.length - 1].date);
  if (span < MAINT_MIN_SPAN) return { ok: false, reason: `Weigh-ins need to span at least ${MAINT_MIN_SPAN} days (yours span ${span}).`, ...need };

  const xs = ws.map((w) => daysBetween(ws[0].date, w.date));
  const ys = ws.map((w) => w.lb);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;

  const kcals = [...byDay.values()];
  const avgIntake = kcals.reduce((a, b) => a + b, 0) / loggedDays;
  const tdee = avgIntake - slope * KCAL_PER_LB;
  return {
    ok: true,
    tdee,
    avgIntake,
    lbPerWeek: slope * 7,
    loggedDays,
    weighIns,
    windowDays,
    spanDays: span,
    lightDays: kcals.filter((k) => k < 1200).length,
    confidence: loggedDays >= 21 && span >= 21 ? "solid" : "preliminary",
  };
}
