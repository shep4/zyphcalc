"use client";

import { useMemo, useState } from "react";
import type { Amount, Food, Macros } from "@/lib/types";
import { modeOptions, resolveAmount, type ModeOption } from "@/lib/nutrition";
import { MacroPreview, sourceTag } from "./ui";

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
}: {
  food: Food;
  initial: Amount;
  submitLabel: string;
  onSubmit: (amount: Amount, grams: number | undefined, macros: Macros) => void;
  onDelete?: () => void;
  extra?: React.ReactNode;
}) {
  const options: ModeOption[] = useMemo(() => modeOptions(food), [food]);
  const initialKey = options.some((o) => keyOf(o) === keyOf(initial)) ? keyOf(initial) : options[0] ? keyOf(options[0]) : "serving";
  const [modeKey, setModeKey] = useState(initialKey);
  const [qty, setQty] = useState(String(initial.qty));

  const opt = options.find((o) => keyOf(o) === modeKey);
  const amount: Amount = { mode: opt?.mode ?? "serving", qty: Number(qty), portionLabel: opt?.portionLabel };
  const res = qty.trim() === "" ? null : resolveAmount(food, amount);

  const quick = amount.mode === "g" ? [50, 100, 150, 200, 250] : amount.mode === "oz" ? [2, 4, 6, 8, 12] : [0.5, 1, 1.5, 2, 3];

  return (
    <div className="stack">
      <div>
        <div className="row" style={{ alignItems: "flex-start" }}>
          <div className="grow">
            <div style={{ fontWeight: 700 }}>{food.name}</div>
            {food.brand && <div className="small muted">{food.brand}</div>}
          </div>
          {sourceTag(food.dataType, food.source)}
        </div>
      </div>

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
        {quick.map((q) => (
          <button key={q} className={`chip ${Number(qty) === q ? "on" : ""}`} onClick={() => setQty(String(q))}>
            {q}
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
          disabled={!res || !res.ok || !(Number(qty) > 0)}
          onClick={() => res && res.ok && onSubmit(amount, res.grams, res.macros)}
        >
          {submitLabel}
        </button>
      </div>
    </div>
  );
}
