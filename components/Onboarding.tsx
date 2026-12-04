"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Cloud, RotateCcw, Sparkles, Upload } from "lucide-react";
import { DEFAULT_SETTINGS } from "@/lib/core/merge";
import { r0, resolveTargets } from "@/lib/core/nutrition";
import { waterIn, weightIn } from "@/lib/core/units";
import type { AppData } from "@/lib/core/types";
import { listSnapshots } from "@/lib/data/localStore";
import { useStore, validateData } from "@/lib/data/store";
import { num } from "./ui";

/** First run on a device with no data: restore from a sync code, or set up a new profile. */
export function Onboarding() {
  const { dispatch, setSyncCode, sync } = useStore();
  const [step, setStep] = useState<"start" | "code" | "profile" | "targets">("start");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [wu, setWu] = useState<"lb" | "kg">("lb");
  const [vu, setVu] = useState<"oz" | "ml">("oz");
  const [kcal, setKcal] = useState(String(DEFAULT_SETTINGS.kcal));
  const [protein, setProtein] = useState(String(DEFAULT_SETTINGS.protein));
  const [fat, setFat] = useState(String(DEFAULT_SETTINGS.fat));
  const [goal, setGoal] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileErr, setFileErr] = useState<string | null>(null);
  // If the main copy on this device was unreadable or lost, the newest daily snapshot may still be here.
  const [snap, setSnap] = useState<{ date: string; data: AppData } | null>(null);
  useEffect(() => {
    try {
      const found = listSnapshots().find((x) => x.data && (x.data.entries.length > 0 || x.data.weights.length > 0));
      if (found?.data) setSnap({ date: found.date, data: found.data });
    } catch {
      /* storage unavailable */
    }
  }, []);
  const t = resolveTargets({ kcal: num(kcal) ?? 0, protein: num(protein) ?? 0, fat: num(fat) ?? 0, carbs: null });

  return (
    <div className="page-narrow" style={{ maxWidth: 520 }}>
      <div className="card hero stack" style={{ marginTop: 8 }}>
        {step === "start" && (
          <>
            <div className="icon-tile" style={{ width: 52, height: 52, borderRadius: 16 }}>
              <Sparkles />
            </div>
            <div>
              <div className="page-title" style={{ margin: 0 }}>
                Welcome to <span className="grad-text">zyphcalc</span>
              </div>
              <div className="dim mt-sm">Weigh it, log it, and find your real maintenance calories.</div>
            </div>
            {snap && (
              <div className="note">
                <div className="bold" style={{ color: "var(--text)" }}>Your log from {snap.date} is still on this device</div>
                <div className="tiny muted mt-sm">
                  {snap.data.entries.length} entries · {snap.data.weights.length} weigh-ins · {snap.data.customFoods.length} saved foods, kept as a daily safety copy.
                </div>
                <button
                  className="btn soft block mt"
                  onClick={() => dispatch({ type: "merge", data: { ...snap.data, profile: { ...snap.data.profile, onboarded: true, updatedAt: snap.data.profile.updatedAt ?? 1 } } })}
                >
                  <RotateCcw /> Recover it
                </button>
              </div>
            )}
            <button className="btn primary lg block" onClick={() => setStep("profile")}>
              Set up a new profile <ArrowRight />
            </button>
            <button className="btn block" onClick={() => setStep("code")}>
              <Cloud /> I already use zyphcalc — enter sync code
            </button>
            <button className="btn ghost sm block" onClick={() => fileRef.current?.click()}>
              <Upload /> Restore from a backup file
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              style={{ display: "none" }}
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  const parsed = validateData(JSON.parse(await f.text()));
                  if (!parsed) throw new Error("bad");
                  // a backup from an older version may predate profiles — it still counts as set up
                  dispatch({ type: "merge", data: { ...parsed, profile: { ...parsed.profile, onboarded: true, updatedAt: parsed.profile.updatedAt ?? 1 } } });
                } catch {
                  setFileErr("That file isn't a zyphcalc backup.");
                }
              }}
            />
            {fileErr && <div className="error small">{fileErr}</div>}
          </>
        )}

        {step === "code" && (
          <>
            <h3>Restore from your other device</h3>
            <div className="small dim">On your other device: Targets → Cloud backup &amp; sync → copy the code.</div>
            <input
              className="input"
              placeholder="zc-…"
              value={code}
              onChange={(e) => setCode(e.target.value.toLowerCase())}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
            {sync.status === "error" || sync.status === "unavailable" ? <div className="error small">{sync.error}</div> : null}
            {sync.status === "syncing" && <div className="small muted row"><span className="spinner" /> Restoring…</div>}
            <div className="grid2">
              <button className="btn" onClick={() => setStep("start")}>
                Back
              </button>
              <button className="btn primary" disabled={!/^zc-[a-z0-9]{20,64}$/.test(code.trim())} onClick={() => setSyncCode(code.trim())}>
                Restore
              </button>
            </div>
          </>
        )}

        {step === "profile" && (
          <>
            <h3>About you</h3>
            <label className="field">
              <span>Your name</span>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" autoFocus />
            </label>
            <div className="grid2">
              <div>
                <div className="label" style={{ marginBottom: 6 }}>Body weight</div>
                <div className="tabs">
                  {(["lb", "kg"] as const).map((x) => (
                    <button key={x} className={`tab ${wu === x ? "on" : ""}`} onClick={() => setWu(x)}>
                      {x}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="label" style={{ marginBottom: 6 }}>Water</div>
                <div className="tabs">
                  {(["oz", "ml"] as const).map((x) => (
                    <button key={x} className={`tab ${vu === x ? "on" : ""}`} onClick={() => setVu(x)}>
                      {x}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <button className="btn primary lg block" onClick={() => setStep("targets")}>
              Next <ArrowRight />
            </button>
          </>
        )}

        {step === "targets" && (
          <>
            <h3>Starting targets</h3>
            <div className="small dim">You can change these any time. Once you&apos;ve logged 2–3 weeks, zyphcalc estimates your real maintenance.</div>
            <div className="grid3">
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
            </div>
            <div className="tiny muted">Carbs fill the rest: {r0(t.carbs)} g.</div>
            <label className="field">
              <span>Goal weight ({wu}, optional)</span>
              <input className="input num" inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value)} />
            </label>
            <button
              className="btn primary lg block"
              disabled={!(num(kcal) && num(kcal)! > 0)}
              onClick={() => {
                const unitP = { weightUnit: wu, waterUnit: vu };
                dispatch({
                  type: "setSettings",
                  settings: {
                    ...DEFAULT_SETTINGS,
                    kcal: num(kcal)!,
                    protein: num(protein) ?? DEFAULT_SETTINGS.protein,
                    fat: num(fat) ?? DEFAULT_SETTINGS.fat,
                    water: waterIn(vu === "ml" ? 2800 : 96, unitP),
                    goalWeight: num(goal) != null ? weightIn(num(goal)!, unitP) : null,
                  },
                });
                dispatch({ type: "setProfile", profile: { name: name.trim(), weightUnit: wu, waterUnit: vu, onboarded: true } });
              }}
            >
              Start logging <ArrowRight />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
