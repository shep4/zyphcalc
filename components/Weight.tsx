"use client";

import { useState } from "react";
import { estimateMaintenance, localDateStr, parseDate, r0, r1, sevenDayAverages } from "@/lib/nutrition";
import { useStore } from "@/lib/store";
import { num } from "./ui";

function Chart({ pts }: { pts: { date: string; lb: number; avg: number }[] }) {
  if (pts.length < 2) return null;
  const W = 520;
  const H = 150;
  const pad = 10;
  const all = pts.flatMap((p) => [p.lb, p.avg]);
  const min = Math.min(...all) - 0.5;
  const max = Math.max(...all) + 0.5;
  const t0 = parseDate(pts[0].date).getTime();
  const t1 = parseDate(pts[pts.length - 1].date).getTime();
  const x = (d: string) => pad + ((parseDate(d).getTime() - t0) / Math.max(1, t1 - t0)) * (W - pad * 2);
  const y = (v: number) => pad + (1 - (v - min) / (max - min)) * (H - pad * 2);
  const avgPath = pts.map((p, i) => `${i ? "L" : "M"}${x(p.date).toFixed(1)},${y(p.avg).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: "auto", display: "block" }} aria-label="Weight trend chart">
      <defs>
        <linearGradient id="wg" x1="0" x2="1">
          <stop offset="0" stopColor="#34d399" />
          <stop offset="0.5" stopColor="#60a5fa" />
          <stop offset="1" stopColor="#a78bfa" />
        </linearGradient>
      </defs>
      {pts.map((p) => (
        <circle key={p.date} cx={x(p.date)} cy={y(p.lb)} r={3} fill="#8a93b0" opacity={0.55} />
      ))}
      <path d={avgPath} fill="none" stroke="url(#wg)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
      <text x={pad} y={12} fill="#8a93b0" fontSize="11">
        {r1(max - 0.5)}
      </text>
      <text x={pad} y={H - 2} fill="#8a93b0" fontSize="11">
        {r1(min + 0.5)}
      </text>
    </svg>
  );
}

export function Weight() {
  const { data, dispatch } = useStore();
  const today = localDateStr();
  const [date, setDate] = useState(today);
  const existing = data.weights.find((w) => w.date === date);
  const [lb, setLb] = useState(existing ? String(existing.lb) : "");

  const series = sevenDayAverages(data.weights);
  const recent = series.slice(-45);
  const last = series[series.length - 1];
  const weekAgo = last ? series.filter((s) => s.date <= dateMinus(last.date, 7)).pop() : undefined;
  const m = estimateMaintenance(data.entries, data.weights, today);

  return (
    <div>
      <div className="card stack">
        <h3>Morning weigh-in</h3>
        <div className="small muted">After the bathroom, before food or water. Daily numbers bounce 2–4 lb; the 7-day average is what counts.</div>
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
                setLb(w ? String(w.lb) : "");
              }}
            />
          </label>
          <label className="field">
            <span>Weight (lb)</span>
            <input className="input num" inputMode="decimal" value={lb} onChange={(e) => setLb(e.target.value)} placeholder="215.4" />
          </label>
        </div>
        <button
          className="btn primary block"
          disabled={!(num(lb) && num(lb)! > 50 && num(lb)! < 700)}
          onClick={() => dispatch({ type: "setWeight", date, lb: num(lb)! })}
        >
          {existing ? "Update" : "Save"} weight
        </button>
      </div>

      {last && (
        <div className="card">
          <div className="grid3 num">
            <div>
              <div className="small muted">Latest</div>
              <div style={{ fontSize: 22, fontWeight: 800 }}>{r1(last.lb)}</div>
            </div>
            <div>
              <div className="small muted">7-day avg</div>
              <div style={{ fontSize: 22, fontWeight: 800 }}>{r1(last.avg)}</div>
            </div>
            <div>
              <div className="small muted">vs week ago</div>
              <div style={{ fontSize: 22, fontWeight: 800 }}>
                {weekAgo ? `${last.avg - weekAgo.avg > 0 ? "+" : ""}${r1(last.avg - weekAgo.avg)}` : "—"}
              </div>
            </div>
          </div>
          <div className="mt">
            <Chart pts={recent} />
          </div>
        </div>
      )}

      <div className="card stack">
        <h3>Your real maintenance</h3>
        {m.ok ? (
          <>
            <div className="big num">{r0(m.tdee).toLocaleString()} <span className="small muted">kcal/day</span></div>
            <div className="small muted num">
              Last {m.windowDays} days: you averaged {r0(m.avgIntake).toLocaleString()} kcal on {m.loggedDays} logged days and your
              weight trend is {m.lbPerWeek > 0 ? "+" : ""}
              {r1(m.lbPerWeek)} lb/week ({m.weighIns} weigh-ins).
            </div>
            <div className="grid3 num">
              {[0.5, 1, 1.5].map((rate) => (
                <div key={rate} className="note center">
                  <div className="tiny">−{rate} lb/wk</div>
                  <div style={{ fontWeight: 800, fontSize: 16, color: "var(--text)" }}>{r0(m.tdee - rate * 500).toLocaleString()}</div>
                </div>
              ))}
            </div>
            <div className="tiny muted">
              Only as accurate as your logging. Days you didn&apos;t log are left out, so skipping the bad days makes this read high.
            </div>
          </>
        ) : (
          <>
            <div className="small muted">{m.reason}</div>
            <div className="tiny muted">
              How it works: average logged calories − (weight trend × 3,500 kcal per lb). Needs about 2–3 weeks of honest logging
              plus morning weigh-ins. Progress: {m.loggedDays}/10 logged days · {m.weighIns}/6 weigh-ins.
            </div>
          </>
        )}
      </div>

      {series.length > 0 && (
        <div className="card">
          <h3>History</h3>
          {[...series].reverse().slice(0, 60).map((s) => (
            <div className="entry" key={s.date}>
              <div className="grow small">
                {parseDate(s.date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
              </div>
              <div className="num" style={{ fontWeight: 700 }}>{r1(s.lb)}</div>
              <div className="small muted num" style={{ width: 70, textAlign: "right" }}>avg {r1(s.avg)}</div>
              <button className="btn sm ghost" onClick={() => dispatch({ type: "setWeight", date: s.date, lb: null })} aria-label="Delete">
                ×
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function dateMinus(d: string, n: number): string {
  const x = parseDate(d);
  x.setDate(x.getDate() - n);
  return localDateStr(x);
}
