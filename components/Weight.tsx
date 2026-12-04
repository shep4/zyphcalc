"use client";

import { useMemo, useRef, useState } from "react";
import { CalendarClock, Check, ChevronDown, Minus, Scale, Target, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import { addDays, estimateMaintenance, localDateStr, MAINT_MIN_DAYS, MAINT_MIN_WEIGHINS, parseDate, r0, r1, sevenDayAverages, type Maintenance } from "@/lib/core/nutrition";
import { weeklySeries, weightStats } from "@/lib/core/insights";
import type { Profile } from "@/lib/core/types";
import { weightIn, weightOut } from "@/lib/core/units";
import { useStore } from "@/lib/data/store";
import { CountUp } from "./Dial";
import { Bar, Delta, fmt, num, Spark, useToast } from "./ui";

type Range = 7 | 30 | 90 | 365 | 0;
const RANGES: [Range, string][] = [
  [7, "1W"],
  [30, "1M"],
  [90, "3M"],
  [365, "1Y"],
  [0, "All"],
];
type Pt = { date: string; lb: number; avg: number };

function weekLabel(from: string, to: string): string {
  const a = parseDate(from);
  const b = parseDate(to);
  const m = (d: Date) => d.toLocaleDateString(undefined, { month: "short" });
  return a.getMonth() === b.getMonth() ? `${m(a)} ${a.getDate()}–${b.getDate()}` : `${m(a)} ${a.getDate()} – ${m(b)} ${b.getDate()}`;
}

/** Smooth line through points (Catmull-Rom → cubic Bézier). */
function smooth(pts: [number, number][]): string {
  if (pts.length < 3) return pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  return d;
}

/** Round axis steps (…0.5, 1, 2, 5, 10…) covering lo..hi in about `n` intervals. */
function niceTicks(lo: number, hi: number, n = 4): number[] {
  const span = Math.max(0.5, hi - lo);
  const raw = span / n;
  const step = [0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50].find((s) => s >= raw) ?? 100;
  const start = Math.floor(lo / step) * step;
  const out: number[] = [];
  for (let v = start; v <= hi + step * 0.999; v += step) out.push(Math.round(v * 100) / 100);
  return out;
}

const shortDate = (d: string) => parseDate(d).toLocaleDateString(undefined, { month: "short", day: "numeric" });

function Chart({ pts, goal, unit, unitLabel }: { pts: Pt[]; goal?: number; unit: (lb: number) => number; unitLabel: string }) {
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 440;
  const H = 272;
  const padL = 40;
  const padR = 14;
  const padT = 30;
  const padB = 28;
  const empty = pts.length === 0;
  const g = goal != null ? unit(goal) : undefined;

  const dataVals = empty ? (g != null ? [g + 6, g + 14] : [150, 160]) : pts.flatMap((p) => [unit(p.lb), unit(p.avg)]);
  const dLo = Math.min(...dataVals);
  const dHi = Math.max(...dataVals);
  const spread = Math.max(1.5, dHi - dLo);
  // only pull the goal into view when it's close — a far-off goal would flatten the trend line
  const goalNear = g != null && g >= dLo - spread - 2 && g <= dHi + spread + 2;
  const vals = goalNear ? dataVals.concat([g!]) : dataVals;
  const ticks = niceTicks(Math.min(...vals) - spread * 0.12, Math.max(...vals) + spread * 0.12);
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const t0 = empty ? 0 : parseDate(pts[0].date).getTime();
  const t1 = empty ? 1 : parseDate(pts[pts.length - 1].date).getTime();
  const x = (d: string) => (t1 === t0 ? (padL + W - padR) / 2 : padL + ((parseDate(d).getTime() - t0) / (t1 - t0)) * (W - padL - padR));
  const y = (v: number) => padT + (1 - (v - lo) / Math.max(0.0001, hi - lo)) * (H - padT - padB);
  const dense = pts.length > 45;
  const line = pts.length > 1 ? smooth(pts.map((p) => [x(p.date), y(unit(p.avg))])) : "";
  const area = line ? `${line} L${x(pts[pts.length - 1].date).toFixed(1)},${H - padB} L${x(pts[0].date).toFixed(1)},${H - padB} Z` : "";
  const rawLine = pts.length > 1 && !dense ? pts.map((p, i) => `${i ? "L" : "M"}${x(p.date).toFixed(1)},${y(unit(p.lb)).toFixed(1)}`).join(" ") : "";

  // date labels along the bottom: first, last and up to two in between
  const xt: string[] = [];
  if (pts.length === 1) xt.push(pts[0].date);
  else if (pts.length > 1) {
    const days = Math.round((t1 - t0) / 86400000);
    const n = days >= 21 ? 4 : days >= 6 ? 3 : 2;
    for (let i = 0; i < n; i++) xt.push(addDays(pts[0].date, Math.round((days * i) / (n - 1))));
  }

  // highest / lowest weigh-in in view
  let hiP: Pt | null = null;
  let loP: Pt | null = null;
  if (pts.length >= 4 && !dense) {
    for (const p of pts) {
      if (!hiP || p.lb > hiP.lb) hiP = p;
      if (!loP || p.lb < loP.lb) loP = p;
    }
    if (hiP && loP && hiP.lb - loP.lb < 0.3) hiP = loP = null;
  }

  function onMove(e: React.PointerEvent) {
    const svg = ref.current;
    if (!svg || pts.length === 0) return;
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    let best = 0;
    let bd = Infinity;
    pts.forEach((p, i) => {
      const d = Math.abs(x(p.date) - px);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    setHover(best);
  }

  const hp = pts.length ? (hover != null ? pts[Math.min(hover, pts.length - 1)] : pts[pts.length - 1]) : null;
  const tipX = hp ? Math.max(padL + 40, Math.min(W - padR - 40, x(hp.date))) : 0;
  const goalY = g == null ? 0 : goalNear ? y(g) : g < lo ? H - padB - 1 : padT + 1;

  return (
    <div>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="chart" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Weight trend chart">
        <defs>
          <linearGradient id="wline" gradientUnits="userSpaceOnUse" x1={padL} x2={W - padR} y1="0" y2="0">
            <stop offset="0" stopColor="#2dd4bf" />
            <stop offset="0.5" stopColor="#60a5fa" />
            <stop offset="1" stopColor="#a78bfa" />
          </linearGradient>
          <linearGradient id="warea" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="rgba(96,165,250,0.34)" />
            <stop offset="1" stopColor="rgba(96,165,250,0)" />
          </linearGradient>
        </defs>

        {ticks.map((tk) => (
          <g key={tk}>
            <line x1={padL} x2={W - padR} y1={y(tk)} y2={y(tk)} stroke="rgba(255,255,255,0.075)" strokeDasharray="2 5" />
            <text x={padL - 7} y={y(tk) + 4} fill="#8790ad" fontSize="11" textAnchor="end">
              {Number.isInteger(tk) ? tk : tk.toFixed(1)}
            </text>
          </g>
        ))}
        {xt.map((d, i) => (
          <text key={d + i} x={x(d)} y={H - 7} fill="#8790ad" fontSize="11" textAnchor={pts.length === 1 ? "middle" : i === 0 ? "start" : i === xt.length - 1 ? "end" : "middle"}>
            {shortDate(d)}
          </text>
        ))}

        {/* goal reference: on the scale when it is close, pinned to the edge with an arrow when it is not */}
        {g != null && (
          <g>
            <line x1={padL} x2={W - padR} y1={goalY} y2={goalY} stroke="#fbbf24" strokeWidth={goalNear ? 1.4 : 1.2} strokeDasharray={goalNear ? "6 5" : "2 6"} opacity={goalNear ? 0.85 : 0.6} />
            <rect x={padL + 4} y={goalNear ? goalY - 9 : g < lo ? goalY - 19 : goalY + 3} width={goalNear ? 62 : 74} height={17} rx={8.5} fill="#1c1a12" stroke="rgba(251,191,36,0.55)" />
            <text x={padL + 4 + (goalNear ? 31 : 37)} y={(goalNear ? goalY - 9 : g < lo ? goalY - 19 : goalY + 3) + 12} fill="#fbbf24" fontSize="10.5" fontWeight="700" textAnchor="middle">
              Goal {r1(g)}
              {goalNear ? "" : g < lo ? " ↓" : " ↑"}
            </text>
          </g>
        )}

        {area && <path d={area} fill="url(#warea)" />}
        {rawLine && <path d={rawLine} fill="none" stroke="rgba(195,201,222,0.3)" strokeWidth={1.2} strokeLinejoin="round" />}
        {line && <path d={line} fill="none" stroke="url(#wline)" strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round" style={{ filter: "drop-shadow(0 5px 9px rgba(96,165,250,0.4))" }} />}
        {pts.map((p) => (
          <circle key={p.date} cx={x(p.date)} cy={y(unit(p.lb))} r={dense ? 1.8 : 3.3} fill={dense ? "#c3c9de" : "#0b1020"} stroke={dense ? "none" : "#9fb4e8"} strokeWidth={1.5} opacity={dense ? 0.45 : 0.95} />
        ))}
        {hiP && loP && (
          <g fontSize="10" fontWeight="700" fill="#c3c9de">
            <text x={Math.max(padL + 14, Math.min(W - padR - 14, x(hiP.date)))} y={y(unit(hiP.lb)) - 8} textAnchor="middle">
              {r1(unit(hiP.lb))}
            </text>
            <text x={Math.max(padL + 14, Math.min(W - padR - 14, x(loP.date)))} y={y(unit(loP.lb)) + 16} textAnchor="middle">
              {r1(unit(loP.lb))}
            </text>
          </g>
        )}

        {hp && (
          <g>
            <line x1={x(hp.date)} x2={x(hp.date)} y1={padT - 4} y2={H - padB} stroke="rgba(255,255,255,0.22)" strokeDasharray="3 4" />
            <circle cx={x(hp.date)} cy={y(unit(hp.avg))} r={11} fill="#60a5fa" opacity={0.2} />
            <circle cx={x(hp.date)} cy={y(unit(hp.avg))} r={6} fill="#60a5fa" stroke="#05070e" strokeWidth={2.5} />
            <rect x={tipX - 40} y={1} width={80} height={21} rx={10.5} fill="#60a5fa" />
            <text x={tipX} y={15.5} fill="#04060c" fontSize="12" fontWeight="800" textAnchor="middle">
              {r1(unit(hp.avg))} {unitLabel}
            </text>
          </g>
        )}

        {pts.length < 2 && (
          <text x={(padL + W - padR) / 2} y={pts.length ? padT + 34 : (padT + H - padB) / 2 + 4} fill="#8790ad" fontSize="12.5" textAnchor="middle">
            {pts.length ? "One more weigh-in draws your trend line" : "Your trend appears after the first weigh-in"}
          </text>
        )}
      </svg>
      <div className="chart-foot">
        {hp ? (
          <span className="num">
            <b>{parseDate(hp.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</b> · weighed {r1(unit(hp.lb))} · 7-day avg {r1(unit(hp.avg))}
          </span>
        ) : (
          <span>No weigh-ins in this range</span>
        )}
        <span className="legend">
          <span>
            <i className="dot" style={{ background: "#0b1020", border: "1.5px solid #9fb4e8" }} /> weigh-in
          </span>
          <span>
            <i style={{ width: 16, height: 3, borderRadius: 3, background: "var(--brand)", display: "inline-block" }} /> 7-day avg
          </span>
        </span>
      </div>
    </div>
  );
}

/** The last dozen 7-day averages as a quiet line under the headline number. */
function HeroSpark({ values }: { values: number[] }) {
  const W = 320;
  const H = 46;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pts = values.map((v, i): [number, number] => [6 + (i / (values.length - 1)) * (W - 12), 8 + (1 - (v - lo) / Math.max(0.05, hi - lo)) * (H - 16)]);
  const end = pts[pts.length - 1];
  return (
    <svg className="hero-spark" viewBox={`0 0 ${W} ${H}`} aria-hidden>
      <defs>
        <linearGradient id="hsp" gradientUnits="userSpaceOnUse" x1="0" x2={W} y1="0" y2="0">
          <stop offset="0" stopColor="#22e3f2" />
          <stop offset="0.6" stopColor="#3b9bff" />
          <stop offset="1" stopColor="#9a6bff" />
        </linearGradient>
      </defs>
      <path d={smooth(pts)} fill="none" stroke="url(#hsp)" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" style={{ filter: "drop-shadow(0 0 5px rgba(56,170,255,0.7))" }} />
      {pts.map((q, i) => (
        <circle key={i} cx={q[0]} cy={q[1]} r={i === pts.length - 1 ? 0 : 2.6} fill="#5fd4ff" />
      ))}
      <circle cx={end[0]} cy={end[1]} r={7} fill="#3b9bff" opacity={0.3} />
      <circle cx={end[0]} cy={end[1]} r={3.6} fill="#fff" />
    </svg>
  );
}

function MaintenanceCard({ m, p }: { m: Maintenance; p: Profile }) {
  const u = p.weightUnit;
  return (
    <div className="card stack">
      <div className="row between">
        <h3>Maintenance calories</h3>
        <span className={`tag ${m.ok && m.confidence === "solid" ? "g" : "am"}`}>
          {m.ok ? (m.confidence === "solid" ? "estimate · solid" : "estimate · preliminary") : "not enough data"}
        </span>
      </div>
      {m.ok ? (
        <>
          <div className="display num">
            {fmt(r0(m.tdee))} <span className="small muted" style={{ letterSpacing: 0, fontWeight: 600 }}>kcal/day</span>
          </div>
          <div className="small dim num">
            Last {m.windowDays} days: {fmt(r0(m.avgIntake))} kcal average over {m.loggedDays} logged days, weight trend {m.lbPerWeek > 0 ? "+" : ""}
            {r1(weightOut(m.lbPerWeek, p))} {u}/week ({m.weighIns} weigh-ins over {m.spanDays} days).
          </div>
          <div className="grid3 num">
            {(u === "kg" ? [0.25, 0.5, 0.75] : [0.5, 1, 1.5]).map((rate) => (
              <div key={rate} className="subcard center">
                <div className="tiny muted">
                  −{rate} {u}/wk
                </div>
                <div className="bold">{fmt(r0(m.tdee - weightIn(rate, p) * 500))}</div>
              </div>
            ))}
          </div>
          {m.confidence === "preliminary" && (
            <div className="note est tiny">Preliminary: under 3 weeks of data. Expect this to move by a few hundred calories as more days come in.</div>
          )}
          {m.lightDays > 0 && (
            <div className="note est tiny">
              {m.lightDays} logged day{m.lightDays > 1 ? "s" : ""} under 1,200 kcal — if those days were only partly logged, this estimate reads low.
            </div>
          )}
        </>
      ) : (
        <>
          <div className="small dim">{m.reason}</div>
          <div className="stack-sm">
            <div>
              <div className="row between tiny muted">
                <span>Logged days (last 28)</span>
                <span className="num">
                  {m.loggedDays}/{MAINT_MIN_DAYS}
                </span>
              </div>
              <div className="mt-sm">
                <Bar thin value={m.loggedDays / MAINT_MIN_DAYS} />
              </div>
            </div>
            <div>
              <div className="row between tiny muted">
                <span>Weigh-ins (last 28)</span>
                <span className="num">
                  {m.weighIns}/{MAINT_MIN_WEIGHINS}
                </span>
              </div>
              <div className="mt-sm">
                <Bar thin value={m.weighIns / MAINT_MIN_WEIGHINS} />
              </div>
            </div>
          </div>
          <div className="tiny muted">
            How it works: average logged calories − (weight trend × 3,500 kcal per lb). It needs 2+ weeks of complete logging and morning
            weigh-ins before showing a number, and is marked solid after 3 weeks.
          </div>
        </>
      )}
    </div>
  );
}

export function Weight() {
  const { data, dispatch } = useStore();
  const toast = useToast();
  const p = data.profile;
  const u = p.weightUnit;
  const today = localDateStr();
  const [date, setDate] = useState(today);
  const existing = data.weights.find((w) => w.date === date);
  const [val, setVal] = useState(existing ? String(r1(weightOut(existing.lb, p))) : "");
  const [range, setRange] = useState<Range>(30);
  const [allHistory, setAllHistory] = useState(false);

  const series = useMemo(() => sevenDayAverages(data.weights), [data.weights]);
  const shown = range ? series.filter((s) => s.date >= addDays(today, -range + 1)) : series;
  const ws = weightStats(data.weights, data.settings);
  const weeks = useMemo(() => weeklySeries([], data.weights, today, 5, data.settings).filter((w) => w.weight != null).reverse().slice(0, 4), [data.weights, data.settings, today]);
  const m = estimateMaintenance(data.entries, data.weights, today);
  const W = (lb?: number) => (lb == null ? "—" : r1(weightOut(lb, p)));
  const v = num(val);
  const lbVal = v != null ? weightIn(v, p) : undefined;
  const TrendIcon = ws.trend === "down" ? TrendingDown : ws.trend === "up" ? TrendingUp : Minus;
  const goalDir = ws.goal != null && ws.start != null ? Math.sign(ws.goal - ws.start) : 0;
  const trendGood = ws.weeklyRate != null && goalDir !== 0 && Math.sign(ws.weeklyRate) === goalDir;
  const goodWhen = goalDir < 0 ? "down" : goalDir > 0 ? "up" : null;
  const toneOf = (delta: number) => (goalDir === 0 || Math.abs(delta) < 0.05 ? "" : Math.sign(delta) === goalDir ? "ok" : "warn");
  const last = series[series.length - 1];
  const todayLogged = data.weights.some((w) => w.date === today);

  // when the goal would be reached at the current weekly rate (a projection, not a promise)
  let eta: string | null = null;
  if (ws.toGo != null && ws.weeklyRate != null && Math.abs(ws.toGo) > 0.2 && Math.abs(ws.weeklyRate) >= 0.1 && Math.sign(-ws.toGo) === Math.sign(ws.weeklyRate)) {
    const wk = Math.abs(ws.toGo / ws.weeklyRate);
    if (wk <= 104) eta = parseDate(addDays(today, Math.round(wk * 7))).toLocaleDateString(undefined, { month: "short", day: "numeric", year: wk > 40 ? "numeric" : undefined });
  }

  // selected range at a glance
  const rs = shown.length
    ? {
        change: shown.length > 1 ? shown[shown.length - 1].avg - shown[0].avg : null,
        low: Math.min(...shown.map((s) => s.lb)),
        high: Math.max(...shown.map((s) => s.lb)),
        n: shown.length,
      }
    : null;

  // history: newest first, grouped by month, each weigh-in compared with the one before it
  const months = useMemo(() => {
    const rows = series.map((s, i) => ({ ...s, delta: i > 0 ? s.lb - series[i - 1].lb : null })).reverse();
    const out: { key: string; rows: typeof rows; avg: number; change: number | null }[] = [];
    for (const r of rows) {
      const key = r.date.slice(0, 7);
      const cur = out[out.length - 1];
      if (cur && cur.key === key) cur.rows.push(r);
      else out.push({ key, rows: [r], avg: 0, change: null });
    }
    for (const mo of out) {
      mo.avg = mo.rows.reduce((a, r) => a + r.lb, 0) / mo.rows.length;
      mo.change = mo.rows.length > 1 ? mo.rows[0].avg - mo.rows[mo.rows.length - 1].avg : null;
    }
    return out;
  }, [series]);
  const HISTORY_PREVIEW = 10;
  let budget = allHistory ? Infinity : HISTORY_PREVIEW;

  return (
    <div>
      <div className="page-title">Weight</div>
      <div className="cols">
        <div className="stagger">
          <div className="card hero">
            <div className="w-head">
              <div>
                <div className="eyebrow">7-day average</div>
                <div className="display num" style={{ marginTop: 8, fontSize: 52, whiteSpace: "nowrap" }}>
                  {ws.current == null ? "—" : <CountUp value={weightOut(ws.current, p)} digits={1} />} <span style={{ fontSize: 18, fontWeight: 650, letterSpacing: 0 }} className="muted">{u}</span>
                </div>
              </div>
              {ws.weeklyRate != null ? (
                <div className="right">
                  <div className={`row bold ${ws.trend === "flat" ? "dim" : trendGood ? "ok" : "warn"}`} style={{ gap: 4, justifyContent: "flex-end", fontSize: 15, whiteSpace: "nowrap" }}>
                    <TrendIcon size={18} />
                    {ws.weeklyRate > 0 ? "+" : ""}
                    {r1(weightOut(ws.weeklyRate, p))} {u}/wk
                  </div>
                  <div className="tiny muted">vs a week ago</div>
                </div>
              ) : (
                series.length > 0 && <div className="tiny muted right" style={{ maxWidth: 120 }}>Weekly rate appears after a week of weigh-ins</div>
              )}
            </div>

            {series.length >= 3 && <HeroSpark values={series.slice(-12).map((x) => weightOut(x.avg, p))} />}
            {series.length === 0 && (
              <div className="small dim" style={{ marginTop: 12, lineHeight: 1.45 }}>
                Your first morning weigh-in starts the trend. After a week you get a 7-day average, a weekly rate{ws.goal != null ? ` and a projected date for ${W(ws.goal)} ${u}` : ""}.
              </div>
            )}
            <div className="macro-tiles" style={series.length === 0 ? { display: "none" } : undefined}>
              <div className="mtile plain">
                <div className="eyebrow">Latest</div>
                <div className="val num">{W(ws.latest)}</div>
                <div className="foot">{last ? (last.date === today ? "today" : shortDate(last.date)) : "no weigh-ins"}</div>
              </div>
              <div className="mtile plain">
                <div className="eyebrow">Change</div>
                <div className={`val num ${ws.change != null ? toneOf(ws.change) : ""}`}>{ws.change == null ? "—" : `${ws.change > 0 ? "+" : ""}${r1(weightOut(ws.change, p))}`}</div>
                <div className="foot num">{ws.start != null ? `from ${W(ws.start)}` : "—"}</div>
              </div>
              <div className="mtile plain">
                <div className="eyebrow">To goal</div>
                <div className="val num">{ws.toGo == null ? "—" : r1(Math.abs(weightOut(ws.toGo, p)))}</div>
                <div className="foot num">{ws.goal != null ? `goal ${W(ws.goal)}` : "not set"}</div>
              </div>
            </div>

            {ws.goal != null && ws.progress != null ? (
              <div className="goaltrack">
                <div className="gt-bar">
                  <i style={{ width: `${ws.progress * 100}%` }} />
                  <b style={{ left: `${ws.progress * 100}%` }} />
                </div>
                <div className="row between tiny muted num" style={{ marginTop: 8 }}>
                  <span>Start {W(ws.start)}</span>
                  <span className="row" style={{ gap: 5, color: "var(--text-2)", fontWeight: 650 }}>
                    <Target size={13} /> {r0(ws.progress * 100)}% to goal
                  </span>
                  <span>Goal {W(ws.goal)}</span>
                </div>
                {eta && (
                  <div className="eta num">
                    <CalendarClock />
                    <span>
                      At {r1(Math.abs(weightOut(ws.weeklyRate!, p)))} {u}/wk you reach {W(ws.goal)} {u} around <b>{eta}</b>
                    </span>
                  </div>
                )}
              </div>
            ) : (
              ws.goal == null && <div className="tiny muted mt">Set a goal weight on the Targets tab to see progress and a projected date.</div>
            )}
          </div>

          <div className="card stack">
            <div className="row">
              <div className="icon-tile" style={todayLogged ? { color: "var(--green)" } : undefined}>
                {todayLogged ? <Check /> : <Scale />}
              </div>
              <div className="grow">
                <h3>{todayLogged ? "Weighed in today" : "Morning weigh-in"}</h3>
                <div className="tiny muted">{todayLogged ? "Change it below, or pick another date to back-fill." : "After the bathroom, before food or water."}</div>
              </div>
            </div>
            <div className="grid2">
              <label className="field">
                <span>Date</span>
                <input
                  className="input"
                  type="date"
                  value={date}
                  max={today}
                  onChange={(e) => {
                    setDate(e.target.value);
                    const w = data.weights.find((x) => x.date === e.target.value);
                    setVal(w ? String(r1(weightOut(w.lb, p))) : "");
                  }}
                />
              </label>
              <label className="field">
                <span>Weight</span>
                <div className="suffix">
                  <input className="input num" inputMode="decimal" enterKeyHint="done" value={val} onChange={(e) => setVal(e.target.value)} placeholder={u === "kg" ? "97.7" : "215.4"} />
                  <em>{u}</em>
                </div>
              </label>
            </div>
            <button
              className="btn primary lg block"
              disabled={!(lbVal && lbVal > 50 && lbVal < 1000)}
              onClick={() => {
                dispatch({ type: "setWeight", date, lb: Math.round(lbVal! * 100) / 100 });
                toast(existing ? "Weight updated" : "Weight saved");
              }}
            >
              {existing ? "Update" : "Save"} weight
            </button>
          </div>

          <div className="card">
            <div className="row between" style={{ marginBottom: 10 }}>
              <h3>Trend</h3>
              <div className="tabs compact">
                {RANGES.map(([r, label]) => (
                  <button key={r} className={`tab ${range === r ? "on" : ""}`} aria-pressed={range === r} onClick={() => setRange(r)}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="range-stats num">
              <div>
                <span>Change</span>
                <b className={rs?.change != null ? toneOf(rs.change) : ""}>{rs?.change == null ? "—" : `${rs.change > 0 ? "+" : ""}${r1(weightOut(rs.change, p))}`}</b>
              </div>
              <div>
                <span>Low</span>
                <b>{rs ? W(rs.low) : "—"}</b>
              </div>
              <div>
                <span>High</span>
                <b>{rs ? W(rs.high) : "—"}</b>
              </div>
              <div>
                <span>Weigh-ins</span>
                <b>{rs ? rs.n : 0}</b>
              </div>
            </div>
            <Chart pts={shown} goal={ws.goal} unit={(lb) => weightOut(lb, p)} unitLabel={u} />
            <div className="tiny muted mt-sm">Daily numbers swing with water and salt. The coloured line is your 7-day average — the real trend.</div>
          </div>
        </div>

        <div className="stagger">
          {weeks.length > 0 && (
            <div className="card">
              <h3>By week</h3>
              {weeks.map((w, i) => (
                <div className="wk" key={w.to}>
                  <Spark values={w.weights.map((lb) => weightOut(lb, p))} width={76} />
                  <div className="grow">
                    <div className="row" style={{ gap: 8, alignItems: "baseline" }}>
                      <span className="kpi num">{r1(weightOut(w.weight!, p))}</span>
                      <span className="tiny muted" style={{ whiteSpace: "nowrap" }}>{u} avg</span>
                    </div>
                    <div className="tiny muted sub">
                      {i === 0 ? "This week" : weekLabel(w.from, w.to)} · {w.weights.length} weigh-in{w.weights.length === 1 ? "" : "s"}
                    </div>
                  </div>
                  {w.weightDelta != null ? <Delta value={weightOut(w.weightDelta, p)} unit={` ${u}`} digits={1} goodWhen={goodWhen} /> : <span className="tiny muted">—</span>}
                </div>
              ))}
              <div className="tiny muted mt-sm">Each week&apos;s average compared with the week before.</div>
            </div>
          )}

          <MaintenanceCard m={m} p={p} />

          {series.length > 0 && (
            <div className="card">
              <div className="row between">
                <h3>History</h3>
                <span className="tiny muted num">{series.length} weigh-in{series.length === 1 ? "" : "s"}</span>
              </div>
              {months.map((mo) => {
                if (budget <= 0) return null;
                const rows = mo.rows.slice(0, budget);
                budget -= rows.length;
                return (
                  <div key={mo.key}>
                    <div className="month-head num">
                      <span>{parseDate(mo.key + "-01").toLocaleDateString(undefined, { month: "long", year: "numeric" })}</span>
                      <span>
                        avg {r1(weightOut(mo.avg, p))}
                        {mo.change != null && (
                          <b className={toneOf(mo.change)}>
                            {" "}
                            {mo.change > 0 ? "+" : ""}
                            {r1(weightOut(mo.change, p))}
                          </b>
                        )}
                      </span>
                    </div>
                    {rows.map((s) => (
                      <div className="wrow" key={s.date}>
                        <div className="grow small">{parseDate(s.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</div>
                        <div className={`tiny num d ${s.delta != null ? toneOf(s.delta) : ""}`}>{s.delta == null || Math.abs(s.delta) < 0.05 ? "" : `${s.delta > 0 ? "▲" : "▼"} ${r1(Math.abs(weightOut(s.delta, p)))}`}</div>
                        <div className="num bold w">{r1(weightOut(s.lb, p))}</div>
                        <div className="tiny muted num a">avg {r1(weightOut(s.avg, p))}</div>
                        <button
                          className="iconbtn sm ghost"
                          aria-label="Delete weigh-in"
                          onClick={() => {
                            const lb = s.lb;
                            dispatch({ type: "setWeight", date: s.date, lb: null });
                            toast("Weigh-in deleted", { label: "Undo", run: () => dispatch({ type: "setWeight", date: s.date, lb }) });
                          }}
                        >
                          <Trash2 />
                        </button>
                      </div>
                    ))}
                  </div>
                );
              })}
              {series.length > HISTORY_PREVIEW && (
                <button className="btn sm ghost block muted mt-sm" onClick={() => setAllHistory(!allHistory)}>
                  <ChevronDown style={allHistory ? { transform: "rotate(180deg)" } : undefined} /> {allHistory ? "Show less" : `Show all ${series.length}`}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
