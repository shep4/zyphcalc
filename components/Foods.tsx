"use client";

import { useMemo, useState, type ReactNode } from "react";
import { BookOpen, ChefHat, ChevronRight, Clock, History, Package, Plus, Scale, ScanBarcode, Search, Star, Tag, Trash2, UtensilsCrossed } from "lucide-react";
import { MEALS, MEAL_LABEL, type Amount, type BatchIngredient, type Food, type Meal } from "@/lib/core/types";
import { buildBatch, defaultAmount, describeAmount, foodBasis, localDateStr, parseDate, r0, r1, resolveAmount } from "@/lib/core/nutrition";
import { batchStats, foodHistory } from "@/lib/core/insights";
import { uid, useStore } from "@/lib/data/store";
import { AddFlow } from "./AddFlow";
import { artForFood, FoodThumb } from "./Art";
import { AmountEditor } from "./AmountEditor";
import { CustomFoodForm } from "./CustomFoodForm";
import { Bar, fmt, MacroLine, MacroPreview, mealForNow, num, PrepTag, Sheet, useToast } from "./ui";

type Filter = "all" | "prep" | "recipe" | "custom" | "fav";

function EmptyCard({ Icon, title, children, action }: { Icon: typeof Star; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty-card">
      <div className="ico">
        <Icon />
      </div>
      <h4>{title}</h4>
      <p>{children}</p>
      {action}
    </div>
  );
}

/** Log a saved / favorite / previously eaten food to today from the Foods tab. */
function LogSheet({ food, initial, onClose }: { food: Food; initial?: Amount; onClose: () => void }) {
  const { addEntry, dispatch } = useStore();
  const toast = useToast();
  const [meal, setMeal] = useState<Meal>(mealForNow());
  return (
    <Sheet tall title="Log to today" onClose={onClose}>
      <AmountEditor
        food={food}
        initial={initial ?? defaultAmount(food)}
        submitLabel={`Add to today's ${MEAL_LABEL[meal]}`}
        onSubmit={(amount, grams, macros, extra) => {
          const id = addEntry(localDateStr(), meal, food, amount, grams, macros, extra);
          toast(`Added to today's ${MEAL_LABEL[meal]}`, { label: "Undo", run: () => dispatch({ type: "deleteEntry", id }) });
          onClose();
        }}
        extra={
          <select className="input" aria-label="Meal" value={meal} onChange={(e) => setMeal(e.target.value as Meal)}>
            {MEALS.map((m) => (
              <option key={m} value={m}>
                {MEAL_LABEL[m]}
              </option>
            ))}
          </select>
        }
      />
    </Sheet>
  );
}

export function Foods() {
  const { data, dispatch, addEntry } = useStore();
  const toast = useToast();
  const [label, setLabel] = useState<Food | "new" | null>(null);
  const [batch, setBatch] = useState<{ food?: Food; kind: "prep" | "recipe" } | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [history, setHistory] = useState(false);
  const [find, setFind] = useState<"search" | "scan" | null>(null);
  const [favEdit, setFavEdit] = useState<string | null>(null);
  const [log, setLog] = useState<{ food: Food; amount?: Amount } | null>(null);

  const preps = data.customFoods.filter((f) => f.source === "batch" && f.kind !== "recipe");
  const recipes = data.customFoods.filter((f) => f.source === "batch" && f.kind === "recipe");
  const customs = data.customFoods.filter((f) => f.source === "custom");
  const hist = useMemo(() => foodHistory(data.entries).filter((h) => !h.food.id.startsWith("quick:")), [data.entries]);
  const fav = favEdit ? data.favorites.find((f) => f.id === favEdit) : null;
  const libraryEmpty = data.customFoods.length === 0 && data.favorites.length === 0 && hist.length === 0;
  const show = (k: Filter) => filter === "all" || filter === k;

  const logBtn = (food: Food, amount?: Amount) => (
    <button
      className="plus-btn"
      aria-label={`Log ${food.name}`}
      onClick={(e) => {
        e.stopPropagation();
        setLog({ food, amount });
      }}
    >
      <Plus />
    </button>
  );
  const rowProps = (open: () => void) => ({ className: "food-row", role: "button", tabIndex: 0, onClick: open, onKeyDown: (e: React.KeyboardEvent) => e.key === "Enter" && open() });

  const savedRow = (f: Food) => {
    const isRecipe = f.kind === "recipe";
    const m = (f.perServing ?? f.per100g)!;
    return (
      <div key={f.id} {...rowProps(() => (f.source === "batch" ? setBatch({ food: f, kind: isRecipe ? "recipe" : "prep" }) : setLabel(f)))}>
        <FoodThumb art={artForFood(f)} fallback={<div className="icon-tile sm">{f.source === "batch" ? <BookOpen /> : <UtensilsCrossed />}</div>} />
        <div className="grow">
          <div className="title">{f.name}</div>
          <div className="sub">
            per {f.perServing ? f.servingLabel : `100 ${foodBasis(f)}`}
            {f.brand ? ` · ${f.brand}` : ""}
          </div>
          <div className="pills num">
            <span className="pill p">P {r0(m.protein)}</span>
            <span className="pill c">C {r0(m.carbs)}</span>
            <span className="pill f">F {r0(m.fat)}</span>
          </div>
        </div>
        <div className="kc num">
          <b>{fmt(r0(m.kcal))}</b>
          <span>kcal</span>
        </div>
        {logBtn(f)}
      </div>
    );
  };

  const filters: [Filter, string, number][] = [
    ["all", "All", data.customFoods.length + data.favorites.length],
    ["prep", "Meal prep", preps.length],
    ["recipe", "Recipes", recipes.length],
    ["custom", "Custom", customs.length],
    ["fav", "Favorites", data.favorites.length],
  ];

  return (
    <div className="page-narrow">
      <div className="page-title" style={{ marginBottom: 4 }}>Foods</div>
      <div className="small muted num" style={{ margin: "0 2px 14px" }}>
        {data.customFoods.length} saved · {data.favorites.length} favorite{data.favorites.length === 1 ? "" : "s"} · {hist.length} logged
      </div>

      <div className="food-search">
        <button className="fs-input" onClick={() => setFind("search")}>
          <Search />
          <span>Search foods and brands</span>
        </button>
        <button className="fs-scan" aria-label="Scan barcode" onClick={() => setFind("scan")}>
          <ScanBarcode />
        </button>
      </div>

      <div className="create-grid">
        <button className="create primary" aria-label="New meal-prep batch" onClick={() => setBatch({ kind: "prep" })}>
          <span className="icon-tile sm">
            <Package />
          </span>
          <span className="t">Meal prep</span>
          <span className="d">Weigh once, split into containers</span>
        </button>
        <button className="create" aria-label="New recipe" onClick={() => setBatch({ kind: "recipe" })}>
          <span className="icon-tile sm">
            <BookOpen />
          </span>
          <span className="t">Recipe</span>
          <span className="d">Exact macros per serving</span>
        </button>
        <button className="create" aria-label="New custom food" onClick={() => setLabel("new")}>
          <span className="icon-tile sm">
            <Tag />
          </span>
          <span className="t">Custom food</span>
          <span className="d">Copy a nutrition label</span>
        </button>
      </div>

      {libraryEmpty ? (
        <div className="card guide">
          <div className="eyebrow">Getting started</div>
          <h3 style={{ marginTop: 6 }}>Build your food library</h3>
          <div className="small muted" style={{ marginTop: 4 }}>Everything you save or log shows up here, ready to log again in a couple of taps.</div>
          <button className="step" onClick={() => setFind("search")}>
            <b>1</b>
            <span className="grow">
              <span className="t">Search or scan what you eat</span>
              <span className="d">USDA whole foods, branded products and barcodes.</span>
            </span>
            <ChevronRight />
          </button>
          <button className="step" onClick={() => setBatch({ kind: "prep" })}>
            <b>2</b>
            <span className="grow">
              <span className="t">Batch your meal prep</span>
              <span className="d">Weigh each raw ingredient once; every container gets exact macros.</span>
            </span>
            <ChevronRight />
          </button>
          <div className="step" style={{ cursor: "default" }}>
            <b>3</b>
            <span className="grow">
              <span className="t">Star your staples</span>
              <span className="d">Tap ☆ while logging and the food becomes a one-tap Quick add.</span>
            </span>
            <Star style={{ color: "var(--amber)" }} />
          </div>
        </div>
      ) : (
        <>
          <div className="filter-row" style={{ marginBottom: 4 }}>
            {filters.map(([k, l, n]) => (
              <button key={k} className={`chip ${filter === k ? "on" : ""}`} aria-label={l} aria-pressed={filter === k} onClick={() => setFilter(k)}>
                {l}
                {k !== "all" && <span className="count num">{n}</span>}
              </button>
            ))}
          </div>

          {/* ---- meal prep ---- */}
          {show("prep") && (preps.length > 0 || filter === "prep") && (
            <div>
              <div className="section-title">
                <h2>Meal prep</h2>
                <button className="btn xs ghost muted" onClick={() => setBatch({ kind: "prep" })}>
                  <Plus /> New batch
                </button>
              </div>
              {preps.length === 0 && (
                <EmptyCard Icon={Package} title="No batches yet" action={<button className="btn sm soft" onClick={() => setBatch({ kind: "prep" })}><Plus /> Start a batch</button>}>
                  Weigh each raw ingredient once. zyphcalc splits the pot into containers and tracks how many are left.
                </EmptyCard>
              )}
              {preps.map((f) => {
                const st = batchStats(f, data.entries);
                const leftN = Math.max(0, st.remainingContainers);
                const gone = leftN <= 0.05;
                return (
                  <div key={f.id} {...rowProps(() => setBatch({ food: f, kind: "prep" }))} className={`food-row prep ${gone ? "gone" : ""}`}>
                    <FoodThumb
                      art={artForFood(f)}
                      fallback={
                        <div className="icon-tile sm">
                          <Package />
                        </div>
                      }
                    />
                    <div className="grow">
                      <div className="title">{f.name}</div>
                      <div className="sub num">
                        {gone
                          ? "All eaten — make a fresh batch"
                          : `${r1(leftN)} of ${st.containers} left${st.remainingGrams != null ? ` · ${fmt(r0(st.remainingGrams))} g` : ""}`}
                      </div>
                      {st.containers <= 14 ? (
                        <div className="pips" aria-hidden>
                          {Array.from({ length: st.containers }, (_, i) => (
                            <i key={i} className={i < Math.round(leftN) ? "on" : ""} />
                          ))}
                        </div>
                      ) : (
                        <div className="mt-sm">
                          <Bar thin value={leftN / st.containers} color="var(--teal)" />
                        </div>
                      )}
                    </div>
                    <div className="kc num">
                      <b>{fmt(r0(st.perContainer.kcal))}</b>
                      <span>kcal each</span>
                    </div>
                    {logBtn(f, { mode: "serving", qty: 1 })}
                  </div>
                );
              })}
            </div>
          )}

          {/* ---- favorites ---- */}
          {show("fav") && (data.favorites.length > 0 || filter === "fav") && (
            <div>
              <div className="section-title">
                <h2>Favorites</h2>
                <span className="tiny muted">tap to change the usual amount</span>
              </div>
              {data.favorites.length === 0 && (
                <EmptyCard Icon={Star} title="No favorites yet" action={<button className="btn sm soft" onClick={() => setFind("search")}><Search /> Find a food</button>}>
                  Tap ☆ on any food while logging. Favorites sit in Quick add on the Log screen with your usual amount.
                </EmptyCard>
              )}
              {data.favorites.map((f) => {
                const r = resolveAmount(f.food, f.amount);
                return (
                  <div key={f.id} {...rowProps(() => setFavEdit(f.id))}>
                    <FoodThumb
                      art={artForFood(f.food)}
                      fallback={
                        <div className="icon-tile sm" style={{ color: "var(--amber)" }}>
                          <Star fill="currentColor" />
                        </div>
                      }
                    />
                    <div className="grow">
                      <div className="title">{f.food.name}</div>
                      <div className="sub">usual: {describeAmount(f.food, f.amount)}</div>
                    </div>
                    {r.ok && (
                      <div className="kc num">
                        <b>{fmt(r0(r.macros.kcal))}</b>
                        <span>kcal</span>
                      </div>
                    )}
                    {logBtn(f.food, f.amount)}
                  </div>
                );
              })}
            </div>
          )}

          {/* ---- recipes ---- */}
          {show("recipe") && (recipes.length > 0 || filter === "recipe") && (
            <div>
              <div className="section-title">
                <h2>Recipes</h2>
                <button className="btn xs ghost muted" onClick={() => setBatch({ kind: "recipe" })}>
                  <Plus /> New recipe
                </button>
              </div>
              {recipes.length === 0 && (
                <EmptyCard Icon={BookOpen} title="No recipes yet" action={<button className="btn sm soft" onClick={() => setBatch({ kind: "recipe" })}><Plus /> Add a recipe</button>}>
                  For meals you cook the same way each time. Add the ingredients once and log it by the serving.
                </EmptyCard>
              )}
              {recipes.map(savedRow)}
            </div>
          )}

          {/* ---- custom foods ---- */}
          {show("custom") && (customs.length > 0 || filter === "custom") && (
            <div>
              <div className="section-title">
                <h2>Custom foods</h2>
                <button className="btn xs ghost muted" onClick={() => setLabel("new")}>
                  <Plus /> New food
                </button>
              </div>
              {customs.length === 0 && (
                <EmptyCard Icon={Tag} title="No custom foods yet" action={<button className="btn sm soft" onClick={() => setLabel("new")}><Plus /> Add from a label</button>}>
                  For anything USDA doesn&apos;t have. Copy the nutrition label once, then log it by weight or by serving.
                </EmptyCard>
              )}
              {customs.map(savedRow)}
            </div>
          )}

          {/* ---- recently logged ---- */}
          {filter === "all" && hist.length > 0 && (
            <div>
              <div className="section-title">
                <h2>Recently logged</h2>
                <button className="btn xs ghost muted" onClick={() => setHistory(true)}>
                  <History /> Full history
                </button>
              </div>
              {hist.slice(0, 5).map((h) => (
                <div key={h.food.id} {...rowProps(() => setLog({ food: h.food, amount: h.lastEntry.amount }))}>
                  <FoodThumb
                    art={artForFood(h.food)}
                    fallback={
                      <div className="icon-tile sm">
                        <Clock />
                      </div>
                    }
                  />
                  <div className="grow">
                    <div className="title">{h.food.name}</div>
                    <div className="sub num">
                      {h.count}× · last {parseDate(h.lastDate).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · {describeAmount(h.food, h.lastEntry.amount)}
                    </div>
                  </div>
                  <div className="kc num">
                    <b>{fmt(r0(h.lastEntry.macros.kcal))}</b>
                    <span>kcal</span>
                  </div>
                  {logBtn(h.food, h.lastEntry.amount)}
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {label && (
        <Sheet tall title={label === "new" ? "New custom food" : "Edit food"} onClose={() => setLabel(null)}>
          <CustomFoodForm
            existing={label === "new" ? undefined : label}
            submitLabel="Save food"
            onSubmit={(f) => {
              dispatch({ type: "saveFood", food: f });
              setLabel(null);
              toast("Food saved");
            }}
            onDelete={(id) => {
              dispatch({ type: "deleteFood", id });
              setLabel(null);
              toast("Food deleted");
            }}
          />
        </Sheet>
      )}

      {batch && <BatchBuilder existing={batch.food} kind={batch.kind} onClose={() => setBatch(null)} />}

      {history && <HistorySheet onClose={() => setHistory(false)} />}

      {log && <LogSheet food={log.food} initial={log.amount} onClose={() => setLog(null)} />}

      {fav && (
        <Sheet tall title="Favorite" onClose={() => setFavEdit(null)}>
          <AmountEditor
            food={fav.food}
            initial={fav.amount}
            hideFavorite
            submitLabel="Save usual amount"
            onSubmit={(amount) => {
              dispatch({ type: "setFavorite", fav: { ...fav, amount } });
              setFavEdit(null);
              toast("Usual amount updated");
            }}
            onDelete={() => {
              dispatch({ type: "toggleFavorite", fav });
              setFavEdit(null);
              toast("Removed from favorites");
            }}
          />
        </Sheet>
      )}

      {find && (
        <AddFlow
          title={find === "scan" ? "Scan barcode" : "Search foods"}
          submitLabel={`Add to ${MEAL_LABEL[mealForNow()]}`}
          startScan={find === "scan"}
          onClose={() => setFind(null)}
          onAdd={(food, amount, grams, macros, extra, quick) => {
            const meal = mealForNow();
            const id = addEntry(localDateStr(), meal, food, amount, grams, macros, extra);
            if (!quick) setFind(null);
            toast(`Added to today's ${MEAL_LABEL[meal]}`, { label: "Undo", run: () => dispatch({ type: "deleteEntry", id }) });
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function HistorySheet({ onClose }: { onClose: () => void }) {
  const { data, addEntry, dispatch } = useStore();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [pick, setPick] = useState<string | null>(null);
  const [meal, setMeal] = useState<Meal>(mealForNow());
  const items = foodHistory(data.entries).filter((h) => !q || h.food.name.toLowerCase().includes(q.toLowerCase()));
  const item = pick ? items.find((h) => h.food.id === pick) : null;

  if (item) {
    return (
      <Sheet tall title="Log again" onClose={onClose}>
        <AmountEditor
          food={item.food}
          initial={item.lastEntry.amount}
          submitLabel={`Add to today's ${MEAL_LABEL[meal]}`}
          onSubmit={(amount, grams, macros, extra) => {
            const id = addEntry(localDateStr(), meal, item.food, amount, grams, macros, extra);
            toast(`Added to today's ${MEAL_LABEL[meal]}`, { label: "Undo", run: () => dispatch({ type: "deleteEntry", id }) });
            setPick(null);
          }}
          extra={
            <select className="input" value={meal} onChange={(e) => setMeal(e.target.value as Meal)}>
              {MEALS.map((m) => (
                <option key={m} value={m}>
                  {MEAL_LABEL[m]}
                </option>
              ))}
            </select>
          }
        />
      </Sheet>
    );
  }

  return (
    <Sheet tall title="Food history" onClose={onClose}>
      <div className="stack">
        <input className="input" placeholder="Filter your foods" value={q} onChange={(e) => setQ(e.target.value)} />
        {items.length === 0 && <div className="empty">Nothing logged yet.</div>}
        <div>
          {items.map((h) => (
            <button key={h.food.id} className="food-row" onClick={() => setPick(h.food.id)}>
              <div className="grow">
                <div className="title">{h.food.name}</div>
                <div className="sub">
                  {h.count}× · last {parseDate(h.lastDate).toLocaleDateString(undefined, { month: "short", day: "numeric" })} ·{" "}
                  {describeAmount(h.food, h.lastEntry.amount)}
                </div>
              </div>
              <PrepTag name={h.food.name} />
            </button>
          ))}
        </div>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------

function BatchBuilder({ existing, kind: initialKind, onClose }: { existing?: Food; kind: "prep" | "recipe"; onClose: () => void }) {
  const { data, dispatch, addEntry } = useStore();
  const toast = useToast();
  const [kind, setKind] = useState<"prep" | "recipe">(existing?.kind ?? initialKind);
  const [name, setName] = useState(existing?.name ?? "");
  const [containers, setContainers] = useState(String(existing?.containers ?? (initialKind === "recipe" ? 4 : 5)));
  const [cooked, setCooked] = useState(existing?.cookedWeight ? String(r1(existing.cookedWeight)) : "");
  const [ings, setIngs] = useState<BatchIngredient[]>(existing?.ingredients ?? []);
  const [adding, setAdding] = useState(false);
  const [editIdx, setEditIdx] = useState<number | null>(null);
  const [portion, setPortion] = useState("");
  const [meal, setMeal] = useState<Meal>(mealForNow());

  const n = Math.max(1, Math.floor(num(containers) ?? 1));
  const cw = num(cooked);
  const id = existing?.id ?? `batch:${uid()}`;
  const draft: Food = { ...buildBatch(name, ings, n, cw, id), kind, madeAt: existing?.madeAt ?? Date.now() };
  const st = batchStats(draft, existing ? data.entries : []);
  const unit = kind === "recipe" ? "serving" : "container";
  const pg = num(portion);
  const portionRes = pg && pg > 0 ? resolveAmount(draft, { mode: "g", qty: pg }) : null;

  if (adding) {
    return (
      <AddFlow
        title="Add ingredient"
        submitLabel="Add to batch"
        allowQuick={false}
        onClose={() => setAdding(false)}
        onAdd={(food, amount, grams, macros, extra) => {
          setIngs([...ings, { food, amount, grams, macros, ml: extra.ml, est: extra.est }]);
          setAdding(false);
        }}
      />
    );
  }

  if (editIdx != null) {
    const ing = ings[editIdx];
    return (
      <Sheet tall title="Edit ingredient" onClose={() => setEditIdx(null)}>
        <AmountEditor
          food={ing.food}
          initial={ing.amount}
          hideFavorite
          submitLabel="Save"
          onSubmit={(amount, grams, macros, extra) => {
            setIngs(ings.map((x, i) => (i === editIdx ? { ...x, amount, grams, macros, ml: extra.ml, est: extra.est } : x)));
            setEditIdx(null);
          }}
          onDelete={() => {
            setIngs(ings.filter((_, i) => i !== editIdx));
            setEditIdx(null);
          }}
        />
      </Sheet>
    );
  }

  function save(fresh = false) {
    const food: Food = { ...draft, madeAt: fresh || !existing ? Date.now() : existing.madeAt ?? 0 };
    dispatch({ type: "saveFood", food });
    toast(fresh ? "Fresh batch started — remaining reset" : kind === "recipe" ? "Recipe saved" : "Batch saved");
    onClose();
  }

  return (
    <Sheet tall title={existing ? (kind === "recipe" ? "Recipe" : "Meal-prep batch") : kind === "recipe" ? "New recipe" : "New meal-prep batch"} onClose={onClose}>
      <div className="stack">
        <div className="tabs">
          <button className={`tab ${kind === "prep" ? "on" : ""}`} onClick={() => setKind("prep")}>
            <Package /> Meal prep
          </button>
          <button className={`tab ${kind === "recipe" ? "on" : ""}`} onClick={() => setKind("recipe")}>
            <BookOpen /> Recipe
          </button>
        </div>
        <label className="field">
          <span>Name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "recipe" ? "Chicken tacos" : "Chicken, rice, potatoes & veg"} />
        </label>
        <div className="grid2">
          <label className="field">
            <span>{kind === "recipe" ? "Servings" : "Containers"}</span>
            <input className="input num" inputMode="numeric" value={containers} onChange={(e) => setContainers(e.target.value)} />
          </label>
          <label className="field">
            <span>Cooked total weight (g)</span>
            <div className="suffix">
              <input className="input num" inputMode="decimal" value={cooked} onChange={(e) => setCooked(e.target.value)} placeholder="optional" />
              <em>g</em>
            </div>
          </label>
        </div>
        {!cw && <div className="tiny muted">Weigh the whole pot after cooking (minus the pot) to unlock per-gram macros and weighing portions.</div>}

        <div className="subcard">
          <div className="row between">
            <span className="bold">Ingredients</span>
            <span className="tiny muted num">{st.rawGrams > 0 ? `${fmt(r0(st.rawGrams))} g weighed` : ""}</span>
          </div>
          {ings.length === 0 && <div className="empty">Add each ingredient with its raw weight.</div>}
          {ings.map((i, idx) => (
            <div className="entry" key={idx} onClick={() => setEditIdx(idx)}>
              <div className="grow">
                <div className="ellipsis" style={{ fontWeight: 600, fontSize: 14 }}>
                  {i.food.name}
                </div>
                <div className="tiny muted row" style={{ gap: 6 }}>
                  {describeAmount(i.food, i.amount)} <PrepTag name={i.food.name} />
                  {i.est && <span className="est-mark" title={i.est}>estimate</span>}
                </div>
              </div>
              <div className="right">
                <div className="kcal num">{fmt(r0(i.macros.kcal))}</div>
                <MacroLine m={i.macros} />
              </div>
            </div>
          ))}
          <button className="btn sm soft mt" onClick={() => setAdding(true)}>
            <Plus /> Add ingredient
          </button>
        </div>

        {ings.length > 0 && (
          <>
            <MacroPreview m={st.perContainer} label={`Per ${unit} (1 of ${n})${st.containerGrams ? ` · ${fmt(r1(st.containerGrams), 1)} g` : ""}`} />
            <div className="grid2">
              <div className="subcard">
                <div className="label">Whole batch</div>
                <div className="bold num mt-sm">{fmt(r0(st.totalMacros.kcal))} kcal</div>
                <MacroLine m={st.totalMacros} />
              </div>
              <div className="subcard">
                <div className="label">Per 100 g cooked</div>
                {st.per100g ? (
                  <>
                    <div className="bold num mt-sm">{fmt(r1(st.per100g.kcal), 1)} kcal</div>
                    <MacroLine m={st.per100g} />
                    <div className="tiny muted mt-sm num">{r1(st.perGram!.kcal * 10) / 10} kcal / g</div>
                  </>
                ) : (
                  <div className="tiny muted mt-sm">Add cooked weight</div>
                )}
              </div>
            </div>

            {kind === "prep" && existing && (
              <div className="subcard">
                <div className="row between">
                  <span className="bold">Remaining</span>
                  <span className="tiny muted">
                    since {new Date(existing.madeAt ?? 0).toLocaleDateString(undefined, { month: "short", day: "numeric" })} ·{" "}
                    {st.entriesSinceMade} portion{st.entriesSinceMade === 1 ? "" : "s"} logged
                  </span>
                </div>
                <div className="row mt" style={{ gap: 16 }}>
                  <div>
                    <div className="kpi num">{r1(st.remainingContainers)}</div>
                    <div className="tiny muted">of {n} {unit}s</div>
                  </div>
                  {st.remainingGrams != null && (
                    <div>
                      <div className="kpi num">{fmt(r0(st.remainingGrams))}</div>
                      <div className="tiny muted">g left</div>
                    </div>
                  )}
                  <div className="grow right">
                    <div className="bold num">{fmt(r0(st.remainingMacros.kcal))} kcal</div>
                    <MacroLine m={st.remainingMacros} />
                  </div>
                </div>
                <button className="btn sm block mt" onClick={() => save(true)}>
                  Made a fresh batch — reset remaining
                </button>
              </div>
            )}

            {cw ? (
              <div className="subcard stack-sm">
                <div className="row bold" style={{ gap: 8 }}>
                  <Scale size={17} /> Weigh a portion
                </div>
                <div className="suffix">
                  <input className="input num" inputMode="decimal" value={portion} onChange={(e) => setPortion(e.target.value)} placeholder="grams on the scale" />
                  <em>g</em>
                </div>
                {portionRes && portionRes.ok && (
                  <>
                    <MacroPreview m={portionRes.macros} grams={pg} />
                    {existing && (
                      <div className="row">
                        <select className="input" style={{ flex: 1 }} value={meal} onChange={(e) => setMeal(e.target.value as Meal)}>
                          {MEALS.map((m) => (
                            <option key={m} value={m}>
                              {MEAL_LABEL[m]}
                            </option>
                          ))}
                        </select>
                        <button
                          className="btn primary"
                          onClick={() => {
                            const eid = addEntry(localDateStr(), meal, existing, { mode: "g", qty: pg! }, pg, portionRes.macros);
                            toast(`Logged ${r1(pg!)} g to today's ${MEAL_LABEL[meal]}`, { label: "Undo", run: () => dispatch({ type: "deleteEntry", id: eid }) });
                            setPortion("");
                          }}
                        >
                          Log it
                        </button>
                      </div>
                    )}
                    {!existing && <div className="tiny muted">Save the batch first to log portions from it.</div>}
                  </>
                )}
              </div>
            ) : null}
          </>
        )}

        <div className="row">
          {existing && (
            <button
              className="btn danger"
              onClick={() => {
                dispatch({ type: "deleteFood", id: existing.id });
                toast("Deleted — past log entries keep their numbers");
                onClose();
              }}
            >
              <Trash2 />
            </button>
          )}
          <button className="btn primary lg grow" disabled={ings.length === 0} onClick={() => save(false)}>
            <ChefHat /> Save {kind === "recipe" ? "recipe" : "batch"}
          </button>
        </div>
      </div>
    </Sheet>
  );
}

