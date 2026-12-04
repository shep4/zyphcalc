"use client";

import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import type { Amount, Food, Macros } from "@/lib/core/types";
import { defaultAmount, resolveAmount } from "@/lib/core/nutrition";
import { AmountEditor, type AmountExtra } from "./AmountEditor";
import { FoodPicker } from "./FoodPicker";
import { Sheet } from "./ui";

/** Pick a food (USDA / recent / saved / custom / barcode), then choose how much. */
export function AddFlow({
  title,
  submitLabel,
  onClose,
  onAdd,
  allowQuick = true,
  startScan = false,
}: {
  title: string;
  submitLabel: string;
  onClose: () => void;
  onAdd: (food: Food, amount: Amount, grams: number | undefined, macros: Macros, extra: AmountExtra, quick?: boolean) => void;
  allowQuick?: boolean;
  startScan?: boolean;
}) {
  const [picked, setPicked] = useState<{ food: Food; amount: Amount } | null>(null);
  return (
    <Sheet
      tall
      title={picked ? "How much?" : title}
      onClose={onClose}
      left={
        picked ? (
          <button className="iconbtn sm" onClick={() => setPicked(null)} aria-label="Back">
            <ChevronLeft />
          </button>
        ) : undefined
      }
    >
      {picked ? (
        <AmountEditor
          key={picked.food.id}
          food={picked.food}
          initial={picked.amount}
          submitLabel={submitLabel}
          onSubmit={(amount, grams, macros, extra) => onAdd(picked.food, amount, grams, macros, extra)}
        />
      ) : (
        <FoodPicker
          allowQuick={allowQuick}
          startScan={startScan}
          onQuick={
            allowQuick
              ? (food, amount) => {
                  const r = resolveAmount(food, amount);
                  if (r.ok) onAdd(food, amount, r.grams, r.macros, { ml: r.ml, est: r.estimated }, true);
                  else setPicked({ food, amount });
                }
              : undefined
          }
          onPick={(food, amount) => setPicked({ food, amount: amount ?? defaultAmount(food) })}
        />
      )}
    </Sheet>
  );
}
