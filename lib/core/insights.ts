// Derived numbers for the dashboard, reports, meal prep and weight screens.
// Everything is computed at full precision; rounding only happens when displayed.
import type { Food, LogEntry, Macros, Settings, WaterDay, WeighIn } from "./types";
import { addDays, daysBetween, scaleMacros, sevenDayAverages, sumMacros, ZERO } from "./nutrition.ts";

// ---------- raw vs cooked ----------

const COOKED =
  /\b(cooked|roasted|boiled|baked|grilled|fried|broiled|steamed|braised|stewed|sauteed|sautéed|poached|microwaved|smoked|rotisserie|scrambled|toasted|simmered|seared|barbecued|blanched|heated|pan-fried|stir-fried|air-fried|hard-boiled)\b/i;
const RAW = /\b(raw|uncooked|unprepared|unheated|dry mix|dry, uncooked)\b/i;

/** "raw" | "cooked" | null — read from the food's name ("from raw" still means cooked). */
export function prepState(name: string): "raw" | "cooked" | null {
  if (COOKED.test(name)) return "cooked";
  if (RAW.test(name)) return "raw";
  return null;
}

// ---------- meal prep ----------

export type BatchStats = {
  totalMacros: Macros;
  rawGrams: number;
  containers: number;
  cookedWeight?: number;
  perContainer: Macros;
  containerGrams?: number;
  per100g?: Macros;
  perGram?: Macros;
  eatenGrams: number; // weighed portions logged since madeAt
  eatenServings: number; // container-sized servings logged since madeAt (incl. weighed, converted)
  remainingGrams?: number;
  remainingContainers: number;
  remainingMacros: Macros;
  entriesSinceMade: number;
};

/** Totals for a meal-prep batch, plus how much is left based on what's been logged from it. */
export function batchStats(batch: Food, entries: LogEntry[]): BatchStats {
  const ings = batch.ingredients ?? [];
  const totalMacros = sumMacros(ings.map((i) => i.macros));
  const rawGrams = ings.reduce((s, i) => s + (i.grams ?? 0), 0);
  const containers = batch.containers && batch.containers > 0 ? batch.containers : 1;
  const cw = batch.cookedWeight && batch.cookedWeight > 0 ? batch.cookedWeight : undefined;
  const perContainer = scaleMacros(totalMacros, 1 / containers);

  const since = batch.madeAt ?? 0;
  const logged = entries.filter((e) => e.food.id === batch.id && e.createdAt >= since);
  let eatenGrams = 0;
  let eatenServings = 0;
  for (const e of logged) {
    if (cw && e.grams != null) {
      eatenGrams += e.grams;
      eatenServings += e.grams / (cw / containers);
    } else if (e.amount.mode === "serving") {
      eatenServings += e.amount.qty;
      if (cw) eatenGrams += e.amount.qty * (cw / containers);
    } else if (e.grams != null && cw) {
      eatenGrams += e.grams;
      eatenServings += e.grams / (cw / containers);
    }
  }
  const remainingContainers = Math.max(0, containers - eatenServings);
  const remainingGrams = cw ? Math.max(0, cw - eatenGrams) : undefined;
  const remainingFrac = cw ? (remainingGrams ?? 0) / cw : remainingContainers / containers;

  return {
    totalMacros,
    rawGrams,
    containers,
    cookedWeight: cw,
    perContainer,
    containerGrams: cw ? cw / containers : undefined,
    per100g: cw ? scaleMacros(totalMacros, 100 / cw) : undefined,
    perGram: cw ? scaleMacros(totalMacros, 1 / cw) : undefined,
    eatenGrams,
    eatenServings,
    remainingGrams,
    remainingContainers,
    remainingMacros: scaleMacros(totalMacros, Math.max(0, remainingFrac)),
    entriesSinceMade: logged.length,
  };
}

// ---------- days, reports, streaks ----------

export function dayTotals(entries: LogEntry[], date: string): Macros {
  return sumMacros(entries.filter((e) => e.date === date).map((e) => e.macros));
}

export type Report = {
  from: string;
  to: string;
  days: { date: string; macros: Macros; logged: boolean; water: number; inProgress: boolean }[];
  loggedDays: number; // complete logged days (the in-progress day is not counted)
  countedDays: number; // days in the period that can count toward averages (excludes the in-progress day)
  avg: Macros; // average over complete logged days only
  avgWater: number;
  daysOnTarget: number; // complete logged days within ±10% of calorie target
};

/**
 * `inProgressDate` (normally today) is shown but left out of averages and on-target counts —
 * a half-logged day would otherwise drag every average down until dinner.
 */
export function report(entries: LogEntry[], water: WaterDay[], to: string, length: number, settings: Settings, inProgressDate?: string): Report {
  const from = addDays(to, -(length - 1));
  const byDay = new Map<string, LogEntry[]>();
  for (const e of entries) {
    if (e.date >= from && e.date <= to) {
      const list = byDay.get(e.date) ?? [];
      list.push(e);
      byDay.set(e.date, list);
    }
  }
  const days = [];
  for (let i = 0; i < length; i++) {
    const date = addDays(from, i);
    const list = byDay.get(date) ?? [];
    days.push({
      date,
      macros: sumMacros(list.map((e) => e.macros)),
      logged: list.length > 0,
      water: water.find((w) => w.date === date)?.oz ?? 0,
      inProgress: date === inProgressDate,
    });
  }
  const logged = days.filter((d) => d.logged && !d.inProgress);
  const avg = logged.length ? scaleMacros(sumMacros(logged.map((d) => d.macros)), 1 / logged.length) : ZERO;
  const waterDays = days.filter((d) => d.water > 0 && !d.inProgress);
  return {
    from,
    to,
    days,
    loggedDays: logged.length,
    countedDays: days.filter((d) => !d.inProgress).length,
    avg,
    avgWater: waterDays.length ? waterDays.reduce((s, d) => s + d.water, 0) / waterDays.length : 0,
    daysOnTarget: logged.filter((d) => Math.abs(d.macros.kcal - settings.kcal) <= settings.kcal * 0.1).length,
  };
}

/** Consecutive days with at least one entry, ending today (or yesterday if today isn't logged yet). */
export function streak(entries: LogEntry[], today: string): { current: number; best: number } {
  const days = new Set(entries.map((e) => e.date));
  let cursor = days.has(today) ? today : addDays(today, -1);
  let current = 0;
  while (days.has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }
  const sorted = [...days].sort();
  let best = 0;
  let run = 0;
  for (let i = 0; i < sorted.length; i++) {
    run = i > 0 && daysBetween(sorted[i - 1], sorted[i]) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
  }
  return { current, best: Math.max(best, current) };
}

export type Achievement = { id: string; title: string; detail: string; done: boolean; progress: number };

export function achievements(entries: LogEntry[], weights: WeighIn[], today: string, settings: Settings): Achievement[] {
  const s = streak(entries, today);
  const loggedDays = new Set(entries.map((e) => e.date)).size;
  const ws = weightStats(weights, settings);
  const goalDone =
    ws.goal != null && ws.start != null && ws.current != null && (ws.goal < ws.start ? ws.current <= ws.goal : ws.current >= ws.goal);
  const list: Achievement[] = [
    { id: "first", title: "First log", detail: "Log your first food", done: entries.length > 0, progress: Math.min(1, entries.length) },
    { id: "streak7", title: "7-day streak", detail: "Log 7 days in a row", done: s.best >= 7, progress: Math.min(1, s.best / 7) },
    { id: "streak30", title: "30-day streak", detail: "Log 30 days in a row", done: s.best >= 30, progress: Math.min(1, s.best / 30) },
    { id: "days50", title: "50 days logged", detail: "Any 50 days", done: loggedDays >= 50, progress: Math.min(1, loggedDays / 50) },
    { id: "weigh14", title: "14 weigh-ins", detail: "Enough data for a maintenance estimate", done: weights.length >= 14, progress: Math.min(1, weights.length / 14) },
    { id: "goal", title: "Goal weight", detail: ws.goal != null ? `Reach ${ws.goal} lb (7-day avg)` : "Set a goal weight", done: !!goalDone, progress: ws.progress ?? 0 },
  ];
  return list;
}

// ---------- weight ----------

export type WeightStats = {
  start?: number;
  current?: number; // latest 7-day average
  latest?: number; // latest single weigh-in
  goal?: number;
  change?: number; // current − start
  toGo?: number;
  progress?: number; // 0..1 toward goal
  weeklyRate?: number; // lb/week from 7-day avg vs 7 days earlier
  trend: "down" | "up" | "flat" | null;
};

export function weightStats(weights: WeighIn[], settings: Settings): WeightStats {
  const series = sevenDayAverages(weights);
  if (series.length === 0) return { trend: null, goal: settings.goalWeight ?? undefined };
  const last = series[series.length - 1];
  const start = settings.startWeight ?? series[0].lb;
  const current = last.avg;
  const goal = settings.goalWeight ?? undefined;
  const weekAgo = series.filter((p) => p.date <= addDays(last.date, -7)).pop();
  const weeklyRate = weekAgo ? (current - weekAgo.avg) * (7 / Math.max(7, daysBetween(weekAgo.date, last.date))) : undefined;
  let progress: number | undefined;
  if (goal != null && goal !== start) progress = Math.max(0, Math.min(1, (start - current) / (start - goal)));
  return {
    start,
    current,
    latest: last.lb,
    goal,
    change: current - start,
    toGo: goal != null ? current - goal : undefined,
    progress,
    weeklyRate,
    trend: weeklyRate == null ? null : weeklyRate < -0.2 ? "down" : weeklyRate > 0.2 ? "up" : "flat",
  };
}

// ---------- history ----------

export type HistoryItem = { food: Food; count: number; lastDate: string; lastEntry: LogEntry };

/** Every distinct food you've logged, most recent first, with how often. */
export function foodHistory(entries: LogEntry[]): HistoryItem[] {
  const map = new Map<string, HistoryItem>();
  for (const e of entries) {
    const cur = map.get(e.food.id);
    if (!cur) map.set(e.food.id, { food: e.food, count: 1, lastDate: e.date, lastEntry: e });
    else {
      cur.count++;
      if (e.createdAt > cur.lastEntry.createdAt) {
        cur.lastEntry = e;
        cur.lastDate = e.date;
        cur.food = e.food;
      }
    }
  }
  return [...map.values()].sort((a, b) => b.lastEntry.createdAt - a.lastEntry.createdAt);
}

// ---------- repeat meals ----------

export type PastMeal = { date: string; entries: LogEntry[]; macros: Macros; times: number };

/** Distinct past versions of a meal (same foods + amounts count once), most recent first. */
export function pastMeals(entries: LogEntry[], meal: LogEntry["meal"], excludeDate: string, limit = 8): PastMeal[] {
  const byDate = new Map<string, LogEntry[]>();
  for (const e of entries) {
    if (e.meal !== meal || e.date === excludeDate) continue;
    const l = byDate.get(e.date) ?? [];
    l.push(e);
    byDate.set(e.date, l);
  }
  const seen = new Map<string, PastMeal>();
  for (const date of [...byDate.keys()].sort().reverse()) {
    const list = byDate.get(date)!.sort((a, b) => a.createdAt - b.createdAt);
    const sig = list
      .map((e) => `${e.food.id}|${e.amount.mode}|${e.amount.portionLabel ?? ""}|${e.amount.qty}`)
      .sort()
      .join(";");
    const hit = seen.get(sig);
    if (hit) hit.times++;
    else seen.set(sig, { date, entries: list, macros: sumMacros(list.map((e) => e.macros)), times: 1 });
  }
  return [...seen.values()].slice(0, limit);
}

// ---------- week-over-week ----------

export type WeekCompare = {
  cur: Report;
  prev: Report;
  delta: { kcal: number; protein: number; carbs: number; fat: number } | null; // null when either week has no logged days
  consistency: { cur: number; prev: number }; // share of complete days that were logged AND within ±10% of target
  weight: { cur?: number; prev?: number; delta?: number; curCount: number; prevCount: number };
};

function meanWeight(weights: WeighIn[], from: string, to: string): { avg?: number; n: number } {
  const w = weights.filter((x) => x.date >= from && x.date <= to);
  return { avg: w.length ? w.reduce((s, x) => s + x.lb, 0) / w.length : undefined, n: w.length };
}

export function compareWeeks(entries: LogEntry[], water: WaterDay[], weights: WeighIn[], end: string, settings: Settings, inProgressDate?: string): WeekCompare {
  const cur = report(entries, water, end, 7, settings, inProgressDate);
  const prev = report(entries, water, addDays(end, -7), 7, settings, inProgressDate);
  const wc = meanWeight(weights, cur.from, cur.to);
  const wp = meanWeight(weights, prev.from, prev.to);
  return {
    cur,
    prev,
    delta:
      cur.loggedDays && prev.loggedDays
        ? { kcal: cur.avg.kcal - prev.avg.kcal, protein: cur.avg.protein - prev.avg.protein, carbs: cur.avg.carbs - prev.avg.carbs, fat: cur.avg.fat - prev.avg.fat }
        : null,
    consistency: { cur: cur.countedDays ? cur.daysOnTarget / cur.countedDays : 0, prev: prev.countedDays ? prev.daysOnTarget / prev.countedDays : 0 },
    weight: { cur: wc.avg, prev: wp.avg, delta: wc.avg != null && wp.avg != null ? wc.avg - wp.avg : undefined, curCount: wc.n, prevCount: wp.n },
  };
}

export type WeekPoint = { from: string; to: string; loggedDays: number; avgKcal: number; avgProtein: number; weight?: number; weights: number[]; weightDelta?: number };

/** The last `n` 7-day blocks ending on `end`, oldest first. */
export function weeklySeries(entries: LogEntry[], weights: WeighIn[], end: string, n: number, settings: Settings, inProgressDate?: string): WeekPoint[] {
  const out: WeekPoint[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const to = addDays(end, -7 * i);
    const r = report(entries, [], to, 7, settings, inProgressDate);
    const ws = weights.filter((x) => x.date >= r.from && x.date <= r.to).sort((a, b) => a.date.localeCompare(b.date));
    out.push({
      from: r.from,
      to: r.to,
      loggedDays: r.loggedDays,
      avgKcal: r.avg.kcal,
      avgProtein: r.avg.protein,
      weight: ws.length ? ws.reduce((s, x) => s + x.lb, 0) / ws.length : undefined,
      weights: ws.map((x) => x.lb),
    });
  }
  for (let i = 1; i < out.length; i++) {
    if (out[i].weight != null && out[i - 1].weight != null) out[i].weightDelta = out[i].weight! - out[i - 1].weight!;
  }
  return out;
}
