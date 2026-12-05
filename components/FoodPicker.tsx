"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChefHat, Clock, Plus, ScanBarcode, Search, Star, Tag, WifiOff, X } from "lucide-react";
import type { Amount, Food } from "@/lib/core/types";
import type { SearchHit } from "@/lib/core/fdc";
import { prepState } from "@/lib/core/insights";
import { atwaterKcal, defaultAmount, describeAmount, foodBasis, r0, resolveAmount } from "@/lib/core/nutrition";
import { artForFood, artForName, FoodThumb } from "./Art";
import { getFood, searchFoods as search } from "@/lib/data/usda";
import { recentFoods, uid, useStore } from "@/lib/data/store";
import { BarcodeScanner, barcodeVariants } from "./BarcodeScanner";
import { CustomFoodForm } from "./CustomFoodForm";
import { fmt, num, PrepTag, SourceTag } from "./ui";

type Tab = "search" | "recent" | "saved" | "custom";
type Kind = "all" | "generic" | "branded";
type Prep = "any" | "raw" | "cooked";
export type QuickFn = (food: Food, amount: Amount) => void;

const WHOLE_PREVIEW = 5;

type Mine = { key: string; food: Food; amount: Amount; kind: "fav" | "recent" | "mine" };

/** A food you already have (favorite / recent / saved): tap to adjust, + to log the usual amount in one tap. */
function MineRow({ it, onPick, onQuick }: { it: Mine; onPick: (f: Food, a?: Amount) => void; onQuick?: QuickFn }) {
  const r = resolveAmount(it.food, it.amount);
  const Icon = it.kind === "fav" ? Star : it.kind === "mine" ? ChefHat : Clock;
  return (
    <div className="food-row" role="button" tabIndex={0} onClick={() => onPick(it.food, it.amount)} onKeyDown={(e) => e.key === "Enter" && onPick(it.food, it.amount)}>
      <FoodThumb
        art={artForFood(it.food)}
        fallback={
          <div className="icon-tile sm" style={{ color: it.kind === "fav" ? "var(--amber)" : undefined }}>
            <Icon fill={it.kind === "fav" ? "currentColor" : "none"} />
          </div>
        }
      />
      <div className="grow">
        <div className="title">{it.food.name}</div>
        <div className="sub ellipsis">
          {describeAmount(it.food, it.amount)}
          {it.food.brand ? ` · ${it.food.brand}` : ""}
        </div>
      </div>
      {r.ok && (
        <div className="kc num">
          <b>{fmt(r0(r.macros.kcal))}</b>
          <span>kcal</span>
        </div>
      )}
      {onQuick && r.ok && (
        <button
          className="plus-btn"
          aria-label={`Log ${it.food.name}`}
          onClick={(e) => {
            e.stopPropagation();
            onQuick(it.food, it.amount);
          }}
        >
          <Plus />
        </button>
      )}
    </div>
  );
}

function useMine(): Mine[] {
  const { data } = useStore();
  return useMemo(() => {
    const out: Mine[] = [];
    const seen = new Set<string>();
    for (const f of data.favorites) {
      seen.add(f.id);
      out.push({ key: "f" + f.id, food: f.food, amount: f.amount, kind: "fav" });
    }
    for (const r of recentFoods(data.entries, 40)) {
      if (seen.has(r.food.id) || r.food.id.startsWith("quick:")) continue;
      seen.add(r.food.id);
      out.push({ key: "r" + r.food.id, food: r.food, amount: r.amount, kind: "recent" });
    }
    for (const f of data.customFoods) {
      if (seen.has(f.id)) continue;
      out.push({ key: "m" + f.id, food: f, amount: defaultAmount(f), kind: "mine" });
    }
    return out;
  }, [data.favorites, data.entries, data.customFoods]);
}

export function FoodPicker({
  onPick,
  onQuick,
  allowQuick = true,
  startScan = false,
}: {
  onPick: (food: Food, amount?: Amount) => void;
  onQuick?: QuickFn;
  allowQuick?: boolean;
  startScan?: boolean;
}) {
  const { data, dispatch } = useStore();
  const mine = useMine();
  const [tab, setTab] = useState<Tab>("search");
  const [prefill, setPrefill] = useState("");
  const recentAll: Mine[] = useMemo(
    () =>
      recentFoods(data.entries, 30)
        .filter((r) => !r.food.id.startsWith("quick:"))
        .map((r) => ({ key: "r" + r.food.id, food: r.food, amount: r.amount, kind: "recent" as const })),
    [data.entries],
  );

  return (
    <div className="stack">
      <div className="tabs">
        <button className={`tab ${tab === "search" ? "on" : ""}`} onClick={() => setTab("search")}>
          Search
        </button>
        <button className={`tab ${tab === "recent" ? "on" : ""}`} onClick={() => setTab("recent")}>
          Recent
        </button>
        <button className={`tab ${tab === "saved" ? "on" : ""}`} onClick={() => setTab("saved")}>
          Saved
        </button>
        <button className={`tab ${tab === "custom" ? "on" : ""}`} onClick={() => setTab("custom")}>
          Custom
        </button>
      </div>

      {/* kept mounted so the typed search survives a visit to another tab */}
      <div hidden={tab !== "search"}>
        <UsdaSearch
          mine={mine}
          onPick={onPick}
          onQuick={onQuick}
          startScan={startScan}
          toCustom={(name) => {
            setPrefill(name ? name.charAt(0).toUpperCase() + name.slice(1) : "");
            setTab("custom");
          }}
        />
      </div>

      {tab === "recent" && (
        <div>
          {recentAll.length === 0 && <div className="empty">Nothing logged yet — search or add a custom food.</div>}
          {recentAll.map((it) => (
            <MineRow key={it.key} it={it} onPick={onPick} onQuick={onQuick} />
          ))}
        </div>
      )}

      {tab === "saved" && (
        <div>
          {data.favorites.length > 0 && <div className="eyebrow" style={{ margin: "2px 2px 8px" }}>Favorites</div>}
          {mine
            .filter((m) => m.kind === "fav")
            .map((it) => (
              <MineRow key={it.key} it={it} onPick={onPick} onQuick={onQuick} />
            ))}
          {data.customFoods.length > 0 && <div className="eyebrow" style={{ margin: "14px 2px 8px" }}>My foods, batches &amp; recipes</div>}
          {data.customFoods.map((f) => (
            <MineRow key={f.id} it={{ key: f.id, food: f, amount: defaultAmount(f), kind: "mine" }} onPick={(food) => onPick(food)} onQuick={onQuick} />
          ))}
          {data.favorites.length === 0 && data.customFoods.length === 0 && (
            <div className="stack">
              <div className="empty">No saved foods yet. Tap the ☆ on any food to make it a favorite.</div>
              <button className="btn block" onClick={() => setTab("custom")}>
                + Create a custom food
              </button>
            </div>
          )}
        </div>
      )}

      {tab === "custom" && <CustomTab key={prefill} initialName={prefill} allowTotals={allowQuick} onPick={onPick} onSave={(food) => dispatch({ type: "saveFood", food })} />}
    </div>
  );
}

function HitRow({ h, opening, onOpen }: { h: SearchHit; opening: boolean; onOpen: () => void }) {
  return (
    <button className="food-row" onClick={onOpen} disabled={opening}>
      <FoodThumb art={artForName(h.name)} fallback={null} />
      <div className="grow">
        <div className="title">{h.name}</div>
        {(h.brand || h.serving) && (
          <div className="sub ellipsis">
            {h.brand}
            {h.brand && h.serving ? " · " : ""}
            {h.serving}
            {h.serving && h.servingKcal ? ` = ${fmt(h.servingKcal)} kcal` : ""}
          </div>
        )}
        <div className="pills num">
          <span className="pill p">P {h.protein100}</span>
          <span className="pill c">C {h.carbs100}</span>
          <span className="pill f">F {h.fat100}</span>
          <PrepTag name={h.name} />
          <SourceTag dataType={h.dataType} />
        </div>
      </div>
      <div className="kc num">
        {opening ? (
          <span className="spinner" />
        ) : (
          <>
            <b>{fmt(h.kcal100)}</b>
            <span>kcal / 100 {h.per ?? "g"}</span>
          </>
        )}
      </div>
    </button>
  );
}

function UsdaSearch({
  mine,
  onPick,
  onQuick,
  startScan,
  toCustom,
}: {
  mine: Mine[];
  onPick: (food: Food, amount?: Amount) => void;
  onQuick?: QuickFn;
  startScan: boolean;
  toCustom: (name?: string) => void;
}) {
  const [q, setQ] = useState("");
  const [moreWhole, setMoreWhole] = useState(false);
  const [kind, setKind] = useState<Kind>("all");
  const [prep, setPrep] = useState<Prep>("any");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<number | null>(null);
  const [scanning, setScanning] = useState(startScan);
  const [scanMsg, setScanMsg] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;

  async function run(query: string, k: Kind, p: number) {
    if (query.trim().length < 2) {
      abort.current?.abort();
      setHits([]);
      setTotal(0);
      setLoading(false);
      return;
    }
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setLoading(true);
    setError(null);
    try {
      const r = await search(query.trim(), k, p, ac.signal);
      if (ac.signal.aborted) return;
      setHits((prev) => (p === 1 ? r.hits : [...prev, ...r.hits]));
      setTotal(r.total);
      setPage(p);
    } catch (e) {
      if (!ac.signal.aborted)
        setError(navigator.onLine === false ? "You're offline — USDA search needs a connection. Your own foods below still work." : e instanceof Error ? e.message : "Search failed");
    } finally {
      if (!ac.signal.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const t = setTimeout(() => run(q, kind, 1), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, kind]);

  async function open(fdcId: number) {
    setOpening(fdcId);
    setError(null);
    try {
      onPick(await getFood(fdcId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load that food");
    } finally {
      setOpening(null);
    }
  }

  const onCode = useCallback(async (code: string) => {
    setScanning(false);
    setScanMsg(`Looking up ${code}…`);
    setQ("");
    for (const v of barcodeVariants(code)) {
      try {
        const r = await search(v, "branded", 1);
        if (r.hits.length === 1) {
          setScanMsg(null);
          setOpening(r.hits[0].fdcId);
          try {
            onPick(await getFood(r.hits[0].fdcId));
          } finally {
            setOpening(null);
          }
          return;
        }
        if (r.hits.length > 1) {
          setHits(r.hits);
          setTotal(r.hits.length);
          setScanMsg(`Barcode ${code} — pick the match:`);
          return;
        }
      } catch {
        /* try next variant */
      }
    }
    setHits([]);
    setScanMsg(`Barcode ${code} isn't in USDA's branded database. Add it from the label as a custom food.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (scanning) {
    return (
      <div className="stack">
        <BarcodeScanner onCode={onCode} />
        <button className="btn block" onClick={() => setScanning(false)}>
          <X /> Cancel scan
        </button>
      </div>
    );
  }

  const typed = q.trim().toLowerCase();
  const words = typed.split(/\s+/).filter(Boolean);
  const mineMatches = typed.length >= 2 ? mine.filter((m) => words.every((w) => `${m.food.name} ${m.food.brand ?? ""}`.toLowerCase().includes(w))).slice(0, 5) : [];
  const shown = prep === "any" ? hits : hits.filter((h) => prepState(h.name) === prep);
  const sectioned = kind === "all" && typed.length >= 2 && !scanMsg;
  const whole = shown.filter((h) => h.dataType !== "Branded");
  const branded = shown.filter((h) => h.dataType === "Branded");
  const favs = mine.filter((m) => m.kind === "fav").slice(0, 6);
  const recents = mine.filter((m) => m.kind === "recent").slice(0, 8);

  return (
    <div className="stack">
      <div className="row">
        <div className="input-icon grow">
          <Search />
          <input
            className="input"
            placeholder="Search foods — chicken breast raw, a brand…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setScanMsg(null);
              setMoreWhole(false);
            }}
            onKeyDown={(e) => e.key === "Enter" && run(q, kind, 1)}
            autoFocus={!startScan}
            enterKeyHint="search"
            autoCorrect="off"
          />
        </div>
        <button className="iconbtn" style={{ height: 48, width: 48 }} aria-label="Scan barcode" onClick={() => setScanning(true)}>
          <ScanBarcode />
        </button>
      </div>

      {typed.length >= 2 && (
        <div className="filter-row">
          {(
            [
              ["all", "All"],
              ["generic", "Whole foods"],
              ["branded", "Branded"],
            ] as [Kind, string][]
          ).map(([k, label]) => (
            <button key={k} className={`chip ${kind === k ? "on" : ""}`} onClick={() => setKind(k)}>
              {label}
            </button>
          ))}
          <span style={{ width: 1, height: 18, background: "var(--line-2)" }} />
          {(["raw", "cooked"] as Prep[]).map((p) => (
            <button key={p} className={`chip ${prep === p ? "on" : ""}`} onClick={() => setPrep(prep === p ? "any" : p)} aria-pressed={prep === p}>
              {p === "raw" ? "Raw" : "Cooked"}
            </button>
          ))}
          {loading && <span className="spinner" />}
        </div>
      )}

      {offline && !error && (
        <div className="note tiny row">
          <WifiOff size={15} /> Offline — USDA search is unavailable, but your own foods work.
        </div>
      )}
      {scanMsg && (
        <div className="note">
          {scanMsg}
          {/isn't in USDA/.test(scanMsg) && (
            <button className="btn sm mt" onClick={() => toCustom()}>
              + Custom food from label
            </button>
          )}
        </div>
      )}
      {error && <div className="error">{error}</div>}

      {typed.length < 2 && !scanMsg && (
        <div>
          {favs.length > 0 && <div className="eyebrow" style={{ margin: "0 2px 8px" }}>Favorites</div>}
          {favs.map((it) => (
            <MineRow key={it.key} it={it} onPick={onPick} onQuick={onQuick} />
          ))}
          {recents.length > 0 && <div className="eyebrow" style={{ margin: `${favs.length ? 14 : 0}px 2px 8px` }}>Recent</div>}
          {recents.map((it) => (
            <MineRow key={it.key} it={it} onPick={onPick} onQuick={onQuick} />
          ))}
          <div className="tiny muted mt">
            {onQuick && (favs.length > 0 || recents.length > 0) ? "Tap + to log the usual amount in one tap, or tap the food to change it. " : ""}
            <b>Raw</b> vs <b>cooked</b> matters: if you weigh chicken raw, pick an entry tagged raw.
          </div>
        </div>
      )}

      {mineMatches.length > 0 && (
        <div>
          <div className="eyebrow" style={{ margin: "0 2px 8px" }}>Your foods</div>
          {mineMatches.map((it) => (
            <MineRow key={it.key} it={it} onPick={onPick} onQuick={onQuick} />
          ))}
        </div>
      )}

      {/* "All": a short list of plain whole foods, then branded products — so a brand is never 25 rows down */}
      {sectioned && (
        <>
          {whole.length > 0 && (
            <div>
              <div className="group-label">
                <span className="eyebrow">Whole foods</span>
                <span className="tiny muted">USDA averages</span>
              </div>
              {whole.slice(0, moreWhole ? whole.length : WHOLE_PREVIEW).map((h) => (
                <HitRow key={h.fdcId} h={h} opening={opening === h.fdcId} onOpen={() => open(h.fdcId)} />
              ))}
              {whole.length > WHOLE_PREVIEW && !moreWhole && (
                <button className="btn sm ghost block muted" onClick={() => setMoreWhole(true)}>
                  Show {whole.length - WHOLE_PREVIEW} more whole foods
                </button>
              )}
            </div>
          )}
          {branded.length > 0 && (
            <div>
              <div className="group-label">
                <span className="eyebrow">Branded products</span>
                <span className="tiny muted">from the package label</span>
              </div>
              {branded.map((h) => (
                <HitRow key={h.fdcId} h={h} opening={opening === h.fdcId} onOpen={() => open(h.fdcId)} />
              ))}
            </div>
          )}
          {!loading && !error && shown.length === 0 && <div className="empty">{hits.length > 0 ? `No ${prep} entries on this page — clear the ${prep} filter or load more.` : "No matches."}</div>}
        </>
      )}

      {!sectioned && (shown.length > 0 || (typed.length >= 2 && !loading && !scanMsg && !error)) && (
        <div>
          {typed.length >= 2 && !scanMsg && (
            <div className="group-label">
              <span className="eyebrow">{kind === "branded" ? "Branded products" : "Whole foods"}</span>
              {total > 0 && <span className="tiny muted num">{fmt(total)} results</span>}
            </div>
          )}
          {shown.map((h) => (
            <HitRow key={h.fdcId} h={h} opening={opening === h.fdcId} onOpen={() => open(h.fdcId)} />
          ))}
          {!loading && !scanMsg && typed.length >= 2 && shown.length === 0 && !error && (
            <div className="empty">
              {hits.length > 0 ? `No ${prep} entries on this page — clear the ${prep} filter or load more.` : "No matches."}
            </div>
          )}
        </div>
      )}
      {hits.length > 0 && hits.length < total && !scanMsg && (
        <button className="btn block" onClick={() => run(q, kind, page + 1)} disabled={loading}>
          Load more
        </button>
      )}

      {typed.length >= 2 && !loading && !scanMsg && (
        <div className="cant-find">
          <div className="bold">Can&apos;t find the exact one?</div>
          <div className="tiny muted" style={{ marginTop: 2 }}>A generic entry is an average, so a specific brand can differ a little. Two ways to get yours exactly:</div>
          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            <button className="btn soft grow" onClick={() => setScanning(true)}>
              <ScanBarcode /> Scan barcode
            </button>
            <button className="btn grow" onClick={() => toCustom(q.trim())}>
              <Tag /> Enter label
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function CustomTab({
  onPick,
  onSave,
  allowTotals,
  initialName,
}: {
  onPick: (food: Food, amount?: Amount) => void;
  onSave: (food: Food) => void;
  allowTotals: boolean;
  initialName?: string;
}) {
  const [mode, setMode] = useState<"weigh" | "totals">("weigh");
  const [save, setSave] = useState(true);
  return (
    <div className="stack">
      {allowTotals && (
        <div className="chips">
          <button className={`chip ${mode === "weigh" ? "on" : ""}`} onClick={() => setMode("weigh")}>
            From a label · log by weight
          </button>
          <button className={`chip ${mode === "totals" ? "on" : ""}`} onClick={() => setMode("totals")}>
            Just totals (eating out)
          </button>
        </div>
      )}
      {mode === "weigh" ? (
        <CustomFoodForm
          initialName={initialName}
          submitLabel="Next: enter amount eaten"
          extra={
            <label className="row small" style={{ cursor: "pointer" }}>
              <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
              Save to My foods for next time
            </label>
          }
          onSubmit={(food) => {
            if (save) onSave(food);
            const size = food.servingGrams ? Math.round(food.servingGrams * 10) / 10 : 100;
            onPick(food, food.per100g ? { mode: foodBasis(food) === "ml" ? "ml" : "g", qty: size } : { mode: "serving", qty: 1 });
          }}
        />
      ) : (
        <QuickAdd onPick={onPick} />
      )}
    </div>
  );
}

function QuickAdd({ onPick }: { onPick: (food: Food, amount?: Amount) => void }) {
  const [name, setName] = useState("");
  const [kcal, setKcal] = useState("");
  const [p, setP] = useState("");
  const [c, setC] = useState("");
  const [f, setF] = useState("");
  const P = num(p) ?? 0;
  const C = num(c) ?? 0;
  const F = num(f) ?? 0;
  const K = num(kcal) ?? atwaterKcal(P, C, F);
  return (
    <div className="stack">
      <div className="note">For when you can&apos;t weigh it. Calories left blank are calculated from macros (4/4/9). Not saved to My foods.</div>
      <label className="field">
        <span>Name</span>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chipotle bowl" />
      </label>
      <div className="grid4">
        <label className="field">
          <span>kcal</span>
          <input className="input num" inputMode="decimal" value={kcal} onChange={(e) => setKcal(e.target.value)} placeholder={String(Math.round(atwaterKcal(P, C, F)))} />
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
      <button
        className="btn primary lg block"
        disabled={!(K > 0)}
        onClick={() =>
          onPick(
            {
              id: `quick:${uid()}`,
              source: "custom",
              name: name.trim() || "Quick add",
              perServing: { kcal: K, protein: P, carbs: C, fat: F, fiber: 0, sugar: 0, sodium: 0 },
              servingLabel: "entry",
              portions: [],
            },
            { mode: "serving", qty: 1 },
          )
        }
      >
        Next
      </button>
    </div>
  );
}
