"use client";

import { useState } from "react";
import { BookOpen, ChefHat, History, Package, Plus, Scale, ScanBarcode, Star, Trash2, UtensilsCrossed } from "lucide-react";
import { MEALS, MEAL_LABEL, type BatchIngredient, type Food, type Meal } from "@/lib/core/types";
import { buildBatch, describeAmount, foodBasis, localDateStr, parseDate, r0, r1, resolveAmount } from "@/lib/core/nutrition";
import { batchStats, foodHistory } from "@/lib/core/insights";
import { uid, useStore } from "@/lib/data/store";
import { AddFlow } from "./AddFlow";
import { AmountEditor } from "./AmountEditor";
import { CustomFoodForm } from "./CustomFoodForm";
import { fmt, MacroLine, MacroPreview, mealForNow, num, PrepTag, Sheet, SourceTag, useToast } from "./ui";

type Filter = "all" | "prep" | "recipe" | "custom" | "fav";

export function Foods() {
  const { data, dispatch, addEntry } = useStore();
  const toast = useToast();
  const [label, setLabel] = useState<Food | "new" | null>(null);
  const [batch, setBatch] = useState<{ food?: Food; kind: "prep" | "recipe" } | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [history, setHistory] = useState(false);
  const [scan, setScan] = useState(false);
  const [favEdit, setFavEdit] = useState<string | null>(null);

  const foods = data.customFoods.filter((f) => {
    if (filter === "prep") return f.source === "batch" && f.kind !== "recipe";
    if (filter === "recipe") return f.source === "batch" && f.kind === "recipe";
    if (filter === "custom") return f.source === "custom";
    return true;
  });
  const fav = favEdit ? data.favorites.find((f) => f.id === favEdit) : null;

  return (
    <div className="page-narrow">
      <div className="page-title">Foods</div>

      <div className="grid3 stagger" style={{ marginBottom: 14 }}>
        <button className="card tight center" style={{ margin: 0, cursor: "pointer", color: "inherit" }} onClick={() => setScan(true)}>
          <ScanBarcode style={{ margin: "2px auto 6px", display: "block", color: "var(--teal)" }} />
          <div className="small bold">Scan barcode</div>
        </button>
        <button className="card tight center" style={{ margin: 0, cursor: "pointer", color: "inherit" }} onClick={() => setFilter("fav")}>
          <Star style={{ margin: "2px auto 6px", display: "block", color: "var(--amber)" }} />
          <div className="small bold">Favorites</div>
        </button>
        <button className="card tight center" style={{ margin: 0, cursor: "pointer", color: "inherit" }} onClick={() => setHistory(true)}>
          <History style={{ margin: "2px auto 6px", display: "block", color: "var(--purple)" }} />
          <div className="small bold">History</div>
        </button>
      </div>

      <button className="btn primary lg block" style={{ marginBottom: 10 }} onClick={() => setBatch({ kind: "prep" })}>
        <Package /> New meal-prep batch
      </button>
      <div className="grid2" style={{ marginBottom: 16 }}>
        <button className="btn soft" onClick={() => setBatch({ kind: "recipe" })}>
          <BookOpen /> Recipe
        </button>
        <button className="btn soft" onClick={() => setLabel("new")}>
          <Plus /> Custom food
        </button>
      </div>

      <div className="hscroll" style={{ marginBottom: 10 }}>
        {(
          [
            ["all", "All"],
            ["prep", "Meal prep"],
            ["recipe", "Recipes"],
            ["custom", "Custom"],
            ["fav", "Favorites"],
          ] as [Filter, string][]
        ).map(([k, l]) => (
          <button key={k} className={`chip ${filter === k ? "on" : ""}`} onClick={() => setFilter(k)}>
            {l}
          </button>
        ))}
      </div>

      {filter === "fav" ? (
        <div>
          <div className="section-title">
            <h2>Favorites</h2>
          </div>
          <div className="tiny muted" style={{ margin: "-4px 2px 10px" }}>One tap from Quick add on the Log screen. Tap to change the usual amount.</div>
          {data.favorites.length === 0 && <div className="empty">Tap ☆ on any food while logging to pin it here.</div>}
          {data.favorites.map((f) => (
            <button key={f.id} className="food-row" onClick={() => setFavEdit(f.id)}>
              <div className="icon-tile sm" style={{ color: "var(--amber)" }}>
                <Star fill="currentColor" />
              </div>
              <div className="grow">
                <div className="title">{f.food.name}</div>
                <div className="sub">usual: {describeAmount(f.food, f.amount)}</div>
              </div>
              <SourceTag dataType={f.food.dataType} source={f.food.source} />
            </button>
          ))}
        </div>
      ) : (
        <div>
          <div className="section-title">
            <h2>My foods</h2>
            <span className="tiny muted num">{foods.length}</span>
          </div>
          {foods.length === 0 && (
            <div className="empty">
              {filter === "all"
                ? "Nothing saved yet. Meal prep: weigh each raw ingredient once and every container gets exact macros."
                : "Nothing here yet."}
            </div>
          )}
          {foods.map((f) => {
            const isBatch = f.source === "batch";
            const st = isBatch && f.kind !== "recipe" ? batchStats(f, data.entries) : null;
            return (
              <button
                key={f.id}
                className="food-row"
                onClick={() => (isBatch ? setBatch({ food: f, kind: f.kind === "recipe" ? "recipe" : "prep" }) : setLabel(f))}
              >
                <div className="icon-tile sm">{isBatch ? f.kind === "recipe" ? <BookOpen /> : <Package /> : <UtensilsCrossed />}</div>
                <div className="grow">
                  <div className="title">{f.name}</div>
                  <div className="sub">
                    per {f.perServing ? f.servingLabel : `100 ${foodBasis(f)}`} · <MacroLine m={(f.perServing ?? f.per100g)!} />
                  </div>
                  {st && (
                    <div className="tiny mt-sm" style={{ color: st.remainingContainers > 0.05 ? "var(--teal)" : "var(--muted)" }}>
                      {st.remainingContainers > 0.05
                        ? `${r1(st.remainingContainers)} of ${st.containers} left${st.remainingGrams != null ? ` · ${fmt(r0(st.remainingGrams))} g` : ""}`
                        : "All eaten — make a fresh batch"}
                    </div>
                  )}
                </div>
                <div className="kc num">
                  <b>{fmt(r0((f.perServing ?? f.per100g)!.kcal))}</b>
                  <span>kcal</span>
                </div>
              </button>
            );
          })}
        </div>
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

      {scan && (
        <AddFlow
          title="Scan barcode"
          submitLabel={`Add to ${MEAL_LABEL[mealForNow()]}`}
          startScan
          onClose={() => setScan(false)}
          onAdd={(food, amount, grams, macros, extra, quick) => {
            const meal = mealForNow();
            const id = addEntry(localDateStr(), meal, food, amount, grams, macros, extra);
            if (!quick) setScan(false);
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

