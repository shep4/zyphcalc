"use client";

import { useState } from "react";
import type { BatchIngredient, Food, Macros } from "@/lib/types";
import { atwaterKcal, buildBatch, describeAmount, foodFromLabel, r0, r1, scaleMacros, sumMacros } from "@/lib/nutrition";
import { uid, useStore } from "@/lib/store";
import { AddFlow } from "./AddFlow";
import { AmountEditor } from "./AmountEditor";
import { MacroLine, MacroPreview, num, Sheet, sourceTag } from "./ui";

export function Foods() {
  const { data, dispatch } = useStore();
  const [label, setLabel] = useState<Food | "new" | null>(null);
  const [batch, setBatch] = useState<Food | "new" | null>(null);

  return (
    <div>
      <div className="grid2" style={{ marginBottom: 12 }}>
        <button className="btn primary" onClick={() => setBatch("new")}>
          + Meal-prep batch
        </button>
        <button className="btn" onClick={() => setLabel("new")}>
          + Label food
        </button>
      </div>
      <div className="note" style={{ marginBottom: 12 }}>
        <b>Batch</b>: weigh every raw ingredient once, set how many containers, and each container gets exact macros.
        Add the cooked total weight and you can weigh any portion. <b>Label food</b>: type in a nutrition label.
      </div>

      <div className="card">
        <h3>My foods</h3>
        {data.customFoods.length === 0 && <div className="empty">Nothing saved yet.</div>}
        {data.customFoods.map((f) => (
          <button
            key={f.id}
            className="list-item"
            onClick={() => (f.source === "batch" ? setBatch(f) : setLabel(f))}
          >
            <div className="grow">
              <div className="ellipsis" style={{ fontWeight: 600 }}>
                {f.name}
              </div>
              {f.perServing ? (
                <div className="small muted">
                  {r0(f.perServing.kcal)} kcal / {f.servingLabel} · <MacroLine m={f.perServing} />
                </div>
              ) : f.per100g ? (
                <div className="small muted">
                  {r0(f.per100g.kcal)} kcal / 100 g · <MacroLine m={f.per100g} />
                </div>
              ) : null}
            </div>
            {sourceTag(undefined, f.source)}
          </button>
        ))}
      </div>

      {label && (
        <LabelForm
          existing={label === "new" ? undefined : label}
          onClose={() => setLabel(null)}
          onSave={(f) => {
            dispatch({ type: "saveFood", food: f });
            setLabel(null);
          }}
          onDelete={(id) => {
            dispatch({ type: "deleteFood", id });
            setLabel(null);
          }}
        />
      )}
      {batch && (
        <BatchBuilder
          existing={batch === "new" ? undefined : batch}
          onClose={() => setBatch(null)}
          onSave={(f) => {
            dispatch({ type: "saveFood", food: f });
            setBatch(null);
          }}
          onDelete={(id) => {
            dispatch({ type: "deleteFood", id });
            setBatch(null);
          }}
        />
      )}
    </div>
  );
}

type Basis = "serving" | "100g";

function LabelForm({
  existing,
  onClose,
  onSave,
  onDelete,
}: {
  existing?: Food;
  onClose: () => void;
  onSave: (f: Food) => void;
  onDelete: (id: string) => void;
}) {
  const startBasis: Basis = existing && !existing.perServing ? "100g" : "serving";
  const src: Macros | undefined = existing ? (startBasis === "100g" ? existing.per100g : existing.perServing) : undefined;
  const s = (v: number | undefined) => (v == null ? "" : String(r1(v)));

  const [basis, setBasis] = useState<Basis>(startBasis);
  const [name, setName] = useState(existing?.name ?? "");
  const [brand, setBrand] = useState(existing?.brand ?? "");
  const [servingLabel, setServingLabel] = useState(existing?.servingLabel ?? "");
  const [servingGrams, setServingGrams] = useState(s(existing?.servingGrams));
  const [kcal, setKcal] = useState(s(src?.kcal));
  const [p, setP] = useState(s(src?.protein));
  const [c, setC] = useState(s(src?.carbs));
  const [f, setF] = useState(s(src?.fat));
  const [fiber, setFiber] = useState(s(src?.fiber));
  const [sugar, setSugar] = useState(s(src?.sugar));
  const [sodium, setSodium] = useState(s(src?.sodium));

  const P = num(p) ?? 0;
  const C = num(c) ?? 0;
  const F = num(f) ?? 0;
  const est = atwaterKcal(P, C, F);
  const K = num(kcal);
  const mismatch = K != null && est > 0 && Math.abs(K - est) / Math.max(K, est) > 0.15;
  const grams = num(servingGrams);

  function build(): Food | null {
    if (!name.trim()) return null;
    const id = existing?.id ?? `custom:${uid()}`;
    if (basis === "serving") {
      return foodFromLabel(
        {
          name,
          brand,
          servingLabel: servingLabel || "serving",
          servingGrams: grams,
          kcal: K,
          protein: P,
          carbs: C,
          fat: F,
          fiber: num(fiber),
          sugar: num(sugar),
          sodium: num(sodium),
        },
        id,
      );
    }
    const per100g: Macros = {
      kcal: K ?? est,
      protein: P,
      carbs: C,
      fat: F,
      fiber: num(fiber) ?? 0,
      sugar: num(sugar) ?? 0,
      sodium: num(sodium) ?? 0,
    };
    return {
      id,
      source: "custom",
      name: name.trim(),
      brand: brand.trim() || undefined,
      per100g,
      servingLabel: grams ? servingLabel || "serving" : undefined,
      servingGrams: grams,
      portions: [],
    };
  }
  const food = build();

  return (
    <Sheet title={existing ? "Edit food" : "New label food"} onClose={onClose}>
      <div className="stack">
        <div className="grid2">
          <label className="field">
            <span>Name</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Oikos Pro yogurt" />
          </label>
          <label className="field">
            <span>Brand (optional)</span>
            <input className="input" value={brand} onChange={(e) => setBrand(e.target.value)} />
          </label>
        </div>

        <div>
          <div className="small muted" style={{ marginBottom: 6 }}>
            Label values are per…
          </div>
          <div className="tabs">
            <button className={`tab ${basis === "serving" ? "on" : ""}`} onClick={() => setBasis("serving")}>
              Serving
            </button>
            <button className={`tab ${basis === "100g" ? "on" : ""}`} onClick={() => setBasis("100g")}>
              100 g
            </button>
          </div>
        </div>

        <div className="grid2">
          <label className="field">
            <span>Serving name</span>
            <input className="input" value={servingLabel} onChange={(e) => setServingLabel(e.target.value)} placeholder="3/4 cup" />
          </label>
          <label className="field">
            <span>Serving weight (g)</span>
            <input className="input num" inputMode="decimal" value={servingGrams} onChange={(e) => setServingGrams(e.target.value)} placeholder="170" />
          </label>
        </div>
        {basis === "serving" && !grams && (
          <div className="note">
            Add the serving weight in grams (it&apos;s on the label, e.g. &ldquo;3/4 cup (170g)&rdquo;) so you can log this by weighing it.
            Without it you can only log whole servings.
          </div>
        )}

        <div className="grid4">
          <label className="field">
            <span>kcal</span>
            <input className="input num" inputMode="decimal" value={kcal} onChange={(e) => setKcal(e.target.value)} placeholder={String(r0(est))} />
          </label>
          <label className="field">
            <span className="p">Protein</span>
            <input className="input num" inputMode="decimal" value={p} onChange={(e) => setP(e.target.value)} />
          </label>
          <label className="field">
            <span className="c">Carbs</span>
            <input className="input num" inputMode="decimal" value={c} onChange={(e) => setC(e.target.value)} />
          </label>
          <label className="field">
            <span className="f">Fat</span>
            <input className="input num" inputMode="decimal" value={f} onChange={(e) => setF(e.target.value)} />
          </label>
        </div>
        <div className="grid3">
          <label className="field">
            <span>Fiber g</span>
            <input className="input num" inputMode="decimal" value={fiber} onChange={(e) => setFiber(e.target.value)} />
          </label>
          <label className="field">
            <span>Sugar g</span>
            <input className="input num" inputMode="decimal" value={sugar} onChange={(e) => setSugar(e.target.value)} />
          </label>
          <label className="field">
            <span>Sodium mg</span>
            <input className="input num" inputMode="decimal" value={sodium} onChange={(e) => setSodium(e.target.value)} />
          </label>
        </div>
        {mismatch && (
          <div className="note">
            Heads up: macros add up to {r0(est)} kcal (4/4/9) but you entered {r0(K!)}. Double-check the label — some
            difference is normal (fiber, sugar alcohols, rounding).
          </div>
        )}

        <div className="row">
          {existing && (
            <button className="btn danger" onClick={() => onDelete(existing.id)}>
              Delete
            </button>
          )}
          <button className="btn primary grow" disabled={!food} onClick={() => food && onSave(food)}>
            Save food
          </button>
        </div>
      </div>
    </Sheet>
  );
}

function BatchBuilder({
  existing,
  onClose,
  onSave,
  onDelete,
}: {
  existing?: Food;
  onClose: () => void;
  onSave: (f: Food) => void;
  onDelete: (id: string) => void;
}) {
  const [name, setName] = useState(existing?.name ?? "");
  const [containers, setContainers] = useState(String(existing?.containers ?? 5));
  const [cooked, setCooked] = useState(existing?.cookedWeight ? String(r1(existing.cookedWeight)) : "");
  const [ings, setIngs] = useState<BatchIngredient[]>(existing?.ingredients ?? []);
  const [adding, setAdding] = useState(false);
  const [editIdx, setEditIdx] = useState<number | null>(null);

  const n = Math.max(1, Math.floor(num(containers) ?? 1));
  const total = sumMacros(ings.map((i) => i.macros));
  const per = scaleMacros(total, 1 / n);
  const rawGrams = ings.reduce((s, i) => s + (i.grams ?? 0), 0);
  const cw = num(cooked);

  if (adding) {
    return (
      <AddFlow
        title="Add ingredient"
        submitLabel="Add to batch"
        allowQuick={false}
        onClose={() => setAdding(false)}
        onAdd={(food, amount, grams, macros) => {
          setIngs([...ings, { food, amount, grams, macros }]);
          setAdding(false);
        }}
      />
    );
  }

  if (editIdx != null) {
    const ing = ings[editIdx];
    return (
      <Sheet title="Edit ingredient" onClose={() => setEditIdx(null)}>
        <AmountEditor
          food={ing.food}
          initial={ing.amount}
          submitLabel="Save"
          onSubmit={(amount, grams, macros) => {
            setIngs(ings.map((x, i) => (i === editIdx ? { ...x, amount, grams, macros } : x)));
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

  return (
    <Sheet title={existing ? "Edit batch" : "New meal-prep batch"} onClose={onClose}>
      <div className="stack">
        <label className="field">
          <span>Batch name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Chicken, rice, potatoes & veg" />
        </label>
        <div className="grid2">
          <label className="field">
            <span>Containers</span>
            <input className="input num" inputMode="numeric" value={containers} onChange={(e) => setContainers(e.target.value)} />
          </label>
          <label className="field">
            <span>Cooked total weight g (optional)</span>
            <input className="input num" inputMode="decimal" value={cooked} onChange={(e) => setCooked(e.target.value)} placeholder="weigh the whole pot" />
          </label>
        </div>

        <div className="card" style={{ marginBottom: 0 }}>
          <div className="row between">
            <h3>Ingredients</h3>
            <span className="small muted num">{rawGrams > 0 ? `${r0(rawGrams)} g weighed` : ""}</span>
          </div>
          {ings.length === 0 && <div className="empty">Add each ingredient with its raw weight.</div>}
          {ings.map((i, idx) => (
            <div className="entry" key={idx} onClick={() => setEditIdx(idx)}>
              <div className="grow">
                <div className="ellipsis" style={{ fontWeight: 600, fontSize: 14 }}>
                  {i.food.name}
                </div>
                <div className="small muted">{describeAmount(i.food, i.amount)}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div className="kcal num">{r0(i.macros.kcal)}</div>
                <MacroLine m={i.macros} />
              </div>
            </div>
          ))}
          <button className="btn sm mt" onClick={() => setAdding(true)}>
            + Add ingredient
          </button>
        </div>

        {ings.length > 0 && (
          <>
            <div className="small muted">
              Whole batch: <span className="num">{r0(total.kcal).toLocaleString()} kcal</span> · <MacroLine m={total} />
            </div>
            <div className="small" style={{ fontWeight: 700 }}>
              Per container (1 of {n}){cw ? ` · ${r1(cw / n)} g each` : ""}
            </div>
            <MacroPreview m={per} />
          </>
        )}

        <div className="row">
          {existing && (
            <button className="btn danger" onClick={() => onDelete(existing.id)}>
              Delete
            </button>
          )}
          <button
            className="btn primary grow"
            disabled={ings.length === 0}
            onClick={() => onSave(buildBatch(name, ings, n, cw, existing?.id ?? `batch:${uid()}`))}
          >
            Save batch
          </button>
        </div>
      </div>
    </Sheet>
  );
}
