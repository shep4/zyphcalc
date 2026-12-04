"use client";

import { useState, type ReactNode } from "react";
import type { Food, Macros } from "@/lib/core/types";
import { atwaterKcal, densityFor, foodBasis, foodFromLabel, r0, r1 } from "@/lib/core/nutrition";
import { uid } from "@/lib/data/store";
import { num } from "./ui";

type Basis = "serving" | "100g";

/**
 * Enter a food from its nutrition label. Values can be per serving (with the serving's grams)
 * or per 100 g — either way the food can then be logged by weighing it.
 */
export function CustomFoodForm({
  existing,
  submitLabel,
  onSubmit,
  onDelete,
  extra,
}: {
  existing?: Food;
  submitLabel: string;
  onSubmit: (f: Food) => void;
  onDelete?: (id: string) => void;
  extra?: ReactNode;
}) {
  const startBasis: Basis = existing && !existing.perServing ? "100g" : "serving";
  const src: Macros | undefined = existing ? (startBasis === "100g" ? existing.per100g : existing.perServing) : undefined;
  const s = (v: number | undefined) => (v == null ? "" : String(r1(v)));

  const [basis, setBasis] = useState<Basis>(startBasis);
  const [name, setName] = useState(existing?.name ?? "");
  const [brand, setBrand] = useState(existing?.brand ?? "");
  const [servingLabel, setServingLabel] = useState(existing?.servingLabel ?? "");
  const [servingGrams, setServingGrams] = useState(s(existing?.servingGrams));
  const [unit, setUnit] = useState<"g" | "ml">(existing ? foodBasis(existing) : "g");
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
  const weighable = basis === "100g" || (grams != null && grams > 0);

  function build(): Food | null {
    if (!name.trim()) return null;
    if (!((K ?? est) > 0)) return null;
    const id = existing?.id ?? `custom:${uid()}`;
    if (basis === "serving") {
      return foodFromLabel(
        {
          name,
          brand,
          servingLabel: servingLabel || "serving",
          servingGrams: grams,
          servingUnit: unit,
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
      basis: unit === "ml" ? "ml" : undefined,
      servingLabel: grams ? servingLabel || "serving" : undefined,
      servingGrams: grams,
      portions: [],
    };
  }
  const food = build();
  const per = basis === "100g" ? `per 100 ${unit}` : "per serving";
  const per100 = food?.per100g;
  const dens = unit === "ml" ? densityFor(name) : null;

  return (
    <div className="stack">
      <div className="form-section">
        <span className="eyebrow">Food</span>
        <div className="grid2">
          <label className="field">
            <span>Food name</span>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Oikos Pro yogurt" />
          </label>
          <label className="field">
            <span>Brand (optional)</span>
            <input className="input" value={brand} onChange={(e) => setBrand(e.target.value)} />
          </label>
        </div>
      </div>

      <div className="form-section">
        <span className="eyebrow">Serving on the label</span>
        <div className="row between wrap" style={{ gap: 10, marginBottom: 12 }}>
          <div className="seg" role="radiogroup" aria-label="Label values are">
            <button className={basis === "serving" ? "on" : ""} onClick={() => setBasis("serving")}>
              Per serving
            </button>
            <button className={basis === "100g" ? "on" : ""} onClick={() => setBasis("100g")}>
              Per 100 {unit}
            </button>
          </div>
          <div className="seg" role="radiogroup" aria-label="Serving measured in">
            <button className={unit === "g" ? "on" : ""} onClick={() => setUnit("g")} aria-label="grams">
              g
            </button>
            <button className={unit === "ml" ? "on" : ""} onClick={() => setUnit("ml")} aria-label="millilitres">
              ml
            </button>
          </div>
        </div>
        <div className="grid2">
          <label className="field">
            <span>
              Serving size{basis === "serving" ? "" : " (optional)"}
            </span>
            <div className="suffix">
              <input
                className="input num"
                inputMode="decimal"
                value={servingGrams}
                onChange={(e) => setServingGrams(e.target.value)}
                placeholder={unit === "ml" ? "15" : "170"}
                style={basis === "serving" && !weighable ? { borderColor: "var(--purple)" } : undefined}
              />
              <em>{unit}</em>
            </div>
          </label>
          <label className="field">
            <span>Serving name</span>
            <input className="input" value={servingLabel} onChange={(e) => setServingLabel(e.target.value)} placeholder={unit === "ml" ? "1 tbsp" : "3/4 cup"} />
          </label>
        </div>
        <div className="tiny muted mt-sm">
          {unit === "ml"
            ? `Use ml when the label gives a volume, e.g. "1 tbsp (15 ml)". You'll log it by ml, fl oz or servings; grams would only be an estimate${dens?.known ? ` (~${dens.gPerMl} g/ml)` : ""}.`
            : weighable
              ? "You'll be able to log this by weighing it."
              : `Add the serving size in grams — it's on the label, e.g. "3/4 cup (170g)" — to log this by weight.`}
        </div>
      </div>

      <div className="form-section">
        <span className="eyebrow">Nutrition {per}</span>
        <div className="grid4">
          <label className="field">
            <span>kcal</span>
            <input className="input num" inputMode="decimal" value={kcal} onChange={(e) => setKcal(e.target.value)} placeholder={est > 0 ? String(r0(est)) : ""} />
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
        <div className="grid3 mt">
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
        <div className="tiny muted mt-sm">Leave kcal blank to calculate it from the macros (4 / 4 / 9).</div>
        {mismatch && (
          <div className="note est tiny mt">
            The macros add up to {r0(est)} kcal but the calories entered are {r0(K!)}. zyphcalc uses the calories you entered. A gap is normal with
            fiber, alcohol or sugar alcohols — otherwise double-check the label.
          </div>
        )}
        {per100 && basis === "serving" && (
          <div className="tiny muted mt-sm num">
            = per 100 {unit}: {r0(per100.kcal)} kcal · P {r1(per100.protein)} · C {r1(per100.carbs)} · F {r1(per100.fat)}
          </div>
        )}
      </div>

      {extra}

      <div className="sheet-foot row">
        {existing && onDelete && (
          <button className="btn danger lg" onClick={() => onDelete(existing.id)}>
            Delete
          </button>
        )}
        <button className="btn primary lg grow" disabled={!food} onClick={() => food && onSubmit(food)}>
          {submitLabel}
        </button>
      </div>
    </div>
  );
}
