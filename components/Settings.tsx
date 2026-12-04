"use client";

import { useEffect, useRef, useState } from "react";
import { Award, Check, ChevronDown, Cloud, CloudOff, Copy, Download, Flame, History, RotateCcw, Shield, Sparkles, Target, Trash2, Upload } from "lucide-react";
import { achievements, streak, weightStats } from "@/lib/core/insights";
import { addDays, estimateMaintenance, localDateStr, parseDate, r0, r1, resolveTargets } from "@/lib/core/nutrition";
import { waterIn, waterOut, weightIn, weightOut } from "@/lib/core/units";
import type { AppData } from "@/lib/core/types";
import { fetchRestorePoint, listRestorePoints, newSyncCode } from "@/lib/data/cloud";
import { listSnapshots } from "@/lib/data/localStore";
import { AI_MODELS, DEFAULT_MODEL, loadAi, looksLikeKey, maskKey, saveAi, testAi, type AiConfig } from "@/lib/data/ai";
import { useStore, validateData } from "@/lib/data/store";
import { Bar, fmt, num, Sheet, useToast } from "./ui";
import { Avatar } from "./Avatar";
import { Camera } from "lucide-react";

export function Settings() {
  return (
    <div>
      <div className="page-title">Targets</div>
      <div className="cols">
        <div className="stagger">
          <ProfileCard />
          <TargetsCard />
          <ProgressCard />
        </div>
        <div className="stagger">
          <AiCard />
          <SyncCard />
          <DataCard />
          <PrivacyCard />
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function ProfileCard() {
  const { data, dispatch, photo, setPhoto, removePhoto, sync } = useStore();
  const toast = useToast();
  const p = data.profile;
  const [name, setName] = useState(p.name);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => setName(p.name), [p.name]);
  const hasPhoto = !!(photo.dataUrl || photo.id);
  return (
    <div className="card stack">
      <div className="row" style={{ gap: 18 }}>
        <button className="avatar-btn" style={{ position: "relative" }} onClick={() => fileRef.current?.click()} aria-label="Change profile photo">
          <Avatar size={112} ring />
          <span
            className="iconbtn sm"
            style={{ position: "absolute", right: -2, bottom: -2, background: "#121a31", borderRadius: 99 }}
            aria-hidden
          >
            {busy ? <span className="spinner" /> : <Camera />}
          </span>
        </button>
        <div className="grow">
          <div className="kpi">{p.name || "Your profile"}</div>
          <div className="tiny muted mt-sm">
            {!hasPhoto
              ? "Tap the photo to add one."
              : photo.pending
                ? sync.code
                  ? "Photo uploading on next sync…"
                  : "Photo saved on this device. Turn on sync to keep it in the cloud."
                : "Photo saved to your profile in the cloud."}
          </div>
          <div className="row mt wrap" style={{ gap: 8 }}>
            <button className="btn xs soft" onClick={() => fileRef.current?.click()} disabled={busy}>
              {hasPhoto ? "Change photo" : "Add photo"}
            </button>
            {hasPhoto && (
              <button
                className="btn xs ghost"
                onClick={async () => {
                  await removePhoto();
                  toast("Photo removed");
                }}
              >
                Remove
              </button>
            )}
          </div>
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setBusy(true);
          const r = await setPhoto(f);
          setBusy(false);
          toast(r.message);
        }}
      />
      <label className="field">
        <span>Name</span>
        <input
          className="input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() !== p.name && (dispatch({ type: "setProfile", profile: { name: name.trim() } }), toast("Name saved"))}
          placeholder="Your name"
        />
      </label>
      <div className="grid2">
        <div>
          <div className="label" style={{ marginBottom: 6 }}>
            Body weight
          </div>
          <div className="tabs">
            {(["lb", "kg"] as const).map((x) => (
              <button key={x} className={`tab ${p.weightUnit === x ? "on" : ""}`} onClick={() => dispatch({ type: "setProfile", profile: { weightUnit: x } })}>
                {x}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="label" style={{ marginBottom: 6 }}>
            Water
          </div>
          <div className="tabs">
            {(["oz", "ml"] as const).map((x) => (
              <button key={x} className={`tab ${p.waterUnit === x ? "on" : ""}`} onClick={() => dispatch({ type: "setProfile", profile: { waterUnit: x } })}>
                {x}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function TargetsCard() {
  const { data, dispatch } = useStore();
  const toast = useToast();
  const s = data.settings;
  const p = data.profile;
  const str = (v: number | null | undefined, d = 0) => (v == null ? "" : String(d ? r1(v) : r0(v)));
  const init = () => ({
    kcal: str(s.kcal),
    protein: str(s.protein),
    fat: str(s.fat),
    carbs: str(s.carbs),
    fiber: str(s.fiber),
    water: s.water != null ? str(waterOut(s.water, p)) : "",
    goal: s.goalWeight != null ? str(weightOut(s.goalWeight, p), 1) : "",
    start: s.startWeight != null ? str(weightOut(s.startWeight, p), 1) : "",
  });
  const [f, setF] = useState(init);
  const key = JSON.stringify([s, p.weightUnit, p.waterUnit]);
  const lastKey = useRef(key);
  useEffect(() => {
    if (lastKey.current !== key) {
      lastKey.current = key;
      setF(init());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const draft = {
    kcal: num(f.kcal) ?? s.kcal,
    protein: num(f.protein) ?? s.protein,
    fat: num(f.fat) ?? s.fat,
    carbs: num(f.carbs) ?? null,
    fiber: num(f.fiber) ?? 0,
    water: num(f.water) != null ? waterIn(num(f.water)!, p) : 0,
    goalWeight: num(f.goal) != null ? weightIn(num(f.goal)!, p) : null,
    startWeight: num(f.start) != null ? weightIn(num(f.start)!, p) : null,
  };
  const t = resolveTargets(draft);
  const macroKcal = t.protein * 4 + t.carbs * 4 + t.fat * 9;
  const pct = (k: number) => (macroKcal > 0 ? (k / macroKcal) * 100 : 0);
  const field = (k: keyof typeof f, label: string, cls = "", suffix = "", ph = "") => (
    <label className="field">
      <span className={cls}>{label}</span>
      <div className="suffix">
        <input className="input num" inputMode="decimal" enterKeyHint="done" value={f[k]} placeholder={ph} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
        {suffix && <em>{suffix}</em>}
      </div>
    </label>
  );
  const invalid = !(draft.kcal > 0) || draft.protein < 0 || draft.fat < 0;
  const dirty = JSON.stringify(f) !== JSON.stringify(init());

  const today = localDateStr();
  const ws = weightStats(data.weights, s);
  const m = estimateMaintenance(data.entries, data.weights, today);
  const gap = m.ok ? m.tdee - t.kcal : null; // + = below maintenance
  const bodyW = ws.current != null ? weightOut(ws.current, p) : null;
  const split = [
    { key: "Protein", cls: "p", color: "var(--protein)", g: t.protein, kcal: t.protein * 4 },
    { key: "Carbs", cls: "c", color: "var(--carbs)", g: t.carbs, kcal: t.carbs * 4 },
    { key: "Fat", cls: "f", color: "var(--fat)", g: t.fat, kcal: t.fat * 9 },
  ];
  // donut geometry
  const DR = 46;
  const DC = 2 * Math.PI * DR;
  let acc = 0;
  const goalDelta = draft.goalWeight != null && (draft.startWeight ?? ws.start) != null ? draft.goalWeight - (draft.startWeight ?? ws.start)! : null;

  return (
    <div className="card stack">
      <div className="row">
        <div className="icon-tile">
          <Target />
        </div>
        <h3 className="grow">Daily targets</h3>
        {dirty && <span className="tag am">unsaved changes</span>}
      </div>

      <div className="form-section">
        <span className="eyebrow">Calories</span>
        {field("kcal", "Calories per day", "", "kcal")}
        {gap != null && m.ok && (
          <div className="tiny muted mt-sm num">
            {Math.abs(gap) < 50
              ? `Right at your estimated maintenance of ${fmt(r0(m.tdee))} kcal.`
              : `About ${fmt(r0(Math.abs(gap)))} kcal ${gap > 0 ? "below" : "above"} your estimated maintenance of ${fmt(r0(m.tdee))} — roughly ${r1(Math.abs(weightOut(gap / 500, p)))} ${p.weightUnit} a week ${gap > 0 ? "down" : "up"}.`}
          </div>
        )}
      </div>

      <div className="form-section">
        <span className="eyebrow">Macros</span>
        <div className="macro-split">
          <div className="donut">
            <svg viewBox="0 0 120 120" aria-hidden>
              <g transform="rotate(-90 60 60)">
                <circle cx="60" cy="60" r={DR} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="14" />
                {macroKcal > 0 &&
                  split.map((sg) => {
                    const len = (sg.kcal / macroKcal) * DC;
                    const off = acc;
                    acc += len;
                    const vis = Math.max(0, len - 2.5);
                    return <circle key={sg.key} cx="60" cy="60" r={DR} fill="none" stroke={sg.color} strokeWidth="14" strokeDasharray={`${vis} ${DC - vis}`} strokeDashoffset={-off} />;
                  })}
              </g>
            </svg>
            <div className="donut-c num">
              <b>{fmt(r0(macroKcal))}</b>
              <span>kcal</span>
            </div>
          </div>
          <div className="split-rows num">
            {split.map((sg) => (
              <div key={sg.key}>
                <i className="dot" style={{ background: sg.color }} />
                <span className="n">
                  {sg.key}
                  <span className="k">
                    {r0(sg.g)} g · {fmt(r0(sg.kcal))} kcal
                  </span>
                </span>
                <span className={`pc ${sg.cls}`}>{r0(pct(sg.kcal))}%</span>
              </div>
            ))}
          </div>
        </div>
        <div className="grid3" style={{ marginTop: 12 }}>
          {field("protein", "Protein", "p", "g")}
          {field("fat", "Fat", "f", "g")}
          {field("carbs", "Carbs", "c", "g", "auto")}
        </div>
        {draft.carbs == null ? (
          <div className="tiny muted mt-sm">Carbs left blank = auto: {r0(t.carbs)} g fills whatever calories protein and fat don&apos;t use.</div>
        ) : (
          Math.abs(macroKcal - t.kcal) > 50 && (
            <div className="tiny warn mt-sm">
              Macros add up to {fmt(r0(macroKcal))} kcal, not {fmt(r0(t.kcal))}. Clear carbs to auto-balance.
            </div>
          )
        )}
        {bodyW != null && bodyW > 0 && t.protein > 0 && (
          <div className="tiny muted mt-sm num">
            Protein works out to {(t.protein / bodyW).toFixed(2)} g per {p.weightUnit} of body weight.
          </div>
        )}
      </div>

      <div className="form-section">
        <span className="eyebrow">Daily extras</span>
        <div className="grid2">
          {field("fiber", "Fiber", "", "g")}
          {field("water", "Water", "", p.waterUnit)}
        </div>
      </div>

      <div className="form-section">
        <span className="eyebrow">Weight goal</span>
        <div className="grid2">
          {field("start", "Starting weight", "", p.weightUnit, "first weigh-in")}
          {field("goal", "Goal weight", "", p.weightUnit, "optional")}
        </div>
        <div className="tiny muted mt-sm num">
          {goalDelta != null && Math.abs(goalDelta) >= 0.05
            ? `${goalDelta < 0 ? "Lose" : "Gain"} ${r1(Math.abs(weightOut(goalDelta, p)))} ${p.weightUnit} in total${ws.toGo != null && draft.goalWeight === s.goalWeight ? ` · ${r1(Math.abs(weightOut(ws.toGo, p)))} to go` : ""}. Progress shows on the Weight tab.`
            : "Starting weight defaults to your first weigh-in. The goal draws a reference line on the Weight chart."}
        </div>
      </div>

      <button
        className="btn primary lg block"
        disabled={invalid}
        onClick={() => {
          dispatch({ type: "setSettings", settings: draft });
          toast("Targets saved");
        }}
      >
        Save targets
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------

function ProgressCard() {
  const { data } = useStore();
  const [open, setOpen] = useState(false);
  const today = localDateStr();
  const st = streak(data.entries, today);
  const list = achievements(data.entries, data.weights, today, data.settings);
  const done = list.filter((a) => a.done).length;
  const logged = new Set(data.entries.map((e) => e.date));
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  return (
    <div className="card">
      <div className="row">
        <div className="icon-tile" style={{ color: "var(--amber)" }}>
          <Flame />
        </div>
        <div className="grow">
          <h3>{st.current}-day streak</h3>
          <div className="tiny muted">Best {st.best} · a day counts when anything is logged</div>
        </div>
      </div>
      <div className="week-dots" aria-label="Last 7 days">
        {week.map((d) => (
          <div key={d} className={`wd ${logged.has(d) ? "on" : ""} ${d === today ? "today" : ""}`}>
            <span>{parseDate(d).toLocaleDateString(undefined, { weekday: "narrow" })}</span>
            <i>{logged.has(d) ? <Check /> : null}</i>
          </div>
        ))}
      </div>
      <button className="milestones" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="grow">Milestones</span>
        <span className="medals" aria-hidden>
          {list.map((a) => (
            <Award key={a.id} color={a.done ? "#fbbf24" : "#4a5273"} />
          ))}
        </span>
        <span className="num muted">
          {done}/{list.length}
        </span>
        <ChevronDown style={open ? { transform: "rotate(180deg)" } : undefined} />
      </button>
      {open && (
        <div className="stack-sm" style={{ marginTop: 12 }}>
          {list.map((a) => (
            <div key={a.id} className="row">
              <Award size={18} color={a.done ? "#fbbf24" : "#5d6684"} />
              <div className="grow">
                <div className="row between small">
                  <span className={a.done ? "bold" : "dim"}>{a.title}</span>
                  <span className="tiny muted">{a.done ? "done" : `${r0(a.progress * 100)}%`}</span>
                </div>
                <div className="tiny muted">{a.detail}</div>
                {!a.done && (
                  <div className="mt-sm">
                    <Bar thin value={a.progress} />
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function AiCard() {
  const toast = useToast();
  const [cfg, setCfg] = useState<AiConfig | null>(null);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [help, setHelp] = useState(false);
  useEffect(() => setCfg(loadAi()), []);

  async function check(c: AiConfig) {
    setBusy(true);
    setStatus(null);
    try {
      await testAi(c);
      setStatus({ ok: true, text: "Key works — Claude answered." });
    } catch (e) {
      setStatus({ ok: false, text: e instanceof Error ? e.message : "The test failed." });
    } finally {
      setBusy(false);
    }
  }
  const typed = key.trim();

  return (
    <div className="card stack">
      <div className="row">
        <div className="icon-tile" style={cfg ? { color: "var(--green)" } : undefined}>
          <Sparkles />
        </div>
        <div className="grow">
          <h3>AI assistant</h3>
          <div className="tiny muted">{cfg ? `On — Claude, key ${maskKey(cfg.key)}` : "Off — add your own Claude API key to log from a photo"}</div>
        </div>
      </div>

      {cfg ? (
        <>
          <label className="field">
            <span>Model</span>
            <select
              className="input"
              value={cfg.model}
              aria-label="AI model"
              onChange={(e) => {
                const next = { ...cfg, model: e.target.value };
                saveAi(next);
                setCfg(next);
                setStatus(null);
              }}
            >
              {AI_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} ({m.hint})
                </option>
              ))}
            </select>
          </label>
          <div className="row" style={{ gap: 8 }}>
            <button className="btn soft grow" disabled={busy} onClick={() => void check(cfg)}>
              {busy ? "Testing…" : "Test the key"}
            </button>
            <button
              className="btn danger"
              onClick={() => {
                saveAi(null);
                setCfg(null);
                setKey("");
                setStatus(null);
                toast("API key removed from this device");
              }}
            >
              <Trash2 /> Remove key
            </button>
          </div>
        </>
      ) : (
        <>
          <label className="field">
            <span>Claude API key</span>
            <input className="input" type="password" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-ant-…" aria-label="Claude API key" />
          </label>
          {typed.length > 0 && !looksLikeKey(typed) && <div className="tiny warn">That doesn&apos;t look like a Claude API key — they start with sk-ant-.</div>}
          <button
            className="btn primary lg block"
            disabled={!looksLikeKey(typed) || busy}
            onClick={() => {
              const next: AiConfig = { provider: "anthropic", key: typed, model: DEFAULT_MODEL };
              saveAi(next);
              setCfg(next);
              setKey("");
              toast("Key saved on this device");
              void check(next);
            }}
          >
            Save key on this device
          </button>
          <button className="btn xs ghost muted" onClick={() => setHelp(!help)} aria-expanded={help}>
            <ChevronDown style={help ? { transform: "rotate(180deg)" } : undefined} /> How do I get a key?
          </button>
          {help && (
            <ol className="tiny dim" style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
              <li>On a computer or phone, open platform.claude.com and sign in (or create a Console account).</li>
              <li>Buy credit on the Billing page (the minimum is $5). API use is billed separately from a Claude subscription; Max, Ultra and Team plans include monthly API credit you can claim instead.</li>
              <li>Open the API keys page and choose Create key. Name it “zyphcalc”.</li>
              <li>Copy the key — it starts with sk-ant- and is shown only once — and paste it here.</li>
            </ol>
          )}
        </>
      )}

      {status && <div className={`note small ${status.ok ? "ok-note" : "danger"}`}>{status.text}</div>}
      <div className="tiny muted" style={{ lineHeight: 1.5 }}>
        The key is stored on this device only: it is not in your sync copy or backup file, and it goes nowhere except Anthropic. A photo or description is sent only when you tap “Work it out”, and nothing is logged until you confirm it.
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

function ago(t?: number): string {
  if (!t) return "";
  const sec = Math.round((Date.now() - t) / 1000);
  if (sec < 60) return "just now";
  if (sec < 3600) return `${Math.round(sec / 60)} min ago`;
  return `${Math.round(sec / 3600)} h ago`;
}

function SyncCard() {
  const { sync, syncNow, setSyncCode, restoreFrom } = useStore();
  const toast = useToast();
  const [entering, setEntering] = useState(false);
  const [input, setInput] = useState("");
  const [points, setPoints] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [reveal, setReveal] = useState(false);
  const valid = /^zc-[a-z0-9]{20,64}$/.test(input.trim());

  async function loadPoints() {
    if (!sync.code) return;
    setBusy(true);
    const r = await listRestorePoints(sync.code);
    setBusy(false);
    if (!r.ok) return toast(r.data.error || "Couldn't load restore points");
    setPoints(r.data.points || []);
  }

  async function restore(day: string) {
    if (!sync.code) return;
    setBusy(true);
    const r = await fetchRestorePoint(sync.code, day);
    setBusy(false);
    if (!r.ok || !r.data) return toast(r.ok ? "That restore point is empty" : r.error);
    const n = restoreFrom(r.data);
    toast(n ? `Restored ${n} missing item${n > 1 ? "s" : ""} from ${day}` : `Nothing missing compared to ${day}`);
    setPoints(null);
  }

  return (
    <div className="card stack">
      <div className="row">
        <div className="icon-tile" style={{ color: sync.code ? "var(--teal)" : "var(--muted)" }}>
          {sync.code ? <Cloud /> : <CloudOff />}
        </div>
        <div className="grow">
          <h3>Cloud backup &amp; sync</h3>
          <div className="tiny muted">
            {!sync.code && "Off — entries live only on this device"}
            {sync.status === "syncing" && "Syncing…"}
            {sync.status === "ok" && `Backed up ${ago(sync.at)}`}
            {sync.status === "error" && `Last sync failed: ${sync.error}. Entries are still saved here.`}
            {sync.status === "update" && "This app copy is out of date — close and reopen it."}
            {sync.status === "unavailable" && "Cloud storage isn't connected to the app."}
          </div>
        </div>
      </div>

      {!sync.code ? (
        !entering ? (
          <div className="grid2">
            <button className="btn primary" onClick={() => setSyncCode(newSyncCode())}>
              Turn on sync
            </button>
            <button className="btn" onClick={() => setEntering(true)}>
              I have a code
            </button>
          </div>
        ) : (
          <div className="stack-sm">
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
            <div className="tiny muted">Entries already on this device are merged in, never replaced.</div>
          </div>
        )
      ) : (
        <>
          <div>
            <div className="tiny muted" style={{ marginBottom: 6 }}>
              Your sync code — treat it like a password: anyone who has it can read and change this log. It&apos;s hidden by default so it doesn&apos;t
              end up in screenshots.
            </div>
            <div className="row">
              <code className="input grow num" style={{ fontSize: 13, overflowX: "auto", whiteSpace: "nowrap" }} data-testid="sync-code">
                {reveal ? sync.code : `zc-${"•".repeat(16)}${sync.code.slice(-4)}`}
              </code>
              <button className="btn sm" onClick={() => setReveal(!reveal)} aria-label={reveal ? "Hide sync code" : "Show sync code"}>
                {reveal ? "Hide" : "Show"}
              </button>
              <button
                className="iconbtn"
                aria-label="Copy sync code"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(sync.code!);
                    toast("Sync code copied");
                  } catch {
                    toast("Couldn't copy — select the code instead");
                  }
                }}
              >
                <Copy />
              </button>
            </div>
          </div>
          <div className="grid2">
            <button className="btn" onClick={() => syncNow()}>
              Sync now
            </button>
            <button className="btn" onClick={loadPoints} disabled={busy}>
              <History /> Restore points
            </button>
          </div>
          <div className="tiny muted">On another device: Targets → Cloud backup &amp; sync → I have a code.</div>
          <button className="btn ghost sm" onClick={() => setSyncCode(null)}>
            Turn off on this device
          </button>
        </>
      )}

      {points && (
        <Sheet title="Cloud restore points" onClose={() => setPoints(null)}>
          <div className="stack">
            <div className="note tiny">
              One per day with changes, kept 14 days. Restoring brings back anything missing since that day. It never overwrites newer edits.
            </div>
            {points.length === 0 && <div className="empty">No restore points yet — one is made on each day with changes.</div>}
            {points.map((d) => (
              <button key={d} className="list-item" onClick={() => restore(d)} disabled={busy}>
                <RotateCcw size={18} />
                <div className="grow bold">{d}</div>
                <span className="tiny muted">restore missing</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function csv(rows: (string | number | undefined)[][]): string {
  return rows.map((r) => r.map((c) => (c == null ? "" : /[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(",")).join("\n");
}

function download(name: string, text: string, type: string) {
  const blob = new Blob([text], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function DataCard() {
  const { data, dispatch, restoreFrom, deleteEverything, sync } = useStore();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [snaps, setSnaps] = useState<{ date: string; data: AppData | null }[] | null>(null);
  const [del, setDel] = useState(false);
  const [confirm, setConfirm] = useState("");
  const stamp = localDateStr();

  async function importFile(file: File) {
    try {
      const parsed = validateData(JSON.parse(await file.text()));
      if (!parsed) throw new Error("bad");
      const n = restoreFrom(parsed); // bring back anything missing (even if deleted here)…
      dispatch({ type: "merge", data: parsed }); // …then take any newer edits from the backup
      toast(`Backup merged${n ? ` — ${n} missing item${n > 1 ? "s" : ""} restored` : ""}. Nothing was removed.`);
    } catch {
      toast("That file isn't a zyphcalc backup");
    }
  }

  return (
    <div className="card stack">
      <h3>Your data</h3>
      <div className="tiny muted num">
        {data.entries.length} entries · {data.customFoods.length} saved foods · {data.weights.length} weigh-ins · {data.favorites.length} favorites
      </div>
      <div className="grid2">
        <button className="btn sm" onClick={() => download(`zyphcalc-backup-${stamp}.json`, JSON.stringify(data, null, 2), "application/json")}>
          <Download /> Backup (JSON)
        </button>
        <button className="btn sm" onClick={() => fileRef.current?.click()}>
          <Upload /> Import backup
        </button>
        <button
          className="btn sm"
          onClick={() =>
            download(
              `zyphcalc-food-log-${stamp}.csv`,
              csv([
                ["date", "meal", "food", "brand", "amount", "grams", "kcal", "protein_g", "carbs_g", "fat_g", "fiber_g", "sugar_g", "sodium_mg"],
                ...[...data.entries]
                  .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
                  .map((e) => [
                    e.date,
                    e.meal,
                    e.food.name,
                    e.food.brand,
                    `${e.amount.qty} ${e.amount.mode === "portion" ? e.amount.portionLabel : e.amount.mode}`,
                    e.grams != null ? r1(e.grams) : "",
                    r1(e.macros.kcal),
                    r1(e.macros.protein),
                    r1(e.macros.carbs),
                    r1(e.macros.fat),
                    r1(e.macros.fiber),
                    r1(e.macros.sugar),
                    r0(e.macros.sodium),
                  ]),
              ]),
              "text/csv",
            )
          }
        >
          <Download /> Food log (CSV)
        </button>
        <button
          className="btn sm"
          onClick={() =>
            download(`zyphcalc-weight-${stamp}.csv`, csv([["date", "weight_lb"], ...data.weights.map((w) => [w.date, w.lb])]), "text/csv")
          }
        >
          <Download /> Weight (CSV)
        </button>
      </div>
      <input ref={fileRef} type="file" accept="application/json,.json" style={{ display: "none" }} onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
      <button className="btn sm ghost" onClick={() => setSnaps(listSnapshots())}>
        <RotateCcw /> Device snapshots (last 3 days)
      </button>
      <button className="btn sm danger" onClick={() => setDel(true)}>
        <Trash2 /> Delete all my data
      </button>

      {snaps && (
        <Sheet title="Device snapshots" onClose={() => setSnaps(null)}>
          <div className="stack">
            <div className="note tiny">Saved on this device before the first change of each day. Restoring only brings back missing items.</div>
            {snaps.length === 0 && <div className="empty">No snapshots yet.</div>}
            {snaps.map((sn) => (
              <button
                key={sn.date}
                className="list-item"
                disabled={!sn.data}
                onClick={() => {
                  const n = sn.data ? restoreFrom(sn.data) : 0;
                  toast(n ? `Restored ${n} missing item${n > 1 ? "s" : ""}` : "Nothing missing compared to that snapshot");
                  setSnaps(null);
                }}
              >
                <RotateCcw size={18} />
                <div className="grow">
                  <div className="bold">{sn.date}</div>
                  <div className="tiny muted">{sn.data ? `${sn.data.entries.length} entries · ${sn.data.weights.length} weigh-ins` : "unreadable"}</div>
                </div>
              </button>
            ))}
          </div>
        </Sheet>
      )}

      {del && (
        <Sheet title="Delete all data" onClose={() => (setDel(false), setConfirm(""))}>
          <div className="stack">
            <div className="note danger">
              This permanently deletes every entry, food, weigh-in and setting on this device
              {sync.code ? ", plus your cloud copy and its restore points" : ""}. It can&apos;t be undone. Download a backup first if you might
              want it.
            </div>
            <label className="field">
              <span>Type DELETE to confirm</span>
              <input className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoCapitalize="characters" />
            </label>
            <button
              className="btn danger block"
              disabled={confirm !== "DELETE"}
              onClick={async () => {
                const r = await deleteEverything(true);
                if (!r.ok) return toast(`Cloud delete failed: ${r.error}. Nothing was deleted.`);
                setDel(false);
                setConfirm("");
                toast("All data deleted");
              }}
            >
              <Trash2 /> Permanently delete everything
            </button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

function PrivacyCard() {
  return (
    <div className="card">
      <div className="row">
        <div className="icon-tile sm">
          <Shield />
        </div>
        <div className="grow tiny dim" style={{ lineHeight: 1.5 }}>
          Your log is stored on this device and, if sync is on, in one private cloud copy reachable only with your sync code. Your profile
          photo is stored under a random link so it can be shown on your other devices. Food searches go to USDA FoodData Central without any
          of your data. If you add a Claude API key, the words or photo you choose to analyse go straight from this device to Anthropic; the key
          itself never leaves this device and is not in your sync copy or backups. Nothing is shared or sold.
        </div>
      </div>
    </div>
  );
}
