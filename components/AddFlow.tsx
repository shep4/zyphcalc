"use client";

import { useState } from "react";
import { ChevronLeft } from "lucide-react";
import type { Amount, Food, Macros } from "@/lib/core/types";
import { defaultAmount } from "@/lib/core/nutrition";
import { AmountEditor } from "./AmountEditor";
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
  onAdd: (food: Food, amount: Amount, grams: number | undefined, macros: Macros) => void;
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
          onSubmit={(amount, grams, macros) => onAdd(picked.food, amount, grams, macros)}
        />
      ) : (
        <FoodPicker
          allowQuick={allowQuick}
          startScan={startScan}
          onPick={(food, amount) => setPicked({ food, amount: amount ?? defaultAmount(food) })}
        />
      )}
    </Sheet>
  );
}
