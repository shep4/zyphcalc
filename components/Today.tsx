"use client";

import { useState } from "react";
import { MEALS, MEAL_LABEL, type LogEntry, type Meal } from "@/lib/types";
import { addDays, describeAmount, localDateStr, parseDate, r0, resolveTargets, sumMacros } from "@/lib/nutrition";
import { useStore } from "@/lib/store";
import { AddFlow } from "./AddFlow";
import { AmountEditor } from "./AmountEditor";
import { MacroLine, Sheet } from "./ui";

function dateLabel(date: string): string {
  const today = localDateStr();
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  if (date === addDays(today, 1)) return "Tomorrow";
  return parseDate(date).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function MacroBar({ label, cls, eaten, target }: { label: string; cls: string; eaten: number; target: number }) {
  const pct = target > 0 ? Math.min(100, (eaten / target) * 100) : 0;
  return (
    <div className="macro">
      <div className="row between">
        <span className={cls.replace("bg", "")}>{label}</span>
        <span className="num muted">
          <b style={{ color: "var(--text)" }}>{r0(eaten)}</b>/{r0(target)}g
        </span>
      </div>
      <div className="bar" style={{ marginTop: 5 }}>
        <div className={cls} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function Today({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const { data, dispatch, addEntry } = useStore();
  const [adding, setAdding] = useState<Meal | null>(null);
  const [editing, setEditing] = useState<LogEntry | null>(null);

  const dayEntries = data.entries.filter((e) => e.date === date).sort((a, b) => a.createdAt - b.createdAt);
  const total = sumMacros(dayEntries.map((e) => e.macros));
  const t = resolveTargets(data.settings);
  const left = t.kcal - total.kcal;
  const pct = t.kcal > 0 ? Math.min(100, (total.kcal / t.kcal) * 100) : 0;
  const yesterday = addDays(date, -1);

  return (
    <div>
      <div className="datenav">
        <button className="iconbtn" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">
          ‹
        </button>
        <button className="btn ghost label" onClick={() => setDate(localDateStr())} style={{ border: "none" }}>
          {dateLabel(date)}
          <div className="tiny muted" style={{ fontWeight: 500 }}>
            {parseDate(date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
          </div>
        </button>
        <button className="iconbtn" onClick={() => setDate(addDays(date, 1))} aria-label="Next day">
          ›
        </button>
      </div>

      <div className="card">
        <div className="row between" style={{ alignItems: "flex-end" }}>
          <div>
            <div className="small muted">{left >= 0 ? "Calories left" : "Over by"}</div>
            <div className="big num" style={{ color: left < 0 ? "var(--red)" : undefined }}>
              {r0(Math.abs(left)).toLocaleString()}
            </div>
          </div>
          <div className="small muted num" style={{ textAlign: "right" }}>
            {r0(total.kcal).toLocaleString()} eaten
            <br />
            {r0(t.kcal).toLocaleString()} target
          </div>
        </div>
        <div className={`bar cal ${left < 0 ? "over" : ""}`} style={{ marginTop: 12, height: 10 }}>
          <div style={{ width: `${pct}%` }} />
        </div>
        <div className="grid3 mt">
          <MacroBar label="Protein" cls="pbg" eaten={total.protein} target={t.protein} />
          <MacroBar label="Carbs" cls="cbg" eaten={total.carbs} target={t.carbs} />
          <MacroBar label="Fat" cls="fbg" eaten={total.fat} target={t.fat} />
        </div>
        <div className="tiny muted mt num">
          Fiber {r0(total.fiber)} g · Sugar {r0(total.sugar)} g · Sodium {r0(total.sodium).toLocaleString()} mg
        </div>
      </div>

      {MEALS.map((meal) => {
        const items = dayEntries.filter((e) => e.meal === meal);
        const mt = sumMacros(items.map((e) => e.macros));
        const ySrc = data.entries.filter((e) => e.date === yesterday && e.meal === meal);
        const yCount = ySrc.length;
        // hide "copy" once those foods are already here, so a double-tap can't log the meal twice
        const alreadyCopied = yCount > 0 && ySrc.every((y) => items.some((i) => i.food.id === y.food.id));
        return (
          <div className="card" key={meal}>
            <div className="row between">
              <h3>{MEAL_LABEL[meal]}</h3>
              <span className="num" style={{ fontWeight: 700 }}>
                {items.length ? `${r0(mt.kcal)} kcal` : ""}
              </span>
            </div>
            {items.length > 0 && (
              <div style={{ marginTop: 6 }}>
                {items.map((e) => (
                  <div className="entry" key={e.id} onClick={() => setEditing(e)}>
                    <div className="grow">
                      <div className="ellipsis" style={{ fontWeight: 600, fontSize: 14 }}>
                        {e.food.name}
                      </div>
                      <div className="small muted ellipsis">
                        {describeAmount(e.food, e.amount)}
                        {e.grams != null && e.amount.mode !== "g" ? ` · ${r0(e.grams)} g` : ""}
                      </div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div className="kcal num">{r0(e.macros.kcal)}</div>
                      <MacroLine m={e.macros} />
                    </div>
                  </div>
                ))}
              </div>
            )}
            <div className="row mt">
              <button className="btn sm" onClick={() => setAdding(meal)}>
                + Add food
              </button>
              {yCount > 0 && !alreadyCopied && (
                <button
                  className="btn sm ghost"
                  onClick={() => dispatch({ type: "copyMeal", from: yesterday, to: date, meal })}
                >
                  Copy previous day ({yCount})
                </button>
              )}
            </div>
          </div>
        );
      })}

      {adding && (
        <AddFlow
          title={`Add to ${MEAL_LABEL[adding]}`}
          submitLabel={`Add to ${MEAL_LABEL[adding]}`}
          onClose={() => setAdding(null)}
          onAdd={(food, amount, grams, macros) => {
            addEntry(date, adding, food, amount, grams, macros);
            setAdding(null);
          }}
        />
      )}

      {editing && (
        <Sheet title="Edit entry" onClose={() => setEditing(null)}>
          <AmountEditor
            food={editing.food}
            initial={editing.amount}
            submitLabel="Save"
            onSubmit={(amount, grams, macros) => {
              dispatch({ type: "updateEntry", entry: { ...editing, amount, grams, macros } });
              setEditing(null);
            }}
            onDelete={() => {
              dispatch({ type: "deleteEntry", id: editing.id });
              setEditing(null);
            }}
            extra={
              <label className="field">
                <span>Meal</span>
                <select
                  className="input"
                  value={editing.meal}
                  onChange={(e) => setEditing({ ...editing, meal: e.target.value as Meal })}
                >
                  {MEALS.map((m) => (
                    <option key={m} value={m}>
                      {MEAL_LABEL[m]}
                    </option>
                  ))}
                </select>
              </label>
            }
          />
        </Sheet>
      )}
    </div>
  );
}
