"use client";

import { useState } from "react";
import { BarChart3, ChevronRight, Flame } from "lucide-react";
import { report, streak } from "@/lib/core/insights";
import { localDateStr, parseDate, r0, resolveTargets } from "@/lib/core/nutrition";
import { waterOut } from "@/lib/core/units";
import { useStore } from "@/lib/data/store";
import { fmt, Sheet, Stat } from "./ui";

export function WeekCard({ date }: { date: string }) {
  const { data } = useStore();
  const [open, setOpen] = useState(false);
  const r = report(data.entries, data.water, date, 7, data.settings);
  const st = streak(data.entries, localDateStr());
  return (
    <>
      <button className="card" style={{ width: "100%", textAlign: "left", cursor: "pointer", color: "inherit" }} onClick={() => setOpen(true)}>
        <div className="row">
          <div className="icon-tile">
            <BarChart3 />
          </div>
          <div className="grow">
            <h3>Last 7 days</h3>
            <div className="tiny muted num">
              {r.loggedDays ? `${fmt(r0(r.avg.kcal))} kcal avg · ${r0(r.avg.protein)} g protein · ${r.loggedDays}/7 days logged` : "No days logged yet"}
            </div>
          </div>
          <div className="row tiny bold" style={{ gap: 4, color: st.current ? "var(--amber)" : "var(--muted)" }}>
            <Flame size={16} />
            {st.current}
          </div>
          <ChevronRight size={18} className="muted" />
        </div>
        <MiniBars days={r.days.map((d) => d.macros.kcal)} target={data.settings.kcal} />
      </button>
      {open && <ReportSheet onClose={() => setOpen(false)} end={date} />}
    </>
  );
}

function MiniBars({ days, target }: { days: number[]; target: number }) {
  const max = Math.max(target * 1.25, ...days, 1);
  return (
    <div className="row mt" style={{ alignItems: "flex-end", gap: 6, height: 44 }}>
      {days.map((k, i) => (
        <div key={i} className="grow" style={{ height: "100%", display: "flex", alignItems: "flex-end" }}>
          <div
            style={{
              width: "100%",
              height: `${Math.max(k ? 8 : 4, (k / max) * 100)}%`,
              borderRadius: 6,
              background: !k ? "rgba(255,255,255,0.06)" : Math.abs(k - target) <= target * 0.1 ? "var(--brand)" : k > target ? "rgba(248,113,113,0.7)" : "rgba(96,165,250,0.55)",
              transition: "height .5s",
            }}
          />
        </div>
      ))}
    </div>
  );
}

export function ReportSheet({ onClose, end }: { onClose: () => void; end: string }) {
  const { data } = useStore();
  const [len, setLen] = useState<7 | 30>(7);
  const r = report(data.entries, data.water, end, len, data.settings);
  const t = resolveTargets(data.settings);
  const st = streak(data.entries, localDateStr());
  const max = Math.max(t.kcal * 1.25, ...r.days.map((d) => d.macros.kcal), 1);
  const p = data.profile;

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
        <div className="small muted">
          {parseDate(r.from).toLocaleDateString(undefined, { month: "short", day: "numeric" })} –{" "}
          {parseDate(r.to).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · averages use logged days only
        </div>

        <div className="subcard">
          <div className="row between tiny muted">
            <span>Calories per day</span>
            <span>target {fmt(t.kcal)}</span>
          </div>
          <div style={{ position: "relative", height: 120, marginTop: 8 }}>
            <div style={{ position: "absolute", left: 0, right: 0, bottom: `${(t.kcal / max) * 100}%`, borderTop: "1px dashed rgba(255,255,255,0.25)" }} />
            <div className="row" style={{ alignItems: "flex-end", gap: len === 7 ? 8 : 2, height: "100%" }}>
              {r.days.map((d) => (
                <div key={d.date} className="grow" style={{ height: "100%", display: "flex", alignItems: "flex-end" }} title={`${d.date}: ${r0(d.macros.kcal)} kcal`}>
                  <div
                    style={{
                      width: "100%",
                      height: `${Math.max(d.logged ? 4 : 2, (d.macros.kcal / max) * 100)}%`,
                      borderRadius: 4,
                      background: !d.logged ? "rgba(255,255,255,0.06)" : Math.abs(d.macros.kcal - t.kcal) <= t.kcal * 0.1 ? "var(--brand)" : d.macros.kcal > t.kcal ? "rgba(248,113,113,0.75)" : "rgba(96,165,250,0.6)",
                    }}
                  />
                </div>
              ))}
            </div>
          </div>
          {len === 7 && (
            <div className="row tiny muted mt-sm" style={{ gap: 8 }}>
              {r.days.map((d) => (
                <span key={d.date} className="grow center">
                  {parseDate(d.date).toLocaleDateString(undefined, { weekday: "narrow" })}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="grid2">
          <Stat label="Avg calories" value={fmt(r0(r.avg.kcal))} sub={`${r.loggedDays}/${len} days logged`} />
          <Stat label="On target (±10%)" value={`${r.daysOnTarget}`} sub={`of ${r.loggedDays} logged days`} />
          <Stat label="Avg protein" value={`${r0(r.avg.protein)} g`} cls="p" sub={`target ${r0(t.protein)} g`} />
          <Stat label="Avg carbs" value={`${r0(r.avg.carbs)} g`} cls="c" sub={`target ${r0(t.carbs)} g`} />
          <Stat label="Avg fat" value={`${r0(r.avg.fat)} g`} cls="f" sub={`target ${r0(t.fat)} g`} />
          <Stat label="Avg fiber" value={`${r0(r.avg.fiber)} g`} sub={data.settings.fiber ? `target ${data.settings.fiber} g` : undefined} />
          <Stat label="Avg sodium" value={`${fmt(r0(r.avg.sodium))} mg`} />
          <Stat
            label="Avg water"
            value={`${fmt(waterOut(r.avgWater, p), 0)} ${p.waterUnit}`}
            sub={data.settings.water ? `target ${fmt(waterOut(data.settings.water, p), 0)}` : undefined}
          />
        </div>
        <div className="subcard row">
          <Flame color="#fbbf24" />
          <div className="grow">
            <div className="bold">
              {st.current}-day logging streak
            </div>
            <div className="tiny muted">Best: {st.best} days</div>
          </div>
        </div>
      </div>
    </Sheet>
  );
}
