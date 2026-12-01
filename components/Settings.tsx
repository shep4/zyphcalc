"use client";

import { useRef, useState } from "react";
import { r0, resolveTargets } from "@/lib/nutrition";
import { DEFAULT_SETTINGS, useStore, validateData } from "@/lib/store";
import { num } from "./ui";

export function Settings() {
  const { data, dispatch } = useStore();
  const s = data.settings;
  const [kcal, setKcal] = useState(String(s.kcal));
  const [protein, setProtein] = useState(String(s.protein));
  const [fat, setFat] = useState(String(s.fat));
  const [carbs, setCarbs] = useState(s.carbs == null ? "" : String(s.carbs));
  const [msg, setMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const draft = {
    kcal: num(kcal) ?? DEFAULT_SETTINGS.kcal,
    protein: num(protein) ?? DEFAULT_SETTINGS.protein,
    fat: num(fat) ?? DEFAULT_SETTINGS.fat,
    carbs: num(carbs) ?? null,
  };
  const t = resolveTargets(draft);
  const macroKcal = t.protein * 4 + t.carbs * 4 + t.fat * 9;

  function exportData() {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `zyphcalc-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function importData(file: File) {
    try {
      const parsed = validateData(JSON.parse(await file.text()));
      if (!parsed) throw new Error("bad");
      dispatch({ type: "load", data: parsed });
      setMsg(`Imported ${parsed.entries.length} entries, ${parsed.customFoods.length} foods, ${parsed.weights.length} weigh-ins.`);
    } catch {
      setMsg("That file isn't a zyphcalc backup.");
    }
  }

  return (
    <div>
      <div className="card stack">
        <h3>Daily targets</h3>
        <div className="grid2">
          <label className="field">
            <span>Calories</span>
            <input className="input num" inputMode="decimal" value={kcal} onChange={(e) => setKcal(e.target.value)} />
          </label>
          <label className="field">
            <span className="p">Protein g</span>
            <input className="input num" inputMode="decimal" value={protein} onChange={(e) => setProtein(e.target.value)} />
          </label>
          <label className="field">
            <span className="f">Fat g</span>
            <input className="input num" inputMode="decimal" value={fat} onChange={(e) => setFat(e.target.value)} />
          </label>
          <label className="field">
            <span className="c">Carbs g</span>
            <input className="input num" inputMode="decimal" value={carbs} onChange={(e) => setCarbs(e.target.value)} placeholder={`auto: ${r0(t.carbs)}`} />
          </label>
        </div>
        <div className="small muted num">
          Leave carbs blank to fill whatever calories protein and fat don&apos;t use ({r0(t.carbs)} g).
          {draft.carbs != null && Math.abs(macroKcal - t.kcal) > 50 && (
            <span className="error"> Macros add up to {r0(macroKcal)} kcal, not {r0(t.kcal)}.</span>
          )}
        </div>
        <button
          className="btn primary block"
          onClick={() => {
            dispatch({ type: "setSettings", settings: draft });
            setMsg("Targets saved.");
          }}
        >
          Save targets
        </button>
      </div>

      <div className="card stack">
        <h3>Your data</h3>
        <div className="small muted">
          Everything is saved in this browser on this device. Back it up now and then, and use import to move it to another
          phone or browser.
        </div>
        <div className="grid2">
          <button className="btn" onClick={exportData}>
            Export backup
          </button>
          <button className="btn" onClick={() => fileRef.current?.click()}>
            Import backup
          </button>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          style={{ display: "none" }}
          onChange={(e) => e.target.files?.[0] && importData(e.target.files[0])}
        />
        <div className="tiny muted num">
          {data.entries.length} entries · {data.customFoods.length} saved foods · {data.weights.length} weigh-ins
        </div>
      </div>

      {msg && <div className="note">{msg}</div>}

      <div className="tiny muted center mt">Food data: USDA FoodData Central (public domain).</div>
    </div>
  );
}
