"use client";

import { useMemo, useRef, useState } from "react";
import { Minus, Scale, Target, Trash2, TrendingDown, TrendingUp } from "lucide-react";
import { addDays, estimateMaintenance, localDateStr, MAINT_MIN_DAYS, MAINT_MIN_WEIGHINS, parseDate, r0, r1, sevenDayAverages } from "@/lib/core/nutrition";
import { weightStats } from "@/lib/core/insights";
import { weightIn, weightOut } from "@/lib/core/units";
import { useStore } from "@/lib/data/store";
import { Bar, fmt, num, Stat, useToast } from "./ui";

type Range = 7 | 30 | 90 | 0;

function Chart({ pts, goal, unit }: { pts: { date: string; lb: number; avg: number }[]; goal?: number; unit: (lb: number) => number }) {
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = 220;
  const padL = 36;
  const padR = 10;
  const padT = 14;
  const padB = 22;
  if (pts.length < 2) return <div className="empty">Log at least two weigh-ins to see your trend.</div>;
  const dataVals = pts.flatMap((p) => [unit(p.lb), unit(p.avg)]);
  const dLo = Math.min(...dataVals);
  const dHi = Math.max(...dataVals);
  // only pull the goal into view when it's close — a far-off goal would flatten the trend line
  const goalNear = goal != null && unit(goal) >= dLo - (dHi - dLo) - 2 && unit(goal) <= dHi + (dHi - dLo) + 2;
  const vals = goalNear ? dataVals.concat([unit(goal!)]) : dataVals;
  const lo = Math.floor(Math.min(...vals) - 0.5);
  const hi = Math.ceil(Math.max(...vals) + 0.5);
  const t0 = parseDate(pts[0].date).getTime();
  const t1 = parseDate(pts[pts.length - 1].date).getTime();
  const x = (d: string) => padL + ((parseDate(d).getTime() - t0) / Math.max(1, t1 - t0)) * (W - padL - padR);
  const y = (v: number) => padT + (1 - (v - lo) / Math.max(0.0001, hi - lo)) * (H - padT - padB);
  const avgPath = pts.map((p, i) => `${i ? "L" : "M"}${x(p.date).toFixed(1)},${y(unit(p.avg)).toFixed(1)}`).join(" ");
  const area = `${avgPath} L${x(pts[pts.length - 1].date).toFixed(1)},${H - padB} L${padL},${H - padB} Z`;
  const ticks = [lo, (lo + hi) / 2, hi];

  function onMove(e: React.PointerEvent) {
    const svg = ref.current;
    if (!svg) return;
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

  const hp = hover != null ? pts[hover] : null;
  return (
    <div style={{ position: "relative" }}>
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="chart"
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
        aria-label="Weight trend chart"
      >
        <defs>
          <linearGradient id="wline" x1="0" x2="1">
            <stop offset="0" stopColor="#2dd4bf" />
            <stop offset="0.5" stopColor="#60a5fa" />
            <stop offset="1" stopColor="#a78bfa" />
          </linearGradient>
          <linearGradient id="warea" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="rgba(96,165,250,0.25)" />
            <stop offset="1" stopColor="rgba(96,165,250,0)" />
          </linearGradient>
        </defs>
        {ticks.map((tk) => (
          <g key={tk}>
            <line x1={padL} x2={W - padR} y1={y(tk)} y2={y(tk)} stroke="rgba(255,255,255,0.06)" />
            <text x={padL - 6} y={y(tk) + 4} fill="#8790ad" fontSize="11" textAnchor="end">
              {r1(tk)}
            </text>
          </g>
        ))}
        {goal != null && !goalNear && (
          <text x={W - padR} y={unit(goal) < lo ? H - padB - 6 : padT + 10} fill="#fbbf24" fontSize="11" textAnchor="end" opacity="0.85">
            goal {r1(unit(goal))} {unit(goal) < lo ? "↓" : "↑"}
          </text>
        )}
        {goal != null && goalNear && (
          <g>
            <line x1={padL} x2={W - padR} y1={y(unit(goal))} y2={y(unit(goal))} stroke="#fbbf24" strokeDasharray="5 5" opacity="0.7" />
            <text x={W - padR} y={y(unit(goal)) - 5} fill="#fbbf24" fontSize="11" textAnchor="end">
              goal
            </text>
          </g>
        )}
        <path d={area} fill="url(#warea)" />
        {pts.map((p) => (
          <circle key={p.date} cx={x(p.date)} cy={y(unit(p.lb))} r={pts.length > 60 ? 2 : 3.2} fill="#c3c9de" opacity={0.45} />
        ))}
        <path d={avgPath} fill="none" stroke="url(#wline)" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round" />
        {hp && (
          <g>
            <line x1={x(hp.date)} x2={x(hp.date)} y1={padT} y2={H - padB} stroke="rgba(255,255,255,0.25)" />
            <circle cx={x(hp.date)} cy={y(unit(hp.avg))} r={5} fill="#60a5fa" stroke="#05070e" strokeWidth={2} />
          </g>
        )}
        <text x={padL} y={H - 5} fill="#8790ad" fontSize="11">
          {parseDate(pts[0].date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
        </text>
        <text x={W - padR} y={H - 5} fill="#8790ad" fontSize="11" textAnchor="end">
          {parseDate(pts[pts.length - 1].date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
        </text>
      </svg>
      {hp && (
        <div className="chart-tip" style={{ left: `${(x(hp.date) / W) * 100}%`, top: `${(y(unit(hp.avg)) / H) * 100}%` }}>
          <b>{parseDate(hp.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</b> · {r1(unit(hp.lb))} · avg {r1(unit(hp.avg))}
        </div>
      )}
      <div className="row tiny muted mt-sm" style={{ gap: 14 }}>
        <span className="row" style={{ gap: 5 }}>
          <span className="dot" style={{ background: "#c3c9de", opacity: 0.6 }} /> daily weigh-in
        </span>
        <span className="row" style={{ gap: 5 }}>
          <span style={{ width: 16, height: 3, borderRadius: 3, background: "var(--brand)", display: "inline-block" }} /> 7-day average (trend)
        </span>
      </div>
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

  const series = useMemo(() => sevenDayAverages(data.weights), [data.weights]);
  const shown = range ? series.filter((s) => s.date >= addDays(today, -range + 1)) : series;
  const ws = weightStats(data.weights, data.settings);
  const m = estimateMaintenance(data.entries, data.weights, today);
  const W = (lb?: number) => (lb == null ? "—" : r1(weightOut(lb, p)));
  const v = num(val);
  const lbVal = v != null ? weightIn(v, p) : undefined;
  const TrendIcon = ws.trend === "down" ? TrendingDown : ws.trend === "up" ? TrendingUp : Minus;
  const goalDir = ws.goal != null && ws.start != null ? Math.sign(ws.goal - ws.start) : 0;
  const trendGood = ws.weeklyRate != null && goalDir !== 0 && Math.sign(ws.weeklyRate) === goalDir;

  return (
    <div>
      <div className="page-title">Weight</div>
      <div className="cols">
        <div className="stagger">
          <div className="card hero">
            <div className="row between">
              <div>
                <div className="label">Current trend (7-day avg)</div>
                <div className="big num" style={{ marginTop: 4 }}>
                  {W(ws.current)} <span className="small muted">{u}</span>
                </div>
              </div>
              {ws.weeklyRate != null && (
                <div className="right">
                  <div className={`row bold ${ws.trend === "flat" ? "dim" : trendGood ? "ok" : "warn"}`} style={{ gap: 4, justifyContent: "flex-end" }}>
                    <TrendIcon size={18} />
                    {ws.weeklyRate > 0 ? "+" : ""}
                    {r1(weightOut(ws.weeklyRate, p))} {u}/wk
                  </div>
                  <div className="tiny muted">vs a week ago</div>
                </div>
              )}
            </div>
            <div className="grid3 mt">
              <Stat label="Start" value={W(ws.start)} />
              <Stat label="Change" value={ws.change == null ? "—" : `${ws.change > 0 ? "+" : ""}${r1(weightOut(ws.change, p))}`} />
              <Stat label="Goal" value={W(ws.goal)} />
            </div>
            {ws.goal != null && ws.progress != null && (
              <div className="mt">
                <div className="row between tiny muted" style={{ marginBottom: 6 }}>
                  <span className="row" style={{ gap: 5 }}>
                    <Target size={13} /> {r0(ws.progress * 100)}% to goal
                  </span>
                  <span>{ws.toGo != null ? `${r1(Math.abs(weightOut(ws.toGo, p)))} ${u} to go` : ""}</span>
                </div>
                <Bar value={ws.progress} />
              </div>
            )}
            {ws.goal == null && <div className="tiny muted mt">Set a goal weight on the Targets tab to track progress.</div>}
          </div>

          <div className="card">
            <div className="row between">
              <h3>Trend</h3>
              <div className="tabs" style={{ padding: 3 }}>
                {([7, 30, 90, 0] as Range[]).map((r) => (
                  <button key={r} className={`tab ${range === r ? "on" : ""}`} style={{ padding: "5px 10px", fontSize: 12.5 }} onClick={() => setRange(r)}>
                    {r === 7 ? "1W" : r === 30 ? "1M" : r === 90 ? "3M" : "All"}
                  </button>
                ))}
              </div>
            </div>
            <div className="mt">
              <Chart pts={shown} goal={ws.goal} unit={(lb) => weightOut(lb, p)} />
            </div>
            <div className="tiny muted mt-sm">Daily numbers swing 2–4 {u} from water and salt. The line is the real trend.</div>
          </div>
        </div>

        <div className="stagger">
          <div className="card stack">
            <div className="row">
              <div className="icon-tile">
                <Scale />
              </div>
              <div className="grow">
                <h3>Morning weigh-in</h3>
                <div className="tiny muted">After the bathroom, before food or water.</div>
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
                  <input className="input num" inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} placeholder={u === "kg" ? "97.7" : "215.4"} />
                  <em>{u}</em>
                </div>
              </label>
            </div>
            <button
              className="btn primary block"
              disabled={!(lbVal && lbVal > 50 && lbVal < 1000)}
              onClick={() => {
                dispatch({ type: "setWeight", date, lb: Math.round(lbVal! * 100) / 100 });
                toast(existing ? "Weight updated" : "Weight saved");
              }}
            >
              {existing ? "Update" : "Save"} weight
            </button>
          </div>

          <div className="card stack">
            <div className="row between">
              <h3>Maintenance calories</h3>
              <span className={`tag ${m.ok && m.confidence === "solid" ? "g" : "am"}`}>
                {m.ok ? (m.confidence === "solid" ? "estimate · solid" : "estimate · preliminary") : "not enough data"}
              </span>
            </div>
            {m.ok ? (
              <>
                <div className="big num">
                  {fmt(r0(m.tdee))} <span className="small muted">kcal/day</span>
                </div>
                <div className="small dim num">
                  Last {m.windowDays} days: {fmt(r0(m.avgIntake))} kcal average over {m.loggedDays} logged days, weight trend{" "}
                  {m.lbPerWeek > 0 ? "+" : ""}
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

          {series.length > 0 && (
            <div className="card">
              <h3>History</h3>
              <div className="mt-sm">
                {[...series]
                  .reverse()
                  .slice(0, 45)
                  .map((s) => (
                    <div className="entry" key={s.date} style={{ cursor: "default" }}>
                      <div className="grow small">
                        {parseDate(s.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                      </div>
                      <div className="num bold">{r1(weightOut(s.lb, p))}</div>
                      <div className="tiny muted num" style={{ width: 74, textAlign: "right" }}>
                        avg {r1(weightOut(s.avg, p))}
                      </div>
                      <button
                        className="iconbtn sm"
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
