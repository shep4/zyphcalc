"use client";

import { useState } from "react";
import type { Amount, Food, Macros } from "@/lib/types";
import { defaultAmount } from "@/lib/nutrition";
import { AmountEditor } from "./AmountEditor";
import { FoodPicker } from "./FoodPicker";
import { Sheet } from "./ui";

/** Pick a food (USDA / recent / mine / quick), then choose how much. */
export function AddFlow({
  title,
  submitLabel,
  onClose,
  onAdd,
  allowQuick = true,
}: {
  title: string;
  submitLabel: string;
  onClose: () => void;
  onAdd: (food: Food, amount: Amount, grams: number | undefined, macros: Macros) => void;
  allowQuick?: boolean;
}) {
  const [picked, setPicked] = useState<{ food: Food; amount: Amount } | null>(null);
  return (
    <Sheet
      tall
      title={picked ? "How much?" : title}
      onClose={onClose}
      left={
        picked ? (
          <button className="iconbtn" onClick={() => setPicked(null)} aria-label="Back">
            ‹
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
          onSubmit={(amount, grams, macros) => onAdd(picked.food, amount, grams, macros)}
        />
      ) : (
        <FoodPicker allowQuick={allowQuick} onPick={(food, amount) => setPicked({ food, amount: amount ?? defaultAmount(food) })} />
      )}
    </Sheet>
  );
}
