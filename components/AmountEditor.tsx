"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Minus, Plus, Star } from "lucide-react";
import type { Amount, Food, Macros } from "@/lib/core/types";
import { energyCheck, foodBasis, modeOptions, r0, r1, resolveAmount, type ModeOption } from "@/lib/core/nutrition";
import { prepState } from "@/lib/core/insights";
import { useStore } from "@/lib/data/store";
import { fmt, num, PrepTag, SourceTag, useToast } from "./ui";

export type AmountExtra = { ml?: number; est?: string };

function keyOf(o: { mode: string; portionLabel?: string }) {
  return o.mode === "portion" ? `portion:${o.portionLabel}` : o.mode;
}

const STEP: Record<string, number> = { g: 5, oz: 0.5, ml: 10, floz: 1, serving: 0.5, portion: 0.5 };
const QUICK: Record<string, number[]> = {
  g: [50, 100, 150, 200, 250],
  oz: [2, 4, 6, 8, 12],
  ml: [15, 100, 240, 355, 500],
  floz: [1, 4, 8, 12, 16],
  serving: [0.5, 1, 1.5, 2, 3],
  portion: [0.5, 1, 1.5, 2, 3],
};
const UNIT: Record<string, string> = { g: " g", oz: " oz", ml: " ml", floz: " fl oz", serving: "×", portion: "×" };

export function AmountEditor({
  food,
  initial,
  submitLabel,
  onSubmit,
  onDelete,
  extra,
  hideFavorite,
}: {
  food: Food;
  initial: Amount;
  submitLabel: string;
  onSubmit: (amount: Amount, grams: number | undefined, macros: Macros, extra: AmountExtra) => void;
  onDelete?: () => void;
  extra?: ReactNode;
  hideFavorite?: boolean;
}) {
  const { data, dispatch } = useStore();
  const toast = useToast();
  const options: ModeOption[] = useMemo(() => modeOptions(food), [food]);
  const initialKey = options.some((o) => keyOf(o) === keyOf(initial)) ? keyOf(initial) : options[0] ? keyOf(options[0]) : "serving";
  const [modeKey, setModeKey] = useState(initialKey);
  const [qty, setQty] = useState(String(initial.qty));

  const opt = options.find((o) => keyOf(o) === modeKey);
  const mode = opt?.mode ?? "serving";
  const q = num(qty);
  const amount: Amount = { mode, qty: q ?? 0, portionLabel: opt?.portionLabel };
  const res = q == null ? null : resolveAmount(food, amount);
  const isFav = data.favorites.some((f) => f.id === food.id);
  const prep = prepState(food.name);
  const basis = foodBasis(food);
  const check = food.per100g ? energyCheck(food.per100g) : food.perServing ? energyCheck(food.perServing) : null;
  const m = res && res.ok ? res.macros : null;

  const bump = (dir: 1 | -1) => {
    const step = STEP[mode];
    const next = Math.max(0, Math.round(((q ?? 0) + dir * step) / step) * step);
    setQty(String(Math.round(next * 100) / 100));
  };

  return (
    <div className="stack">
      <div className="row" style={{ alignItems: "flex-start" }}>
        <div className="grow">
          <div style={{ fontWeight: 750, fontSize: 17, lineHeight: 1.25, letterSpacing: "-0.01em" }}>{food.name}</div>
          <div className="row mt-sm wrap" style={{ gap: 6 }}>
            {food.brand && <span className="small muted">{food.brand}</span>}
            <SourceTag dataType={food.dataType} source={food.source} />
            <PrepTag name={food.name} />
            {basis === "ml" && <span className="tag b">by volume</span>}
          </div>
        </div>
        {!hideFavorite && !food.id.startsWith("quick:") && (
          <button
            className={`iconbtn ${isFav ? "on" : ""}`}
            aria-label={isFav ? "Remove from favorites" : "Add to favorites"}
            onClick={() => {
              dispatch({ type: "toggleFavorite", fav: { id: food.id, food, amount: q && q > 0 ? amount : initial } });
              toast(isFav ? "Removed from favorites" : "Added to favorites — one tap from the Log screen");
            }}
          >
            <Star fill={isFav ? "currentColor" : "none"} />
          </button>
        )}
      </div>

      <div className="subcard">
        <div className="kcal-hero num">
          <b>{m ? fmt(r0(m.kcal)) : "—"}</b>
          <span className="muted small">kcal</span>
        </div>
        <div className="grid3 center mt num">
          <div>
            <div className="kpi p" style={{ fontSize: 19 }}>{m ? r1(m.protein) : "—"}</div>
            <div className="tiny muted">protein g</div>
          </div>
          <div>
            <div className="kpi c" style={{ fontSize: 19 }}>{m ? r1(m.carbs) : "—"}</div>
            <div className="tiny muted">carbs g</div>
          </div>
          <div>
            <div className="kpi f" style={{ fontSize: 19 }}>{m ? r1(m.fat) : "—"}</div>
            <div className="tiny muted">fat g</div>
          </div>
        </div>
        {m && res && res.ok && (
          <div className="tiny muted mt-sm center num">
            {res.ml != null ? `${r1(res.ml)} ml · ` : res.grams != null ? `${r1(res.grams)} g · ` : ""}fiber {r1(m.fiber)} g · sugar {r1(m.sugar)} g · sodium{" "}
            {fmt(r0(m.sodium))} mg
          </div>
        )}
      </div>

      {res && !res.ok && <div className="error">{res.error}</div>}
      {res && res.ok && res.estimated && <div className="note est tiny">≈ {res.estimated} Use ml, fl oz or servings for an exact number.</div>}

      <div>
        <div className="eyebrow" style={{ marginBottom: 7 }}>Amount</div>
        <div className="stepper">
          <button className="iconbtn" onClick={() => bump(-1)} aria-label="Less">
            <Minus />
          </button>
          <input
            className="input num"
            inputMode="decimal"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            onFocus={(e) => e.target.select()}
            autoFocus
            aria-label="Amount"
          />
          <button className="iconbtn" onClick={() => bump(1)} aria-label="More">
            <Plus />
          </button>
        </div>
      </div>

      <div>
        <div className="eyebrow" style={{ marginBottom: 7 }}>Unit</div>
        <div className="unit-chips" role="radiogroup" aria-label="Unit">
          {options.map((o) => (
            <button key={keyOf(o)} role="radio" aria-checked={keyOf(o) === modeKey} className={`chip ${keyOf(o) === modeKey ? "on" : ""}`} onClick={() => setModeKey(keyOf(o))}>
              {o.short}
            </button>
          ))}
        </div>
        {opt && opt.label !== opt.short && <div className="tiny muted mt-sm">{opt.label}</div>}
      </div>

      <div className="chips">
        {QUICK[mode].map((v) => (
          <button key={v} className={`chip ${q === v ? "on" : ""}`} onClick={() => setQty(String(v))}>
            {v}
            {UNIT[mode]}
          </button>
        ))}
      </div>

      {food.per100g && (
        <div className="tiny muted num">
          Per 100 {basis}
          {prep ? ` (${prep})` : ""}: {r0(food.per100g.kcal)} kcal · P {r1(food.per100g.protein)} · C {r1(food.per100g.carbs)} · F {r1(food.per100g.fat)}
          {prep === "raw" && " — weigh before cooking."}
          {prep === "cooked" && " — weigh after cooking."}
        </div>
      )}
      {check && check.notable && (
        <div className="tiny muted">
          Calories are the {food.source === "usda" ? "USDA/label" : "label"} value. The macros alone would give {r0(check.fromMacros)} kcal per{" "}
          {food.per100g ? `100 ${basis}` : "serving"} (4/4/9) — the gap is normal for alcohol, fiber, sugar alcohols or label rounding.
        </div>
      )}

      {extra}

      <div className="sheet-foot row">
        {onDelete && (
          <button className="btn danger lg" onClick={onDelete}>
            Delete
          </button>
        )}
        <button
          className="btn primary lg grow"
          disabled={!res || !res.ok || !(q && q > 0)}
          onClick={() => res && res.ok && onSubmit(amount, res.grams, res.macros, { ml: res.ml, est: res.estimated })}
        >
          {submitLabel}
        </button>
      </div>
    </div>
  );
}
