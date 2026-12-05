"use client";

import { useState } from "react";
import {
  Beef,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Cookie,
  Copy,
  Droplet,
  Flame,
  History,
  Minus,
  Moon,
  Plus,
  Repeat,
  ScanBarcode,
  Search,
  Sparkles,
  Star,
  Sun,
  Sunrise,
  Wheat,
} from "lucide-react";
import { MEALS, MEAL_LABEL, type LogEntry, type Meal } from "@/lib/core/types";
import { pastMeals } from "@/lib/core/insights";
import { addDays, describeAmount, localDateStr, parseDate, r0, resolveAmount, resolveTargets, sumMacros } from "@/lib/core/nutrition";
import { waterIn, waterOut, waterSteps } from "@/lib/core/units";
import { recentFoods, uid, useStore } from "@/lib/data/store";
import { AddFlow } from "./AddFlow";
import { AmountEditor } from "./AmountEditor";
import { useTodayArt } from "./Art";
import { QuickLog } from "./QuickLog";
import { WeekCard } from "./Reports";
import { CalorieDial, useTween } from "./Dial";
import { Bar, fmt, MacroLine, mealForNow, num, Sheet, useToast } from "./ui";

const MEAL_ICON: Record<Meal, typeof Sun> = { breakfast: Sunrise, lunch: Sun, dinner: Moon, snacks: Cookie };
const MEAL_COLOR: Record<Meal, string> = { breakfast: "#fbbf24", lunch: "#38c6f8", dinner: "#a78bfa", snacks: "#34d399" };

function dateLabel(date: string): string {
  const today = localDateStr();
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  if (date === addDays(today, 1)) return "Tomorrow";
  return parseDate(date).toLocaleDateString(undefined, { weekday: "long" });
}

function DateNav({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const today = localDateStr();
  return (
    <div className="row between datenav" style={{ marginBottom: 6 }}>
      <button className="iconbtn" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">
        <ChevronLeft />
      </button>
      {/* The real date input sits invisibly on top of the label, so a tap opens the native picker on iPhone too. */}
      <label className="col" style={{ gap: 2, alignItems: "center", position: "relative", cursor: "pointer", padding: "2px 14px" }}>
        <span style={{ fontSize: 19, fontWeight: 800, letterSpacing: "-0.025em" }}>{dateLabel(date)}</span>
        <span className="tiny muted row" style={{ gap: 5 }}>
          <CalendarDays size={12} />
          {parseDate(date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
        </span>
        <input
          type="date"
          value={date}
          onChange={(e) => e.target.value && setDate(e.target.value)}
          aria-label="Pick a date"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer", border: 0, padding: 0, margin: 0 }}
        />
      </label>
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

/** Any amount of water, typed: for a bottle or glass that isn't one of the quick buttons. */
function WaterSheet({ unit, current, onClose, onApply }: { unit: string; current: number; onClose: () => void; onApply: (amount: number) => void }) {
  const [val, setVal] = useState("");
  const v = num(val);
  const ok = v != null && v > 0 && v <= (unit === "ml" ? 10000 : 340);
  return (
    <Sheet title="Add water" onClose={onClose}>
      <div className="stack">
        <label className="field">
          <span>Amount</span>
          <div className="suffix">
            <input className="input num" style={{ fontSize: 22, fontWeight: 750 }} inputMode="decimal" enterKeyHint="done" autoFocus aria-label="Water amount" value={val} placeholder={unit === "ml" ? "330" : "12"} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ok && onApply(v!)} />
            <em>{unit}</em>
          </div>
        </label>
        <div className="tiny muted num">
          Today so far: {fmt(current, 0)} {unit}
          {ok ? ` → ${fmt(current + v!, 0)} ${unit}` : ""}
        </div>
        <button className="btn primary lg block" disabled={!ok} onClick={() => onApply(v!)}>
          <Plus /> Add {ok ? `${val.trim().replace(",", ".")} ${unit}` : "water"}
        </button>
        {current > 0 && (
          <button className="btn ghost block" disabled={!ok} onClick={() => onApply(-Math.min(v!, current))}>
            <Minus /> Remove this amount instead
          </button>
        )}
      </div>
    </Sheet>
  );
}

const STEPS = 10;

function MacroTile({ label, color, cls, Icon, eaten, target }: { label: string; color: string; cls: string; Icon: typeof Beef; eaten: number; target: number }) {
  const left = target - eaten;
  const f = target > 0 ? eaten / target : 0;
  const lit = useTween(Math.min(1, f) * STEPS, 900, 160); // each step is 10% of the target
  const hit = f >= 0.97 && f <= 1.15;
  const over = f > 1.15;
  return (
    <div className={`mtile ${hit ? "hit" : ""} ${over ? "over" : ""}`} style={{ ["--c" as string]: color }} aria-label={`${label}: ${r0(eaten)} of ${r0(target)} grams`}>
      <div className={`top ${cls}`}>
        <Icon />
        {label}
      </div>
      <div className="val num">
        {r0(eaten)}
        <small>g</small>
      </div>
      <div className="mdots" aria-hidden>
        {Array.from({ length: STEPS }, (_, i) => (
          <i key={i} className={lit >= i + 0.5 ? "on" : ""} />
        ))}
      </div>
      <div className="foot num">
        {hit ? (
          <>
            <Check /> Goal hit
          </>
        ) : left >= 0 ? (
          `${r0(left)} g left`
        ) : (
          `${r0(-left)} g over`
        )}
      </div>
    </div>
  );
}

export function Today({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const { data, dispatch, addEntry } = useStore();
  const toast = useToast();
  const [adding, setAdding] = useState<{ meal: Meal; scan?: boolean } | null>(null);
  const [editing, setEditing] = useState<LogEntry | null>(null);
  const [repeat, setRepeat] = useState<Meal | null>(null);
  const [qaMeal, setQaMeal] = useState<Meal>(() => mealForNow());
  const [waterSheet, setWaterSheet] = useState(false);
  const [quickLogOpen, setQuickLogOpen] = useState(false);
  const art = useTodayArt(date);

  const s = data.settings;
  const t = resolveTargets(s);
  const dayEntries = data.entries.filter((e) => e.date === date).sort((a, b) => a.createdAt - b.createdAt);
  const total = sumMacros(dayEntries.map((e) => e.macros));
  const mealKcal = Object.fromEntries(MEALS.map((m) => [m, dayEntries.filter((e) => e.meal === m).reduce((a, e) => a + e.macros.kcal, 0)])) as Record<Meal, number>;
  const yesterday = addDays(date, -1);
  const water = data.water.find((w) => w.date === date)?.oz ?? 0;
  const waterTarget = s.water ?? 0;
  const fiberTarget = s.fiber ?? 0;
  const p = data.profile;

  const favIds = new Set(data.favorites.map((f) => f.id));
  const quickItems = [
    ...data.favorites.map((f) => ({ key: "f" + f.id, food: f.food, amount: f.amount, fav: true })),
    ...recentFoods(data.entries, 12)
      .filter((r) => !favIds.has(r.food.id) && !r.food.id.startsWith("quick:"))
      .map((r) => ({ key: "r" + r.food.id, food: r.food, amount: r.amount, fav: false })),
  ].slice(0, 14);

  function quickLog(item: (typeof quickItems)[number]) {
    const meal = qaMeal;
    const r = resolveAmount(item.food, item.amount);
    if (!r.ok) {
      toast("Couldn't log that — open it to set an amount");
      return;
    }
    const id = addEntry(date, meal, item.food, item.amount, r.grams, r.macros, { ml: r.ml, est: r.estimated });
    toast(`Added ${item.food.name.split(",")[0]} to ${MEAL_LABEL[meal]}`, { label: "Undo", run: () => dispatch({ type: "deleteEntry", id }) });
  }

  function copyMealFrom(from: string, meal: Meal, list: LogEntry[]) {
    const now = Date.now();
    const ids: string[] = [];
    list.forEach((e, i) => {
      const id = uid();
      ids.push(id);
      dispatch({ type: "addEntry", entry: { ...e, id, date, meal, createdAt: now + i } });
    });
    toast(`Repeated ${list.length} item${list.length > 1 ? "s" : ""} from ${dateLabel(from).toLowerCase()}`, {
      label: "Undo",
      run: () => ids.forEach((id) => dispatch({ type: "deleteEntry", id })),
    });
  }

  return (
    <div>
      <DateNav date={date} setDate={setDate} />
      <div className="cols wide-left">
        <div className="stagger">
          {/* ---- hero: the dial floats on the photo; tiles and the meal split sit below ---- */}
          <div className="dash">
            <div className="dash-hero hero-ring">
              {/* a picture from the 01_TODAY set when there is one for this day; the built-in bowl otherwise */}
              <div
                className={`dash-art ${art ? (art.ready ? "lib" : "lib loading") : ""}`}
                style={art && art.ready ? { backgroundImage: `url(${art.item.image})`, backgroundPosition: `${art.item.focus[0]}% ${art.item.focus[1]}%` } : undefined}
                aria-hidden
              />
              <CalorieDial
                eaten={total.kcal}
                target={t.kcal}
                macros={[
                  { label: "Protein", value: total.protein, target: t.protein, color: "var(--protein)" },
                  { label: "Carbs", value: total.carbs, target: t.carbs, color: "var(--carbs)" },
                  { label: "Fat", value: total.fat, target: t.fat, color: "var(--fat)" },
                ]}
              />
            </div>

            <div className="macro-tiles">
              <MacroTile label="Protein" cls="p" color="var(--protein)" Icon={Flame} eaten={total.protein} target={t.protein} />
              <MacroTile label="Carbs" cls="c" color="var(--carbs)" Icon={Wheat} eaten={total.carbs} target={t.carbs} />
              <MacroTile label="Fat" cls="f" color="var(--fat)" Icon={Droplet} eaten={total.fat} target={t.fat} />
            </div>

            <div className="meals-head">
              <span className="eyebrow">Calories by meal</span>
              <span className="num">{fmt(r0(t.kcal))} kcal target</span>
            </div>
            {/* the bar is the day's target; each meal fills its share of it */}
            <div className="msbar" aria-hidden>
              {MEALS.map((m) => (mealKcal[m] > 0 ? <i key={m} style={{ flexGrow: mealKcal[m], background: MEAL_COLOR[m], color: MEAL_COLOR[m] }} /> : null))}
              {t.kcal > total.kcal && <i className="rest" style={{ flexGrow: t.kcal - total.kcal, boxShadow: "none" }} />}
            </div>
            <div className="card meals-card">
              <div className="meals-grid num">
                {MEALS.map((m) => (
                  <div key={m} className={mealKcal[m] > 0 ? "" : "off"}>
                    <span style={mealKcal[m] > 0 ? { color: MEAL_COLOR[m] } : undefined}>{MEAL_LABEL[m]}</span>
                    <b style={mealKcal[m] > 0 ? { color: MEAL_COLOR[m] } : undefined}>{mealKcal[m] > 0 ? fmt(r0(mealKcal[m])) : "–"}</b>
                  </div>
                ))}
              </div>
              <div className="micro-row num">
                <div>
                  <div className="tiny muted">Fiber</div>
                  <div className="v">
                    {r0(total.fiber)}
                    {fiberTarget ? <span className="muted" style={{ fontWeight: 600 }}> / {fiberTarget} g</span> : " g"}
                  </div>
                </div>
                <div>
                  <div className="tiny muted">Sugar</div>
                  <div className="v">{r0(total.sugar)} g</div>
                </div>
                <div>
                  <div className="tiny muted">Sodium</div>
                  <div className="v">{fmt(r0(total.sodium))} mg</div>
                </div>
              </div>
            </div>
          </div>

          {/* ---- quick add ---- */}
          <div className="card">
            <div className="row between">
              <h3>Quick add</h3>
              <select
                className="input"
                style={{ width: "auto", padding: "6px 30px 6px 10px", fontSize: 16, borderRadius: 10 }}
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
              <button className="qa ai" onClick={() => setQuickLogOpen(true)}>
                <div className="icon-tile sm">
                  <Sparkles />
                </div>
                <div className="name">Say it or snap it</div>
                <div className="meta">words or a photo</div>
              </button>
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
            {quickItems.length === 0 && <div className="tiny muted mt-sm">Foods you log show up here for one-tap logging. Tap ☆ on a food to pin it.</div>}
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
            <div className="row mt water-row">
              <button className="iconbtn sm" aria-label="Remove water" disabled={water <= 0} onClick={() => dispatch({ type: "addWater", date, oz: -waterSteps(p)[0].oz })}>
                <Minus />
              </button>
              {waterSteps(p).map((st) => (
                <button key={st.label} className="btn sm soft grow" onClick={() => dispatch({ type: "addWater", date, oz: st.oz })}>
                  {st.label}
                </button>
              ))}
              <button className="iconbtn sm custom" aria-label="Custom water" onClick={() => setWaterSheet(true)}>
                <Plus />
              </button>
            </div>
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
            const hasPast = data.entries.some((e) => e.meal === meal && e.date !== date);
            return (
              <div className="card" key={meal}>
                <div className="meal-head">
                  <div className="icon-tile sm">
                    <Icon />
                  </div>
                  <div className="grow">
                    <h3>{MEAL_LABEL[meal]}</h3>
                    {items.length > 0 ? <MacroLine m={mt} /> : <span className="tiny muted">Nothing logged</span>}
                  </div>
                  {items.length > 0 && (
                    <span className="meal-kcal num">
                      {fmt(r0(mt.kcal))} <span className="tiny muted" style={{ fontWeight: 600 }}>kcal</span>
                    </span>
                  )}
                </div>
                {items.length > 0 && (
                  <div style={{ marginTop: 8 }}>
                    {items.map((e) => (
                      <div className="entry" key={e.id} onClick={() => setEditing(e)}>
                        <div className="grow">
                          <div className="ellipsis name">{e.food.name}</div>
                          <div className="tiny muted ellipsis">
                            {describeAmount(e.food, e.amount)}
                            {e.ml != null && e.amount.mode !== "ml" ? ` · ${r0(e.ml)} ml` : e.grams != null && e.amount.mode !== "g" ? ` · ${r0(e.grams)} g` : ""}
                            {e.est && <span className="est-mark" title={e.est}> · estimate</span>}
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
                  {hasPast &&
                    (ySrc.length > 0 && !alreadyCopied ? (
                      <button className="iconbtn sm" style={{ marginLeft: "auto" }} onClick={() => setRepeat(meal)} aria-label="Repeat a meal">
                        <History />
                      </button>
                    ) : (
                      <button className="btn sm ghost" onClick={() => setRepeat(meal)}>
                        <History /> Repeat a meal
                      </button>
                    ))}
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
          onAdd={(food, amount, grams, macros, extra, quick) => {
            const id = addEntry(date, adding.meal, food, amount, grams, macros, extra);
            if (!quick) setAdding(null); // one-tap adds keep the list open so several foods can be added in a row
            toast(`Added ${quick ? food.name.split(",")[0] + " " : ""}to ${MEAL_LABEL[adding.meal]}`, { label: "Undo", run: () => dispatch({ type: "deleteEntry", id }) });
          }}
        />
      )}

      {repeat && (
        <Sheet title={`Repeat a ${MEAL_LABEL[repeat].toLowerCase()}`} onClose={() => setRepeat(null)}>
          <div>
            {pastMeals(data.entries, repeat, date).map((pm) => (
              <button
                key={pm.date}
                className="food-row"
                onClick={() => {
                  copyMealFrom(pm.date, repeat, pm.entries);
                  setRepeat(null);
                }}
              >
                <div className="grow">
                  <div className="title">{pm.entries.map((e) => e.food.name.split(",")[0]).join(" + ")}</div>
                  <div className="sub">
                    {dateLabel(pm.date)}, {parseDate(pm.date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                    {pm.times > 1 ? ` · eaten ${pm.times}×` : ""} · {pm.entries.length} item{pm.entries.length > 1 ? "s" : ""}
                  </div>
                  <div className="pills num">
                    <span className="pill p">P {r0(pm.macros.protein)}</span>
                    <span className="pill c">C {r0(pm.macros.carbs)}</span>
                    <span className="pill f">F {r0(pm.macros.fat)}</span>
                  </div>
                </div>
                <div className="kc num">
                  <b>{fmt(r0(pm.macros.kcal))}</b>
                  <span>kcal</span>
                </div>
                <span className="plus-btn" aria-hidden>
                  <Plus />
                </span>
              </button>
            ))}
          </div>
        </Sheet>
      )}

      {quickLogOpen && <QuickLog meal={qaMeal} date={date} onClose={() => setQuickLogOpen(false)} />}

      {waterSheet && (
        <WaterSheet
          unit={p.waterUnit}
          current={waterOut(water, p)}
          onClose={() => setWaterSheet(false)}
          onApply={(amount) => {
            dispatch({ type: "addWater", date, oz: waterIn(amount, p) });
            setWaterSheet(false);
            toast(`${amount > 0 ? "Added" : "Removed"} ${fmt(Math.abs(amount), amount % 1 ? 1 : 0)} ${p.waterUnit}`, { label: "Undo", run: () => dispatch({ type: "addWater", date, oz: -waterIn(amount, p) }) });
          }}
        />
      )}

      {editing && (
        <Sheet title="Edit entry" onClose={() => setEditing(null)} tall>
          <AmountEditor
            food={editing.food}
            initial={editing.amount}
            submitLabel="Save"
            onSubmit={(amount, grams, macros, extra) => {
              dispatch({ type: "updateEntry", entry: { ...editing, amount, grams, macros, ml: extra.ml, est: extra.est } });
              setEditing(null);
            }}
            onDelete={() => {
              const e = editing;
              dispatch({ type: "deleteEntry", id: e.id });
              setEditing(null);
              toast("Entry deleted", { label: "Undo", run: () => addEntry(e.date, e.meal, e.food, e.amount, e.grams, e.macros, { ml: e.ml, est: e.est }) });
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
                      addEntry(localDateStr(), editing.meal, editing.food, editing.amount, editing.grams, editing.macros, { ml: editing.ml, est: editing.est });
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
