"use client";

import { useRef, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Cookie,
  Copy,
  Droplet,
  Flame,
  Minus,
  Moon,
  Plus,
  Repeat,
  ScanBarcode,
  Search,
  Star,
  Sun,
  Sunrise,
} from "lucide-react";
import { MEALS, MEAL_LABEL, type LogEntry, type Meal } from "@/lib/core/types";
import { addDays, describeAmount, localDateStr, parseDate, r0, resolveAmount, resolveTargets, sumMacros } from "@/lib/core/nutrition";
import { waterOut, waterSteps } from "@/lib/core/units";
import { recentFoods, useStore } from "@/lib/data/store";
import { AddFlow } from "./AddFlow";
import { AmountEditor } from "./AmountEditor";
import { WeekCard } from "./Reports";
import { Bar, fmt, MacroLine, mealForNow, Ring, Sheet, useToast } from "./ui";

const MEAL_ICON: Record<Meal, typeof Sun> = { breakfast: Sunrise, lunch: Sun, dinner: Moon, snacks: Cookie };

function dateLabel(date: string): string {
  const today = localDateStr();
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  if (date === addDays(today, 1)) return "Tomorrow";
  return parseDate(date).toLocaleDateString(undefined, { weekday: "long" });
}

function DateNav({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const today = localDateStr();
  return (
    <div className="row between" style={{ marginBottom: 14 }}>
      <button className="iconbtn" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">
        <ChevronLeft />
      </button>
      <button
        className="btn ghost col"
        style={{ gap: 2, padding: "4px 10px", position: "relative" }}
        onClick={() => {
          const el = ref.current;
          if (!el) return;
          try {
            el.showPicker();
          } catch {
            el.focus();
          }
        }}
      >
        <span style={{ fontSize: 18, fontWeight: 800, letterSpacing: "-0.02em" }}>{dateLabel(date)}</span>
        <span className="tiny muted row" style={{ gap: 5 }}>
          <CalendarDays size={12} />
          {parseDate(date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
        </span>
        <input
          ref={ref}
          type="date"
          value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          style={{ position: "absolute", opacity: 0, pointerEvents: "none", width: 1, height: 1, bottom: 0, left: "50%" }}
          tabIndex={-1}
          aria-hidden
        />
      </button>
      <div className="row" style={{ gap: 6 }}>
        {date !== today && (
          <button className="btn xs soft" onClick={() => setDate(today)}>
            Today
          </button>
        )}
        <button className="iconbtn" onClick={() => setDate(addDays(date, 1))} aria-label="Next day">
          <ChevronRight />
        </button>
      </div>
    </div>
  );
}

function MacroRow({ label, color, eaten, target }: { label: string; color: string; eaten: number; target: number }) {
  return (
    <div>
      <div className="row between small">
        <span className="row" style={{ gap: 7, fontWeight: 650 }}>
          <span className="dot" style={{ background: color }} />
          {label}
        </span>
        <span className="num muted">
          <b style={{ color: "var(--text)" }}>{r0(eaten)}</b> / {r0(target)} g
        </span>
      </div>
      <div className="mt-sm">
        <Bar value={target > 0 ? eaten / target : 0} color={color} over={eaten > target * 1.1} />
      </div>
    </div>
  );
}

export function Today({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const { data, dispatch, addEntry } = useStore();
  const toast = useToast();
  const [adding, setAdding] = useState<{ meal: Meal; scan?: boolean } | null>(null);
  const [editing, setEditing] = useState<LogEntry | null>(null);
  const [qaMeal, setQaMeal] = useState<Meal>(() => mealForNow());

  const s = data.settings;
  const t = resolveTargets(s);
  const dayEntries = data.entries.filter((e) => e.date === date).sort((a, b) => a.createdAt - b.createdAt);
  const total = sumMacros(dayEntries.map((e) => e.macros));
  const left = t.kcal - total.kcal;
  const over = left < 0;
  const mealsLogged = MEALS.filter((m) => dayEntries.some((e) => e.meal === m));
  const yesterday = addDays(date, -1);
  const water = data.water.find((w) => w.date === date)?.oz ?? 0;
  const waterTarget = s.water ?? 0;
  const fiberTarget = s.fiber ?? 0;
  const p = data.profile;

  const favIds = new Set(data.favorites.map((f) => f.id));
  const quickItems = [
    ...data.favorites.map((f) => ({ key: "f" + f.id, food: f.food, amount: f.amount, fav: true })),
    ...recentFoods(data.entries, 12)
      .filter((r) => !favIds.has(r.food.id))
      .map((r) => ({ key: "r" + r.food.id, food: r.food, amount: r.amount, fav: false })),
  ].slice(0, 14);

  function quickLog(item: (typeof quickItems)[number]) {
    const meal = qaMeal;
    const prev = data.entries.find((e) => e.food.id === item.food.id && JSON.stringify(e.amount) === JSON.stringify(item.amount));
    const r = resolveAmount(item.food, item.amount);
    if (!r.ok && !prev) {
      toast("Couldn't log that — open it to set an amount");
      return;
    }
    const macros = r.ok ? r.macros : prev!.macros;
    const grams = r.ok ? r.grams : prev!.grams;
    const id = addEntry(date, meal, item.food, item.amount, grams, macros);
    toast(`Added ${item.food.name.split(",")[0]} to ${MEAL_LABEL[meal]}`, {
      label: "Undo",
      run: () => dispatch({ type: "deleteEntry", id }),
    });
  }

  return (
    <div>
      <DateNav date={date} setDate={setDate} />
      <div className="cols wide-left">
        <div className="stagger">
          {/* ---- hero ---- */}
          <div className="card hero">
            <div className="row" style={{ gap: 16 }}>
              <Ring value={t.kcal ? total.kcal / t.kcal : 0} over={over} size={118} stroke={12}>
                <div>
                  <Flame size={18} color={over ? "#f87171" : "#fbbf24"} />
                  <div className="small bold num">{t.kcal ? Math.round((total.kcal / t.kcal) * 100) : 0}%</div>
                </div>
              </Ring>
              <div className="grow">
                <div className="label">{over ? "Over target by" : "Calories left"}</div>
                <div className="big num" style={{ color: over ? "var(--red)" : undefined, marginTop: 4 }}>
                  {fmt(Math.abs(r0(left)))}
                </div>
                <div className="row small muted num mt" style={{ gap: 14 }}>
                  <span>
                    <b style={{ color: "var(--text)" }}>{fmt(r0(total.kcal))}</b> eaten
                  </span>
                  <span>
                    <b style={{ color: "var(--text)" }}>{fmt(r0(t.kcal))}</b> target
                  </span>
                </div>
              </div>
            </div>

            <div className="stack mt" style={{ marginTop: 18 }}>
              <MacroRow label="Protein" color="var(--protein)" eaten={total.protein} target={t.protein} />
              <MacroRow label="Carbs" color="var(--carbs)" eaten={total.carbs} target={t.carbs} />
              <MacroRow label="Fat" color="var(--fat)" eaten={total.fat} target={t.fat} />
            </div>

            <div className="grid3 mt" style={{ marginTop: 16 }}>
              <div>
                <div className="tiny muted">Fiber</div>
                <div className="small bold num">
                  {r0(total.fiber)}
                  {fiberTarget ? <span className="muted"> / {fiberTarget} g</span> : " g"}
                </div>
                {fiberTarget > 0 && (
                  <div className="mt-sm">
                    <Bar thin value={total.fiber / fiberTarget} color="var(--green)" />
                  </div>
                )}
              </div>
              <div>
                <div className="tiny muted">Sugar</div>
                <div className="small bold num">{r0(total.sugar)} g</div>
              </div>
              <div>
                <div className="tiny muted">Sodium</div>
                <div className="small bold num">{fmt(r0(total.sodium))} mg</div>
              </div>
            </div>

            <div className="mt" style={{ marginTop: 16 }}>
              <div className="row between tiny muted" style={{ marginBottom: 6 }}>
                <span>Day progress</span>
                <span>
                  {mealsLogged.length}/4 meals logged{mealsLogged.length === 4 ? " ✓" : ""}
                </span>
              </div>
              <div className="segs">
                {MEALS.map((m) => (
                  <div key={m} className={mealsLogged.includes(m) ? "on" : ""} />
                ))}
              </div>
            </div>
          </div>

          {/* ---- water ---- */}
          <div className="card">
            <div className="row">
              <div className="icon-tile" style={{ color: "var(--blue)" }}>
                <Droplet />
              </div>
              <div className="grow">
                <div className="row between">
                  <h3>Water</h3>
                  <span className="small num muted">
                    <b style={{ color: "var(--text)" }}>{fmt(waterOut(water, p), 0)}</b>
                    {waterTarget ? ` / ${fmt(waterOut(waterTarget, p), 0)}` : ""} {p.waterUnit}
                  </span>
                </div>
                {waterTarget > 0 && (
                  <div className="mt-sm">
                    <Bar value={water / waterTarget} color="var(--blue)" />
                  </div>
                )}
              </div>
            </div>
            <div className="row mt" style={{ gap: 8 }}>
              <button
                className="iconbtn sm"
                aria-label="Remove water"
                disabled={water <= 0}
                onClick={() => dispatch({ type: "addWater", date, oz: -waterSteps(p)[0].oz })}
              >
                <Minus />
              </button>
              {waterSteps(p).map((st) => (
                <button key={st.label} className="btn sm soft grow" onClick={() => dispatch({ type: "addWater", date, oz: st.oz })}>
                  <Plus /> {st.label.replace("+", "")}
                </button>
              ))}
            </div>
          </div>

          {/* ---- quick add ---- */}
          <div className="card">
            <div className="row between">
              <h3>Quick add</h3>
              <select
                className="input"
                style={{ width: "auto", padding: "6px 30px 6px 10px", fontSize: 13, borderRadius: 10 }}
                value={qaMeal}
                onChange={(e) => setQaMeal(e.target.value as Meal)}
                aria-label="Quick add to meal"
              >
                {MEALS.map((m) => (
                  <option key={m} value={m}>
                    to {MEAL_LABEL[m]}
                  </option>
                ))}
              </select>
            </div>
            <div className="hscroll mt">
              <button className="qa" onClick={() => setAdding({ meal: qaMeal })}>
                <div className="icon-tile sm">
                  <Search />
                </div>
                <div className="name">Search foods</div>
                <div className="meta">USDA · custom</div>
              </button>
              <button className="qa" onClick={() => setAdding({ meal: qaMeal, scan: true })}>
                <div className="icon-tile sm">
                  <ScanBarcode />
                </div>
                <div className="name">Scan barcode</div>
                <div className="meta">packaged foods</div>
              </button>
              {quickItems.map((it) => (
                <button key={it.key} className="qa" onClick={() => quickLog(it)} title={`Log ${it.food.name}`}>
                  <div className="row between">
                    <div className="icon-tile sm" style={{ color: it.fav ? "var(--amber)" : undefined }}>
                      {it.fav ? <Star fill="currentColor" /> : <Repeat />}
                    </div>
                    <Plus size={16} className="muted" />
                  </div>
                  <div className="name">{it.food.name}</div>
                  <div className="meta ellipsis">{describeAmount(it.food, it.amount)}</div>
                </button>
              ))}
            </div>
            {quickItems.length === 0 && (
              <div className="tiny muted mt-sm">Foods you log show up here. Tap ☆ on a food to pin it.</div>
            )}
          </div>

          <WeekCard date={date} />
        </div>

        {/* ---- meals ---- */}
        <div className="stagger">
          {MEALS.map((meal) => {
            const Icon = MEAL_ICON[meal];
            const items = dayEntries.filter((e) => e.meal === meal);
            const mt = sumMacros(items.map((e) => e.macros));
            const ySrc = data.entries.filter((e) => e.date === yesterday && e.meal === meal);
            const alreadyCopied = ySrc.length > 0 && ySrc.every((y) => items.some((i) => i.food.id === y.food.id));
            return (
              <div className="card" key={meal}>
                <div className="row">
                  <div className="icon-tile sm">
                    <Icon />
                  </div>
                  <div className="grow">
                    <h3>{MEAL_LABEL[meal]}</h3>
                    {items.length > 0 && <MacroLine m={mt} />}
                  </div>
                  <span className="num bold">{items.length ? `${fmt(r0(mt.kcal))} kcal` : ""}</span>
                </div>
                {items.length > 0 && (
                  <div style={{ marginTop: 8 }}>
                    {items.map((e) => (
                      <div className="entry" key={e.id} onClick={() => setEditing(e)}>
                        <div className="grow">
                          <div className="ellipsis" style={{ fontWeight: 600, fontSize: 14.5 }}>
                            {e.food.name}
                          </div>
                          <div className="tiny muted ellipsis">
                            {describeAmount(e.food, e.amount)}
                            {e.grams != null && e.amount.mode !== "g" ? ` · ${r0(e.grams)} g` : ""}
                          </div>
                        </div>
                        <div className="right">
                          <div className="kcal num">{fmt(r0(e.macros.kcal))}</div>
                          <MacroLine m={e.macros} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="row mt wrap" style={{ gap: 8 }}>
                  <button className="btn sm soft" onClick={() => setAdding({ meal })}>
                    <Plus /> Add food
                  </button>
                  {ySrc.length > 0 && !alreadyCopied && (
                    <button
                      className="btn sm ghost"
                      onClick={() => {
                        dispatch({ type: "copyMeal", from: yesterday, to: date, meal });
                        toast(`Copied ${ySrc.length} item${ySrc.length > 1 ? "s" : ""} from the previous day`);
                      }}
                    >
                      <Copy /> Copy previous day ({ySrc.length})
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {adding && (
        <AddFlow
          title={`Add to ${MEAL_LABEL[adding.meal]}`}
          submitLabel={`Add to ${MEAL_LABEL[adding.meal]}`}
          startScan={adding.scan}
          onClose={() => setAdding(null)}
          onAdd={(food, amount, grams, macros) => {
            const id = addEntry(date, adding.meal, food, amount, grams, macros);
            setAdding(null);
            toast(`Added to ${MEAL_LABEL[adding.meal]}`, { label: "Undo", run: () => dispatch({ type: "deleteEntry", id }) });
          }}
        />
      )}

      {editing && (
        <Sheet title="Edit entry" onClose={() => setEditing(null)} tall>
          <AmountEditor
            food={editing.food}
            initial={editing.amount}
            submitLabel="Save"
            onSubmit={(amount, grams, macros) => {
              dispatch({ type: "updateEntry", entry: { ...editing, amount, grams, macros } });
              setEditing(null);
            }}
            onDelete={() => {
              const e = editing;
              dispatch({ type: "deleteEntry", id: e.id });
              setEditing(null);
              toast("Entry deleted", {
                label: "Undo",
                run: () => addEntry(e.date, e.meal, e.food, e.amount, e.grams, e.macros),
              });
            }}
            extra={
              <div className="stack-sm">
                <label className="field">
                  <span>Meal</span>
                  <select className="input" value={editing.meal} onChange={(e) => setEditing({ ...editing, meal: e.target.value as Meal })}>
                    {MEALS.map((m) => (
                      <option key={m} value={m}>
                        {MEAL_LABEL[m]}
                      </option>
                    ))}
                  </select>
                </label>
                {editing.date !== localDateStr() && (
                  <button
                    className="btn sm block"
                    onClick={() => {
                      addEntry(localDateStr(), editing.meal, editing.food, editing.amount, editing.grams, editing.macros);
                      toast(`Logged again today in ${MEAL_LABEL[editing.meal]}`);
                      setEditing(null);
                    }}
                  >
                    <Repeat /> Log this again today
                  </button>
                )}
              </div>
            }
          />
        </Sheet>
      )}
    </div>
  );
}
