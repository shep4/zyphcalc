"use client";

import { useMemo, useState, type ReactNode } from "react";
import { Star } from "lucide-react";
import type { Amount, Food, Macros } from "@/lib/core/types";
import { modeOptions, r0, r1, resolveAmount, type ModeOption } from "@/lib/core/nutrition";
import { prepState } from "@/lib/core/insights";
import { useStore } from "@/lib/data/store";
import { MacroPreview, num, PrepTag, SourceTag, useToast } from "./ui";

function keyOf(o: { mode: string; portionLabel?: string }) {
  return o.mode === "portion" ? `portion:${o.portionLabel}` : o.mode;
}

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
  onSubmit: (amount: Amount, grams: number | undefined, macros: Macros) => void;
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
  const q = num(qty);
  const amount: Amount = { mode: opt?.mode ?? "serving", qty: q ?? 0, portionLabel: opt?.portionLabel };
  const res = q == null ? null : resolveAmount(food, amount);
  const isFav = data.favorites.some((f) => f.id === food.id);
  const quick = amount.mode === "g" ? [50, 100, 150, 200, 250] : amount.mode === "oz" ? [2, 4, 6, 8, 12] : [0.5, 1, 1.5, 2, 3];
  const prep = prepState(food.name);

  return (
    <div className="stack">
      <div className="row" style={{ alignItems: "flex-start" }}>
        <div className="grow">
          <div style={{ fontWeight: 700, fontSize: 16, lineHeight: 1.3 }}>{food.name}</div>
          <div className="row mt-sm wrap" style={{ gap: 6 }}>
            {food.brand && <span className="small muted">{food.brand}</span>}
            <SourceTag dataType={food.dataType} source={food.source} />
            <PrepTag name={food.name} />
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

      {food.per100g && (
        <div className="tiny muted num">
          Per 100 g{prep ? ` ${prep}` : ""}: {r0(food.per100g.kcal)} kcal · P {r1(food.per100g.protein)} · C {r1(food.per100g.carbs)} · F{" "}
          {r1(food.per100g.fat)}
        </div>
      )}
      {prep === "raw" && <div className="note tiny">Raw values — weigh it before cooking.</div>}
      {prep === "cooked" && <div className="note tiny">Cooked values — weigh it after cooking.</div>}

      <div className="grid2">
        <label className="field">
          <span>Amount</span>
          <input
            className="input num"
            inputMode="decimal"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            autoFocus
            onFocus={(e) => e.target.select()}
          />
        </label>
        <label className="field">
          <span>Unit</span>
          <select className="input" value={modeKey} onChange={(e) => setModeKey(e.target.value)}>
            {options.map((o) => (
              <option key={keyOf(o)} value={keyOf(o)}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="chips">
        {quick.map((v) => (
          <button key={v} className={`chip ${q === v ? "on" : ""}`} onClick={() => setQty(String(v))}>
            {v}
            {amount.mode === "g" ? " g" : amount.mode === "oz" ? " oz" : "×"}
          </button>
        ))}
      </div>

      {res && res.ok && <MacroPreview m={res.macros} grams={res.grams} />}
      {res && !res.ok && <div className="error">{res.error}</div>}

      {extra}

      <div className="row">
        {onDelete && (
          <button className="btn danger" onClick={onDelete}>
            Delete
          </button>
        )}
        <button
          className="btn primary grow"
          disabled={!res || !res.ok || !(q && q > 0)}
          onClick={() => res && res.ok && onSubmit(amount, res.grams, res.macros)}
        >
          {submitLabel}
        </button>
      </div>
    </div>
  );
}
