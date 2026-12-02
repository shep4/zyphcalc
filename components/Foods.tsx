"use client";

import { useState } from "react";
import type { BatchIngredient, Food } from "@/lib/types";
import { buildBatch, describeAmount, r0, r1, scaleMacros, sumMacros } from "@/lib/nutrition";
import { uid, useStore } from "@/lib/store";
import { AddFlow } from "./AddFlow";
import { AmountEditor } from "./AmountEditor";
import { CustomFoodForm } from "./CustomFoodForm";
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
          + Custom food
        </button>
      </div>
      <div className="note" style={{ marginBottom: 12 }}>
        <b>Batch</b>: weigh every raw ingredient once, set how many containers, and each container gets exact macros.
        Add the cooked total weight and you can weigh any portion. <b>Custom food</b>: type in a nutrition label, then log it by weight.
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
  return (
    <Sheet tall title={existing ? "Edit food" : "New custom food"} onClose={onClose}>
      <CustomFoodForm existing={existing} submitLabel="Save food" onSubmit={onSave} onDelete={onDelete} />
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
    <Sheet tall title={existing ? "Edit batch" : "New meal-prep batch"} onClose={onClose}>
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
