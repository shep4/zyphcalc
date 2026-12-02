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
      dispatch({ type: "merge", data: parsed });
      setMsg(`Merged backup: ${parsed.entries.length} entries, ${parsed.customFoods.length} foods, ${parsed.weights.length} weigh-ins. Nothing already here was removed.`);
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

      <SyncCard />

      <div className="card stack">
        <h3>Your data</h3>
        <div className="small muted">
          Saved in this browser on this device after every change. Export makes a file backup; importing one merges it
          in without deleting anything.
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

function newCode(): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return "zc-" + Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

function ago(t?: number): string {
  if (!t) return "";
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return `${Math.round(s / 3600)} h ago`;
}

function SyncCard() {
  const { sync, syncNow, setSyncCode } = useStore();
  const [entering, setEntering] = useState(false);
  const [input, setInput] = useState("");
  const [copied, setCopied] = useState(false);
  const valid = /^zc-[a-z0-9]{20,64}$/.test(input.trim());

  return (
    <div className="card stack">
      <h3>Cloud backup &amp; sync</h3>
      {!sync.code ? (
        <>
          <div className="small muted">
            Keeps a copy of everything in the cloud so nothing is lost if Safari clears this site, and lets your phone and
            computer share one log.
          </div>
          {!entering ? (
            <div className="grid2">
              <button className="btn primary" onClick={() => setSyncCode(newCode())}>
                Turn on sync
              </button>
              <button className="btn" onClick={() => setEntering(true)}>
                I have a code
              </button>
            </div>
          ) : (
            <div className="stack">
              <input
                className="input"
                placeholder="zc-…"
                value={input}
                onChange={(e) => setInput(e.target.value.toLowerCase())}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
              />
              <div className="grid2">
                <button className="btn" onClick={() => setEntering(false)}>
                  Cancel
                </button>
                <button className="btn primary" disabled={!valid} onClick={() => setSyncCode(input.trim())}>
                  Connect
                </button>
              </div>
              <div className="tiny muted">Entries already on this device are merged in, not replaced.</div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="small num">
            {sync.status === "syncing" && <span className="c">Syncing…</span>}
            {sync.status === "ok" && <span className="f">Synced {ago(sync.at)}</span>}
            {sync.status === "error" && <span className="error">Last sync failed: {sync.error}. Your entries are still saved on this device.</span>}
            {sync.status === "unavailable" && (
              <span className="p">Cloud storage isn&apos;t connected to the app yet. Entries are saved on this device and will upload once it is.</span>
            )}
          </div>
          <div>
            <div className="tiny muted" style={{ marginBottom: 4 }}>
              Your sync code. Treat it like a password: anyone with it can see your log.
            </div>
            <div className="row">
              <code className="input grow" style={{ fontSize: 13, overflowX: "auto", whiteSpace: "nowrap" }}>
                {sync.code}
              </code>
              <button
                className="btn sm"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(sync.code!);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  } catch {
                    /* ignore */
                  }
                }}
              >
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
          <div className="grid2">
            <button className="btn" onClick={() => syncNow()}>
              Sync now
            </button>
            <button className="btn ghost" onClick={() => setSyncCode(null)}>
              Turn off here
            </button>
          </div>
          <div className="tiny muted">On another device: Targets → Cloud backup &amp; sync → I have a code.</div>
        </>
      )}
    </div>
  );
}
