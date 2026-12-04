"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChefHat, Clock, ScanBarcode, Search, Star, X } from "lucide-react";
import type { Amount, Food } from "@/lib/core/types";
import type { SearchHit } from "@/lib/core/fdc";
import { atwaterKcal, describeAmount, r0 } from "@/lib/core/nutrition";
import { apiUrl } from "@/lib/data/api";
import { recentFoods, uid, useStore } from "@/lib/data/store";
import { BarcodeScanner, barcodeVariants } from "./BarcodeScanner";
import { CustomFoodForm } from "./CustomFoodForm";
import { num, PrepTag, SourceTag } from "./ui";

type Tab = "search" | "recent" | "saved" | "custom";
type Kind = "all" | "generic" | "branded";

// Session cache: repeat searches and re-opened foods are instant.
const searchCache = new Map<string, { hits: SearchHit[]; total: number }>();
const foodCache = new Map<number, Food>();

async function getFood(fdcId: number): Promise<Food> {
  const hit = foodCache.get(fdcId);
  if (hit) return hit;
  const res = await fetch(apiUrl(`/api/food/${fdcId}`));
  const j = await res.json();
  if (!res.ok) throw new Error(j.error || "Couldn't load that food");
  foodCache.set(fdcId, j.food);
  return j.food as Food;
}

async function search(q: string, kind: Kind, page: number, signal?: AbortSignal) {
  const key = `${kind}|${page}|${q.toLowerCase()}`;
  const hit = searchCache.get(key);
  if (hit) return hit;
  const res = await fetch(apiUrl(`/api/search?q=${encodeURIComponent(q)}&type=${kind}&page=${page}`), { signal });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error || "Search failed");
  const out = { hits: j.hits as SearchHit[], total: (j.total as number) || 0 };
  searchCache.set(key, out);
  return out;
}

export function FoodPicker({
  onPick,
  allowQuick = true,
  startScan = false,
}: {
  onPick: (food: Food, amount?: Amount) => void;
  allowQuick?: boolean;
  startScan?: boolean;
}) {
  const { data, dispatch } = useStore();
  const recents = recentFoods(data.entries);
  const [tab, setTab] = useState<Tab>(startScan || !recents.length ? "search" : "recent");

  return (
    <div className="stack">
      <div className="tabs">
        <button className={`tab ${tab === "search" ? "on" : ""}`} onClick={() => setTab("search")}>
          USDA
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

      {tab === "search" && <UsdaSearch onPick={onPick} startScan={startScan} toCustom={() => setTab("custom")} />}

      {tab === "recent" && (
        <div>
          {recents.length === 0 && <div className="empty">Nothing logged yet — search USDA or add a custom food.</div>}
          {recents.map(({ food, amount }) => (
            <button key={food.id} className="list-item" onClick={() => onPick(food, amount)}>
              <div className="icon-tile sm">
                <Clock />
              </div>
              <div className="grow">
                <div className="ellipsis bold">{food.name}</div>
                <div className="tiny muted ellipsis">
                  last: {describeAmount(food, amount)}
                  {food.brand ? ` · ${food.brand}` : ""}
                </div>
              </div>
              <PrepTag name={food.name} />
            </button>
          ))}
        </div>
      )}

      {tab === "saved" && (
        <div>
          {data.favorites.length > 0 && <div className="label" style={{ margin: "4px 2px" }}>Favorites</div>}
          {data.favorites.map((f) => (
            <button key={"fav" + f.id} className="list-item" onClick={() => onPick(f.food, f.amount)}>
              <div className="icon-tile sm" style={{ color: "var(--amber)" }}>
                <Star fill="currentColor" />
              </div>
              <div className="grow">
                <div className="ellipsis bold">{f.food.name}</div>
                <div className="tiny muted ellipsis">usual: {describeAmount(f.food, f.amount)}</div>
              </div>
              <SourceTag dataType={f.food.dataType} source={f.food.source} />
            </button>
          ))}
          {data.customFoods.length > 0 && <div className="label" style={{ margin: "12px 2px 4px" }}>My foods &amp; batches</div>}
          {data.customFoods.map((f) => (
            <button key={f.id} className="list-item" onClick={() => onPick(f)}>
              <div className="icon-tile sm">
                <ChefHat />
              </div>
              <div className="grow">
                <div className="ellipsis bold">{f.name}</div>
                <div className="tiny muted">
                  {f.perServing ? `${r0(f.perServing.kcal)} kcal / ${f.servingLabel}` : f.per100g ? `${r0(f.per100g.kcal)} kcal / 100 g` : ""}
                </div>
              </div>
              <SourceTag source={f.source} />
            </button>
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

      {tab === "custom" && <CustomTab allowTotals={allowQuick} onPick={onPick} onSave={(food) => dispatch({ type: "saveFood", food })} />}
    </div>
  );
}

function HitRow({ h, opening, onOpen }: { h: SearchHit; opening: boolean; onOpen: () => void }) {
  return (
    <button className="list-item" onClick={onOpen} disabled={opening}>
      <div className="grow">
        <div className="ellipsis bold">{h.name}</div>
        <div className="tiny muted ellipsis num">
          {h.kcal100} kcal · <span className="p">P {h.protein100}</span> <span className="c">C {h.carbs100}</span>{" "}
          <span className="f">F {h.fat100}</span> <span className="muted">/100 g</span>
          {h.brand ? ` · ${h.brand}` : ""}
        </div>
      </div>
      {opening ? (
        <span className="spinner" />
      ) : (
        <div className="col" style={{ alignItems: "flex-end", gap: 4 }}>
          <PrepTag name={h.name} />
          <SourceTag dataType={h.dataType} />
        </div>
      )}
    </button>
  );
}

function UsdaSearch({ onPick, startScan, toCustom }: { onPick: (food: Food) => void; startScan: boolean; toCustom: () => void }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<number | null>(null);
  const [scanning, setScanning] = useState(startScan);
  const [scanMsg, setScanMsg] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  async function run(query: string, k: Kind, p: number) {
    if (query.trim().length < 2) {
      setHits([]);
      setTotal(0);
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
      if (!ac.signal.aborted) setError(e instanceof Error ? e.message : "Search failed");
    } finally {
      if (!ac.signal.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const t = setTimeout(() => run(q, kind, 1), 280);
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

  return (
    <div className="stack">
      <div className="row">
        <div className="input-icon grow">
          <Search />
          <input
            className="input"
            placeholder="Search USDA — chicken breast raw, a brand…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setScanMsg(null);
            }}
            onKeyDown={(e) => e.key === "Enter" && run(q, kind, 1)}
            autoFocus={!startScan}
            enterKeyHint="search"
          />
        </div>
        <button className="iconbtn" aria-label="Scan barcode" onClick={() => setScanning(true)}>
          <ScanBarcode />
        </button>
      </div>
      <div className="chips">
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
        {loading && <span className="spinner" style={{ alignSelf: "center" }} />}
      </div>
      {scanMsg && (
        <div className="note">
          {scanMsg}
          {/isn't in USDA/.test(scanMsg) && (
            <button className="btn sm mt" onClick={toCustom}>
              + Custom food from label
            </button>
          )}
        </div>
      )}
      {error && <div className="error">{error}</div>}
      <div>
        {hits.map((h) => (
          <HitRow key={h.fdcId} h={h} opening={opening === h.fdcId} onOpen={() => open(h.fdcId)} />
        ))}
        {!loading && !scanMsg && q.trim().length >= 2 && hits.length === 0 && !error && <div className="empty">No matches.</div>}
      </div>
      {hits.length > 0 && hits.length < total && !scanMsg && (
        <button className="btn block" onClick={() => run(q, kind, page + 1)} disabled={loading}>
          Load more
        </button>
      )}
      {!q && !scanMsg && (
        <div className="tiny muted">
          Tip: <b>raw</b> vs <b>cooked</b> matters. If you weigh chicken raw, pick an entry tagged raw.
        </div>
      )}
    </div>
  );
}

function CustomTab({
  onPick,
  onSave,
  allowTotals,
}: {
  onPick: (food: Food, amount?: Amount) => void;
  onSave: (food: Food) => void;
  allowTotals: boolean;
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
          submitLabel="Next: enter grams eaten"
          extra={
            <label className="row small" style={{ cursor: "pointer" }}>
              <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
              Save to My foods for next time
            </label>
          }
          onSubmit={(food) => {
            if (save) onSave(food);
            onPick(food, food.per100g ? { mode: "g", qty: food.servingGrams ? Math.round(food.servingGrams * 10) / 10 : 100 } : { mode: "serving", qty: 1 });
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
        className="btn primary block"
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
