"use client";

import { useLayoutEffect, useRef, useState } from "react";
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
  const wrap = useRef<HTMLDivElement>(null);
  const scroll = useRef(0);
  const body = () => wrap.current?.closest(".sheet-body") as HTMLElement | null;

  // The picker stays mounted (just hidden) while the amount is chosen, so going back returns to the same search,
  // filters and scroll position instead of an empty search box.
  function pick(food: Food, amount: Amount) {
    scroll.current = body()?.scrollTop ?? 0;
    setPicked({ food, amount });
  }
  function back() {
    setPicked(null);
  }
  useLayoutEffect(() => {
    const el = body();
    if (el) el.scrollTop = picked ? 0 : scroll.current;
  }, [picked]);

  return (
    <Sheet
      tall
      title={picked ? "How much?" : title}
      // On the amount step, closing steps back to the list first; closing the list leaves the flow.
      onClose={picked ? back : onClose}
      closeLabel={picked ? "Back to results" : "Close"}
      left={
        picked ? (
          <button className="iconbtn sm" onClick={back} aria-label="Back">
            <ChevronLeft />
          </button>
        ) : undefined
      }
    >
      <div ref={wrap}>
        {picked && (
          <AmountEditor
            key={picked.food.id}
            food={picked.food}
            initial={picked.amount}
            submitLabel={submitLabel}
            onSubmit={(amount, grams, macros, extra) => onAdd(picked.food, amount, grams, macros, extra)}
          />
        )}
        <div hidden={!!picked}>
          <FoodPicker
            allowQuick={allowQuick}
            startScan={startScan}
            onQuick={
              allowQuick
                ? (food, amount) => {
                    const r = resolveAmount(food, amount);
                    if (r.ok) onAdd(food, amount, r.grams, r.macros, { ml: r.ml, est: r.estimated }, true);
                    else pick(food, amount);
                  }
                : undefined
            }
            onPick={(food, amount) => pick(food, amount ?? defaultAmount(food))}
          />
        </div>
      </div>
    </Sheet>
  );
}
