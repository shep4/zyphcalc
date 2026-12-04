"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Camera, Check, ChevronDown, ImagePlus, Scale, Sparkles, Trash2, WifiOff, X } from "lucide-react";
import type { SearchHit } from "@/lib/core/fdc";
import { prepState } from "@/lib/core/insights";
import { parseMealText, type MealItem, type MealParse, type WeightSource } from "@/lib/core/mealtext";
import { localDateStr, r0, r1, resolveAmount, sumMacros } from "@/lib/core/nutrition";
import { MEALS, MEAL_LABEL, type Food, type Macros, type Meal } from "@/lib/core/types";
import { AiError, analyzeMeal, loadAi, photoToJpeg } from "@/lib/data/ai";
import { uid, useStore } from "@/lib/data/store";
import { getFood, searchFoods } from "@/lib/data/usda";
import { fmt, num, PrepTag, Sheet, useToast } from "./ui";

type Row = {
  id: string;
  item: MealItem;
  /** total weight in grams as typed (before the split) */
  grams: string;
  food: Food | null;
  alts: SearchHit[];
  mine: Food[];
  state: "loading" | "ok" | "nomatch" | "error";
  open: boolean;
};

const SOURCE_TEXT: Record<WeightSource, { text: string; tone: "ok" | "warn" | "need" }> = {
  stated: { text: "the weight you gave", tone: "ok" },
  scale: { text: "read from the scale in the photo — check it", tone: "ok" },
  label: { text: "read from the label in the photo — check it", tone: "ok" },
  estimated: { text: "estimated by eye from the photo — weigh it and correct this", tone: "warn" },
  missing: { text: "enter the weight", tone: "need" },
};

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2)
    .map((w) => w.replace(/ies$/, "y").replace(/s$/, ""));

/** A rough per-100 g food built from the assistant's own numbers — only when the database has no match. */
function estimateFood(item: MealItem): Food | null {
  if (!item.estimate) return null;
  const e = item.estimate;
  return { id: `custom:ai-${uid()}`, source: "custom", name: `${item.name} (AI estimate)`, per100g: { kcal: e.kcal, protein: e.protein, carbs: e.carbs, fat: e.fat, fiber: 0, sugar: 0, sodium: 0 }, portions: [] };
}

/**
 * "Say it or snap it": a description (typed, or dictated with the keyboard's microphone) and/or a photo becomes a list
 * of foods with weights. Nothing is logged until the person has looked the list over and confirmed it.
 */
export function QuickLog({ meal: startMeal, date, onClose }: { meal: Meal; date: string; onClose: () => void }) {
  const { data, addEntry, dispatch } = useStore();
  const toast = useToast();
  const ai = useMemo(() => loadAi(), []);
  const [step, setStep] = useState<"input" | "working" | "review">("input");
  const [text, setText] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [split, setSplit] = useState(1);
  const [meal, setMeal] = useState<Meal>(startMeal);
  const camRef = useRef<HTMLInputElement>(null);
  const libRef = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);

  const myFoods = useMemo(() => {
    const seen = new Set<string>();
    return [...data.customFoods, ...data.favorites.map((f) => f.food)].filter((f) => f.per100g && !seen.has(f.id) && seen.add(f.id));
  }, [data.customFoods, data.favorites]);

  const patch = (id: string, p: Partial<Row>) => alive.current && setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...p } : r)));

  /** Find the database entry for one item: the person's own saved foods first, then USDA whole foods. */
  async function match(row: Row) {
    const want = words(row.item.name);
    const mine = want.length ? myFoods.filter((f) => want.every((w) => words(f.name).includes(w))).slice(0, 3) : [];
    try {
      const { hits } = await searchFoods(row.item.query, "generic", 1);
      const alts = hits.slice(0, 8);
      if (mine.length) return patch(row.id, { food: mine[0], mine, alts, state: "ok" });
      const best = (row.item.prep && alts.find((h) => prepState(h.name) === row.item.prep)) || alts[0];
      if (!best) {
        const est = estimateFood(row.item);
        return patch(row.id, { food: est, mine, alts, state: est ? "ok" : "nomatch" });
      }
      const food = await getFood(best.fdcId);
      patch(row.id, { food, mine, alts, state: "ok" });
    } catch {
      if (mine.length) return patch(row.id, { food: mine[0], mine, alts: [], state: "ok" });
      const est = estimateFood(row.item);
      patch(row.id, { food: est, mine, alts: [], state: est ? "ok" : "error" });
    }
  }

  function toReview(parsed: MealParse, extraNote?: string) {
    const next: Row[] = parsed.items.map((item) => ({ id: uid(), item, grams: item.grams != null ? String(item.grams) : "", food: null, alts: [], mine: [], state: "loading", open: false }));
    setRows(next);
    setSplit(parsed.split);
    setNote([extraNote, parsed.note].filter(Boolean).join(" ") || null);
    setStep("review");
    next.forEach((r) => void match(r));
  }

  async function analyze() {
    setErr(null);
    const said = text.trim();
    if (!said && !image) return;
    if (!ai) {
      if (image && !said) return setErr("Reading a photo needs your Claude API key (Targets → AI assistant). Without one, type or dictate the foods and their weights.");
      const parsed = parseMealText(said);
      if (!parsed.items.length) return setErr("I couldn't find a food in that. Try “498 grams of beef tenderloin, 200 grams of jasmine rice”.");
      return toReview(parsed, image ? "The photo wasn't read (no API key) — this is from your words only." : undefined);
    }
    setStep("working");
    try {
      const parsed = await analyzeMeal(ai, { text: said, image: image ?? undefined });
      if (!alive.current) return;
      if (!parsed.items.length) {
        setStep("input");
        return setErr(parsed.note || "No food found in that. Add a few words about what it is.");
      }
      toReview(parsed);
    } catch (e) {
      if (!alive.current) return;
      const msg = e instanceof AiError ? e.message : "Something went wrong talking to Claude.";
      // the words alone are often enough — don't lose them because the assistant was unreachable
      const local = said ? parseMealText(said) : null;
      if (local && local.items.length) return toReview(local, `${msg} Used your words only.`);
      setStep("input");
      setErr(msg);
    }
  }

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setErr(null);
    try {
      setImage(await photoToJpeg(file));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "That photo couldn't be opened.");
    }
  }

  async function choose(row: Row, hit: SearchHit) {
    patch(row.id, { state: "loading", open: false });
    try {
      patch(row.id, { food: await getFood(hit.fdcId), state: "ok" });
    } catch {
      patch(row.id, { state: "error" });
    }
  }

  // ---- review maths: each row's share = total grams ÷ split, priced from the matched food ----
  const priced = rows.map((r) => {
    const g = num(r.grams);
    const share = g != null && g > 0 ? g / split : null;
    const res = r.food && share != null ? resolveAmount(r.food, { mode: "g", qty: Math.round(share * 10) / 10 }) : null;
    return { r, share, macros: res && res.ok ? res.macros : null, grams: res && res.ok ? res.grams : undefined };
  });
  const ready = priced.length > 0 && priced.every((p) => p.macros);
  const total: Macros | null = ready ? sumMacros(priced.map((p) => p.macros!)) : null;
  const pending = priced.filter((p) => !p.macros).length;

  function confirm() {
    const ids: string[] = [];
    for (const p of priced) {
      if (!p.macros || !p.r.food || p.share == null) continue;
      const qty = Math.round(p.share * 10) / 10;
      ids.push(addEntry(date, meal, p.r.food, { mode: "g", qty }, p.grams ?? qty, p.macros, p.r.food.id.startsWith("custom:ai-") ? { est: "Nutrition is an AI estimate, not a database entry." } : p.r.item.source === "estimated" ? { est: "Weight was estimated from a photo, not weighed." } : undefined));
    }
    toast(`Logged ${ids.length} food${ids.length === 1 ? "" : "s"} to ${date === localDateStr() ? "today's " : ""}${MEAL_LABEL[meal]}`, { label: "Undo", run: () => ids.forEach((id) => dispatch({ type: "deleteEntry", id })) });
    onClose();
  }

  // ------------------------------------------------------------------------------------------------
  if (step === "working") {
    return (
      <Sheet title="Reading it…" onClose={onClose}>
        <div className="ql-working">
          <div className="pulse">
            <Sparkles />
          </div>
          <div className="bold">Claude is working out what's there</div>
          <div className="tiny muted">You'll check everything before it's logged.</div>
        </div>
      </Sheet>
    );
  }

  if (step === "input") {
    return (
      <Sheet tall title="Say it or snap it" onClose={onClose}>
        <div className="stack">
          <label className="field">
            <span>What are you eating?</span>
            <textarea className="input ql-text" rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder={"498 grams of beef tenderloin, 200 grams of jasmine rice, 100 grams of frozen vegetables — splitting it with my girlfriend"} aria-label="What are you eating" />
          </label>
          <div className="tiny muted" style={{ marginTop: -6 }}>Tap the microphone on your keyboard to say it instead of typing.</div>

          <div className="ql-photo">
            {image ? (
              <div className="thumb">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image} alt="Your photo" />
                <button className="iconbtn sm" aria-label="Remove photo" onClick={() => setImage(null)}>
                  <X />
                </button>
              </div>
            ) : (
              <div className="row" style={{ gap: 8 }}>
                <button className="btn soft grow" onClick={() => camRef.current?.click()}>
                  <Camera /> Take a photo
                </button>
                <button className="btn grow" onClick={() => libRef.current?.click()}>
                  <ImagePlus /> Choose one
                </button>
              </div>
            )}
            <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
            <input ref={libRef} type="file" accept="image/*" hidden aria-label="Choose a photo" onChange={(e) => { void onPhoto(e.target.files?.[0]); e.target.value = ""; }} />
            <div className="note est tiny row" style={{ gap: 8, alignItems: "flex-start", marginTop: 10 }}>
              <Scale size={15} style={{ flex: "none", marginTop: 1 }} />
              <span>
                <b>Weigh the food before you send it.</b> A photo can't weigh anything — say or type the weight, or get the scale's display in the shot. Without a weight the amount is only a guess.
              </span>
            </div>
            {!ai && <div className="tiny muted mt-sm">Photos need your Claude API key (Targets → AI assistant). Words with weights work without one.</div>}
          </div>

          {err && (
            <div className="note danger small row" style={{ gap: 8, alignItems: "flex-start" }}>
              <AlertTriangle size={16} style={{ flex: "none", marginTop: 1 }} />
              <span>{err}</span>
            </div>
          )}

          <div className="sheet-foot">
            <button className="btn primary lg block" disabled={!text.trim() && !image} onClick={() => void analyze()}>
              <Sparkles /> {ai ? "Work it out" : "Find the foods"}
            </button>
          </div>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet tall title="Check before logging" onClose={onClose} left={<button className="btn xs ghost" onClick={() => setStep("input")}>Back</button>}>
      <div className="stack">
        {note && (
          <div className="note est small row" style={{ gap: 8, alignItems: "flex-start" }}>
            <AlertTriangle size={16} style={{ flex: "none", marginTop: 1 }} />
            <span>{note}</span>
          </div>
        )}

        <div className="row between wrap" style={{ gap: 10 }}>
          <div>
            <div className="eyebrow" style={{ marginBottom: 6 }}>Your share</div>
            <div className="seg" role="radiogroup" aria-label="Your share of the food">
              {[1, 2, 3, 4].map((k) => (
                <button key={k} className={split === k ? "on" : ""} aria-label={k === 1 ? "All of it" : `One of ${k} equal shares`} onClick={() => setSplit(k)}>
                  {k === 1 ? "All" : k === 2 ? "½" : k === 3 ? "⅓" : "¼"}
                </button>
              ))}
            </div>
          </div>
          <label className="field" style={{ minWidth: 130 }}>
            <span>Log to</span>
            <select className="input" value={meal} onChange={(e) => setMeal(e.target.value as Meal)} aria-label="Meal">
              {MEALS.map((m) => (
                <option key={m} value={m}>
                  {MEAL_LABEL[m]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {priced.map(({ r, share, macros }) => {
          const src = SOURCE_TEXT[r.item.source];
          const perName = r.food?.name;
          return (
            <div key={r.id} className={`ql-row ${src.tone === "warn" ? "warn" : ""}`}>
              <div className="row between" style={{ gap: 8 }}>
                <div className="bold" style={{ fontSize: 16 }}>{r.item.name}</div>
                <button className="iconbtn sm ghost" aria-label={`Remove ${r.item.name}`} onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>
                  <Trash2 />
                </button>
              </div>

              <button className="ql-match" onClick={() => patch(r.id, { open: !r.open })} disabled={r.state === "loading" || (r.alts.length === 0 && r.mine.length === 0)} aria-expanded={r.open}>
                <span className="grow">
                  {r.state === "loading" && <span className="muted">Finding it in the database…</span>}
                  {r.state === "error" && (
                    <span className="warn row" style={{ gap: 6 }}>
                      <WifiOff size={14} /> Couldn't look this up — check your connection
                    </span>
                  )}
                  {r.state === "nomatch" && <span className="warn">No database match — go back and name it more plainly</span>}
                  {r.state === "ok" && r.food && (
                    <>
                      <span className="n">{perName}</span>
                      <span className="m num">
                        {r.food.source === "usda" ? <span className="tag">USDA</span> : r.food.id.startsWith("custom:ai-") ? <span className="tag am">AI estimate</span> : <span className="tag">yours</span>}
                        <PrepTag name={r.food.name} />
                        {r.food.per100g ? `${r0(r.food.per100g.kcal)} kcal / 100 g` : ""}
                      </span>
                    </>
                  )}
                </span>
                {(r.alts.length > 0 || r.mine.length > 0) && r.state !== "loading" && (
                  <span className="chg">
                    Change <ChevronDown style={r.open ? { transform: "rotate(180deg)" } : undefined} />
                  </span>
                )}
              </button>
              {r.open && (
                <div className="ql-alts">
                  {r.mine.map((f) => (
                    <button key={f.id} className="lookup-row" onClick={() => patch(r.id, { food: f, state: "ok", open: false })}>
                      <span className="grow">
                        <span className="n">{f.name}</span>
                        <span className="m">
                          <span className="tag">yours</span>
                        </span>
                      </span>
                      <span className="k num">
                        <b>{r0(f.per100g!.kcal)}</b>
                        <span>kcal / 100 g</span>
                      </span>
                    </button>
                  ))}
                  {r.alts.map((h) => (
                    <button key={h.fdcId} className="lookup-row" onClick={() => void choose(r, h)}>
                      <span className="grow">
                        <span className="n">{h.name}</span>
                        <span className="m num">
                          <PrepTag name={h.name} />P {r1(h.protein100)} · C {r1(h.carbs100)} · F {r1(h.fat100)}
                        </span>
                      </span>
                      <span className="k num">
                        <b>{r0(h.kcal100)}</b>
                        <span>kcal / 100 {h.per}</span>
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <div className="row" style={{ gap: 10, marginTop: 10, alignItems: "flex-end" }}>
                <label className="field" style={{ width: 132, flex: "none" }}>
                  <span>Weight{split > 1 ? " (whole)" : ""}</span>
                  <div className="suffix">
                    <input className="input num" inputMode="decimal" enterKeyHint="done" value={r.grams} aria-label={`Weight of ${r.item.name} in grams`} onChange={(e) => patch(r.id, { grams: e.target.value, item: { ...r.item, source: e.target.value.trim() ? "stated" : "missing" } })} style={src.tone !== "ok" ? { borderColor: "var(--amber)" } : undefined} />
                    <em>g</em>
                  </div>
                </label>
                <div className={`tiny grow ${src.tone === "ok" ? "muted" : "warn"}`} style={{ paddingBottom: 6, lineHeight: 1.35 }}>
                  {src.tone === "ok" ? <Check size={12} style={{ verticalAlign: -2, marginRight: 3 }} /> : <AlertTriangle size={12} style={{ verticalAlign: -2, marginRight: 3 }} />}
                  {src.text}
                </div>
              </div>
              <div className="ql-out num">
                {macros ? (
                  <>
                    {split > 1 && share != null && <span className="sh">your {fmt(share, share % 1 ? 1 : 0)} g</span>}
                    <b>{fmt(r0(macros.kcal))} kcal</b>
                    <span className="p">P {r1(macros.protein)}</span>
                    <span className="c">C {r1(macros.carbs)}</span>
                    <span className="f">F {r1(macros.fat)}</span>
                  </>
                ) : (
                  <span className="muted">{r.state === "loading" ? "…" : num(r.grams) == null ? "Enter the weight to see the numbers" : "Pick a match to see the numbers"}</span>
                )}
              </div>
            </div>
          );
        })}

        {rows.length === 0 && <div className="note small">Nothing left to log. Go back to add something.</div>}

        <div className="sheet-foot">
          {total && (
            <div className="ql-total num">
              <span>{split > 1 ? `Your ${split === 2 ? "half" : `1/${split}`}` : "Total"}</span>
              <b>{fmt(r0(total.kcal))} kcal</b>
              <span className="p">P {r0(total.protein)}</span>
              <span className="c">C {r0(total.carbs)}</span>
              <span className="f">F {r0(total.fat)}</span>
            </div>
          )}
          <button className="btn primary lg block" disabled={!ready} onClick={confirm}>
            <Check /> {ready ? `Confirm and log ${rows.length} food${rows.length === 1 ? "" : "s"}` : pending ? `${pending} still need${pending === 1 ? "s" : ""} attention` : "Nothing to log"}
          </button>
        </div>
      </div>
    </Sheet>
  );
}
