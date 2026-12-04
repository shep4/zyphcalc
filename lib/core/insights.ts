// Derived numbers for the dashboard, reports, meal prep and weight screens.
// Everything is computed at full precision; rounding only happens when displayed.
import type { Food, LogEntry, Macros, Settings, WaterDay, WeighIn } from "./types";
import { addDays, daysBetween, scaleMacros, sevenDayAverages, sumMacros, ZERO } from "./nutrition.ts";

// ---------- raw vs cooked ----------

const COOKED = /\b(cooked|roasted|boiled|baked|grilled|fried|broiled|steamed|braised|stewed|sauteed|sautéed|poached|microwaved|smoked|rotisserie|scrambled|toasted)\b/i;
const RAW = /\b(raw|uncooked|dry|dried, uncooked)\b/i;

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
  days: { date: string; macros: Macros; logged: boolean; water: number }[];
  loggedDays: number;
  avg: Macros; // average over logged days only
  avgWater: number;
  daysOnTarget: number; // logged days within ±10% of calorie target
};

export function report(entries: LogEntry[], water: WaterDay[], to: string, length: number, settings: Settings): Report {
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
    });
  }
  const logged = days.filter((d) => d.logged);
  const avg = logged.length ? scaleMacros(sumMacros(logged.map((d) => d.macros)), 1 / logged.length) : ZERO;
  const waterDays = days.filter((d) => d.water > 0);
  return {
    from,
    to,
    days,
    loggedDays: logged.length,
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
