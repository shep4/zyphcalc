"use client";

import { useState } from "react";
import { BarChart3, ChevronRight, Flame, Scale } from "lucide-react";
import { compareWeeks, report, streak, weeklySeries } from "@/lib/core/insights";
import { localDateStr, parseDate, r0, r1, resolveTargets } from "@/lib/core/nutrition";
import { waterOut, weightOut } from "@/lib/core/units";
import { useStore } from "@/lib/data/store";
import { Delta, fmt, Ring, Sheet } from "./ui";

function barColor(kcal: number, target: number, logged: boolean): string {
  if (!logged) return "rgba(255,255,255,0.07)";
  if (Math.abs(kcal - target) <= target * 0.1) return "linear-gradient(180deg, #60a5fa, #2dd4bf)";
  return kcal > target ? "rgba(248,113,113,0.75)" : "rgba(167,139,250,0.65)";
}

const IN_PROGRESS = "repeating-linear-gradient(135deg, rgba(96,165,250,0.5) 0 5px, rgba(96,165,250,0.2) 5px 10px)";

const shortDate = (d: string) => parseDate(d).toLocaleDateString(undefined, { month: "short", day: "numeric" });

export function WeekCard({ date }: { date: string }) {
  const { data } = useStore();
  const [open, setOpen] = useState(false);
  const today = localDateStr();
  const r = report(data.entries, data.water, date, 7, data.settings, today);
  const st = streak(data.entries, today);
  const target = data.settings.kcal;
  const max = Math.max(target * 1.25, ...r.days.map((d) => d.macros.kcal), 1);
  return (
    <>
      <button className="card" style={{ width: "100%", textAlign: "left", cursor: "pointer", color: "inherit" }} onClick={() => setOpen(true)}>
        <div className="row">
          <div className="icon-tile">
            <BarChart3 />
          </div>
          <div className="grow">
            <h3>This week</h3>
            <div className="tiny muted num">
              {r.loggedDays ? `${fmt(r0(r.avg.kcal))} kcal avg · ${r0(r.avg.protein)} g protein · ${r.daysOnTarget}/${r.countedDays} on target` : "No complete days logged yet"}
            </div>
          </div>
          <div className="row tiny bold" style={{ gap: 4, color: st.current ? "var(--amber)" : "var(--muted)" }}>
            <Flame size={16} />
            {st.current}
          </div>
          <ChevronRight size={18} className="muted" />
        </div>
        <div className="row mt" style={{ alignItems: "flex-end", gap: 6, height: 46, position: "relative" }}>
          <div style={{ position: "absolute", left: 0, right: 0, bottom: `${(target / max) * 100}%`, borderTop: "1px dashed rgba(255,255,255,0.22)" }} />
          {r.days.map((d) => (
            <div key={d.date} className="grow" style={{ height: "100%", display: "flex", alignItems: "flex-end" }}>
              <div style={{ width: "100%", height: `${Math.max(d.logged ? 8 : 4, (d.macros.kcal / max) * 100)}%`, borderRadius: 6, background: d.inProgress ? IN_PROGRESS : barColor(d.macros.kcal, target, d.logged) }} />
            </div>
          ))}
        </div>
      </button>
      {open && <ReportSheet onClose={() => setOpen(false)} end={date} />}
    </>
  );
}

function StatTile({ label, value, sub, delta, cls }: { label: string; value: string; sub?: string; delta?: React.ReactNode; cls?: string }) {
  return (
    <div className="subcard">
      <span className="eyebrow">{label}</span>
      <div className={`kpi num ${cls ?? ""}`} style={{ marginTop: 6 }}>{value}</div>
      {sub && <div className="tiny muted" style={{ marginTop: 2 }}>{sub}</div>}
      {delta && <div style={{ marginTop: 7 }}>{delta}</div>}
    </div>
  );
}

export function ReportSheet({ onClose, end }: { onClose: () => void; end: string }) {
  const { data } = useStore();
  const [len, setLen] = useState<7 | 30>(7);
  const s = data.settings;
  const p = data.profile;
  const t = resolveTargets(s);
  const today = localDateStr();
  const cmp = compareWeeks(data.entries, data.water, data.weights, end, s, today);
  const r = len === 7 ? cmp.cur : report(data.entries, data.water, end, 30, s, today);
  const weeks = weeklySeries(data.entries, data.weights, end, 4, s, today);
  const st = streak(data.entries, today);
  const hasToday = r.days.some((x) => x.inProgress);
  const max = Math.max(t.kcal * 1.25, ...r.days.map((d) => d.macros.kcal), 1);
  const d = len === 7 ? cmp.delta : null;
  const onTargetShare = r.countedDays ? r.daysOnTarget / r.countedDays : 0;
  const goalDir = s.goalWeight != null && cmp.weight.cur != null ? (s.goalWeight < cmp.weight.cur ? "down" : "up") : null;
  const wkMax = Math.max(t.kcal * 1.15, ...weeks.map((w) => w.avgKcal), 1);

  return (
    <Sheet title="Nutrition report" onClose={onClose} tall>
      <div className="stack">
        <div className="tabs">
          <button className={`tab ${len === 7 ? "on" : ""}`} onClick={() => setLen(7)}>
            Week
          </button>
          <button className={`tab ${len === 30 ? "on" : ""}`} onClick={() => setLen(30)}>
            30 days
          </button>
        </div>

        {/* headline */}
        <div className="subcard row" style={{ gap: 16 }}>
          <Ring value={onTargetShare} size={92} stroke={10}>
            <div>
              <div className="kpi num" style={{ fontSize: 20 }}>
                {r.daysOnTarget}/{r.countedDays}
              </div>
              <div className="tiny muted" style={{ marginTop: -2 }}>on target</div>
            </div>
          </Ring>
          <div className="grow">
            <div className="eyebrow">
              {shortDate(r.from)} – {shortDate(r.to)}
            </div>
            <div className="row" style={{ gap: 8, marginTop: 4, alignItems: "baseline" }}>
              <span className="display num" style={{ fontSize: 34 }}>{r.loggedDays ? fmt(r0(r.avg.kcal)) : "—"}</span>
              <span className="small muted">kcal / day</span>
            </div>
            <div className="row wrap mt-sm" style={{ gap: 6 }}>
              {d && <Delta value={d.kcal} unit=" kcal" />}
              <span className="tiny muted">
                {d ? "vs last week · " : ""}target {fmt(t.kcal)} · {r.loggedDays}/{r.countedDays} days logged
              </span>
            </div>
          </div>
        </div>

        {/* daily bars */}
        <div className="subcard">
          <div className="row between">
            <span className="eyebrow">Calories per day</span>
            <span className="tiny muted row" style={{ gap: 10 }}>
              <span className="row" style={{ gap: 4 }}><i className="dot" style={{ background: "#60a5fa" }} /> on target</span>
              <span className="row" style={{ gap: 4 }}><i className="dot" style={{ background: "rgba(248,113,113,.8)" }} /> over</span>
              <span className="row" style={{ gap: 4 }}><i className="dot" style={{ background: "rgba(167,139,250,.8)" }} /> under</span>
            </span>
          </div>
          <div className="mt" style={{ position: "relative", height: 116, display: "flex", alignItems: "flex-end", gap: len === 7 ? 8 : 2 }}>
            <div style={{ position: "absolute", left: 0, right: 0, bottom: `${(t.kcal / max) * 100}%`, borderTop: "1px dashed rgba(255,255,255,0.3)" }} />
            {r.days.map((day) => (
              <div key={day.date} className="grow" style={{ height: "100%", display: "flex", alignItems: "flex-end", minWidth: 0 }} title={`${day.date}: ${r0(day.macros.kcal)} kcal`}>
                <div className="bar-v" style={{ width: "100%", borderRadius: len === 7 ? "7px 7px 3px 3px" : 3, minHeight: 3, height: `${(day.macros.kcal / max) * 100}%`, background: day.inProgress ? IN_PROGRESS : barColor(day.macros.kcal, t.kcal, day.logged) }} />
              </div>
            ))}
          </div>
          {len === 7 && (
            <div className="row" style={{ gap: 8, marginTop: 6 }}>
              {r.days.map((day) => (
                <div key={day.date} className="grow center" style={{ minWidth: 0 }}>
                  <div className="tiny muted">{parseDate(day.date).toLocaleDateString(undefined, { weekday: "narrow" })}</div>
                  <div className="num" style={{ fontSize: 9.5, fontWeight: 650, color: "var(--text-2)" }}>{day.logged ? fmt(r0(day.macros.kcal)) : "–"}</div>
                </div>
              ))}
            </div>
          )}
          <div className="tiny muted mt-sm">
            Dashed line = your {fmt(t.kcal)} kcal target. &ldquo;On target&rdquo; means within ±10%.
            {hasToday ? " Today (striped) is still in progress, so it isn't counted in the averages." : ""}
          </div>
        </div>

        {/* macro averages */}
        <div className="grid3">
          <StatTile label="Protein" cls="p" value={r.loggedDays ? `${r0(r.avg.protein)} g` : "—"} sub={`of ${r0(t.protein)} g`} delta={d ? <Delta value={d.protein} unit=" g" goodWhen="up" /> : undefined} />
          <StatTile label="Carbs" cls="c" value={r.loggedDays ? `${r0(r.avg.carbs)} g` : "—"} sub={`of ${r0(t.carbs)} g`} delta={d ? <Delta value={d.carbs} unit=" g" /> : undefined} />
          <StatTile label="Fat" cls="f" value={r.loggedDays ? `${r0(r.avg.fat)} g` : "—"} sub={`of ${r0(t.fat)} g`} delta={d ? <Delta value={d.fat} unit=" g" /> : undefined} />
        </div>
        <div className="grid3">
          <StatTile label="Fiber" value={r.loggedDays ? `${r0(r.avg.fiber)} g` : "—"} sub={s.fiber ? `of ${s.fiber} g` : undefined} />
          <StatTile label="Sodium" value={r.loggedDays ? `${fmt(r0(r.avg.sodium))}` : "—"} sub="mg / day" />
          <StatTile label="Water" value={r.avgWater ? `${fmt(waterOut(r.avgWater, p), 0)}` : "—"} sub={`${p.waterUnit} / day`} />
        </div>

        {/* weight */}
        <div className="subcard row">
          <div className="icon-tile">
            <Scale />
          </div>
          <div className="grow">
            <div className="eyebrow">Weight this week</div>
            {cmp.weight.cur != null ? (
              <div className="row wrap" style={{ gap: 8, marginTop: 4, alignItems: "baseline" }}>
                <span className="kpi num">
                  {r1(weightOut(cmp.weight.cur, p))} {p.weightUnit}
                </span>
                {cmp.weight.delta != null ? <Delta value={weightOut(cmp.weight.delta, p)} unit={` ${p.weightUnit}`} digits={1} goodWhen={goalDir} /> : null}
                <span className="tiny muted">
                  avg of {cmp.weight.curCount} weigh-in{cmp.weight.curCount === 1 ? "" : "s"}
                  {cmp.weight.delta != null ? " vs last week's average" : ""}
                </span>
              </div>
            ) : (
              <div className="small muted mt-sm">No weigh-ins this week.</div>
            )}
          </div>
        </div>

        {/* 4-week trend */}
        <div className="subcard">
          <span className="eyebrow">Last 4 weeks</span>
          <div className="mt-sm">
            {weeks.map((w, i) => (
              <div key={w.to} className="row" style={{ padding: "8px 0", borderTop: i ? "1px solid var(--line)" : "none", gap: 10 }}>
                <div style={{ width: 92 }} className="tiny muted">
                  {i === weeks.length - 1 ? "This week" : `${shortDate(w.from)}–${parseDate(w.to).getDate()}`}
                </div>
                <div className="grow">
                  <div className="bar" style={{ height: 8 }}>
                    <div style={{ width: `${w.loggedDays ? (w.avgKcal / wkMax) * 100 : 0}%`, background: w.loggedDays ? barColor(w.avgKcal, t.kcal, true) : undefined }} />
                  </div>
                </div>
                <div className="num small bold right" style={{ width: 58 }}>{w.loggedDays ? fmt(r0(w.avgKcal)) : "—"}</div>
                <div className="num tiny muted right" style={{ width: 64 }}>
                  {w.weight != null ? `${r1(weightOut(w.weight, p))} ${p.weightUnit}` : ""}
                </div>
              </div>
            ))}
          </div>
          <div className="tiny muted mt-sm">Average kcal per logged day, and average weight, for each week.</div>
        </div>

        <div className="subcard row">
          <Flame color="#fbbf24" />
          <div className="grow">
            <div className="bold">{st.current}-day logging streak</div>
            <div className="tiny muted">Best: {st.best} days · averages use logged days only</div>
          </div>
        </div>
      </div>
    </Sheet>
  );
}
