"use client";

import { useEffect, useRef, useState } from "react";
import type { Amount, Food } from "@/lib/types";
import type { SearchHit } from "@/lib/fdc";
import { recentFoods, uid, useStore } from "@/lib/store";
import { atwaterKcal, describeAmount, r0 } from "@/lib/nutrition";
import { num, sourceTag } from "./ui";
import { CustomFoodForm } from "./CustomFoodForm";

type Tab = "search" | "recent" | "mine" | "custom";
type Kind = "all" | "generic" | "branded";

export function FoodPicker({ onPick, allowQuick = true }: { onPick: (food: Food, amount?: Amount) => void; allowQuick?: boolean }) {
  const { data, dispatch } = useStore();
  const recents = recentFoods(data.entries);
  const [tab, setTab] = useState<Tab>(recents.length ? "recent" : "search");

  return (
    <div className="stack">
      <div className="tabs">
        <button className={`tab ${tab === "search" ? "on" : ""}`} onClick={() => setTab("search")}>
          USDA
        </button>
        <button className={`tab ${tab === "recent" ? "on" : ""}`} onClick={() => setTab("recent")}>
          Recent
        </button>
        <button className={`tab ${tab === "mine" ? "on" : ""}`} onClick={() => setTab("mine")}>
          My foods
        </button>
        <button className={`tab ${tab === "custom" ? "on" : ""}`} onClick={() => setTab("custom")}>
          Custom
        </button>
      </div>
      {tab === "search" && <UsdaSearch onPick={onPick} />}
      {tab === "recent" && (
        <div>
          {recents.length === 0 && <div className="empty">Nothing logged yet.</div>}
          {recents.map(({ food, amount }) => (
            <button key={food.id} className="list-item" onClick={() => onPick(food, amount)}>
              <div className="grow">
                <div className="ellipsis" style={{ fontWeight: 600 }}>
                  {food.name}
                </div>
                <div className="small muted ellipsis">
                  last: {describeAmount(food, amount)}
                  {food.brand ? ` · ${food.brand}` : ""}
                </div>
              </div>
              {sourceTag(food.dataType, food.source)}
            </button>
          ))}
        </div>
      )}
      {tab === "mine" && (
        <div>
          {data.customFoods.length === 0 && (
            <div className="stack">
              <div className="empty">No saved foods yet.</div>
              <button className="btn block" onClick={() => setTab("custom")}>
                + Create a custom food
              </button>
            </div>
          )}
          {data.customFoods.map((f) => (
            <button key={f.id} className="list-item" onClick={() => onPick(f)}>
              <div className="grow">
                <div className="ellipsis" style={{ fontWeight: 600 }}>
                  {f.name}
                </div>
                <div className="small muted">
                  {f.perServing ? `${r0(f.perServing.kcal)} kcal / ${f.servingLabel}` : f.per100g ? `${r0(f.per100g.kcal)} kcal / 100 g` : ""}
                </div>
              </div>
              {sourceTag(undefined, f.source)}
            </button>
          ))}
        </div>
      )}
      {tab === "custom" && (
        <CustomTab
          allowTotals={allowQuick}
          onPick={onPick}
          onSave={(food) => dispatch({ type: "saveFood", food })}
        />
      )}
    </div>
  );
}

function UsdaSearch({ onPick }: { onPick: (food: Food) => void }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<number | null>(null);
  const reqId = useRef(0);

  async function run(query: string, k: Kind, p: number) {
    if (query.trim().length < 2) {
      setHits([]);
      setTotal(0);
      return;
    }
    const id = ++reqId.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}&type=${k}&page=${p}`);
      const j = await res.json();
      if (id !== reqId.current) return;
      if (!res.ok) throw new Error(j.error || "Search failed");
      setHits((prev) => (p === 1 ? j.hits : [...prev, ...j.hits]));
      setTotal(j.total || 0);
      setPage(p);
    } catch (e) {
      if (id === reqId.current) setError(e instanceof Error ? e.message : "Search failed");
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }

  useEffect(() => {
    const t = setTimeout(() => run(q, kind, 1), 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, kind]);

  async function open(h: SearchHit) {
    setOpening(h.fdcId);
    setError(null);
    try {
      const res = await fetch(`/api/food/${h.fdcId}`);
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Couldn't load that food");
      onPick(j.food as Food);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load that food");
    } finally {
      setOpening(null);
    }
  }

  return (
    <div className="stack">
      <input
        className="input"
        placeholder="Search USDA — e.g. chicken breast raw, or a UPC"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && run(q, kind, 1)}
        autoFocus
        enterKeyHint="search"
      />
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
      {error && <div className="error">{error}</div>}
      <div>
        {hits.map((h) => (
          <button key={`${h.fdcId}`} className="list-item" onClick={() => open(h)} disabled={opening != null}>
            <div className="grow">
              <div className="ellipsis" style={{ fontWeight: 600 }}>
                {h.name}
              </div>
              <div className="small muted ellipsis num">
                {h.kcal100} kcal · <span className="p">P {h.protein100}</span> <span className="c">C {h.carbs100}</span>{" "}
                <span className="f">F {h.fat100}</span> <span className="muted">/100 g</span>
                {h.brand ? ` · ${h.brand}` : ""}
              </div>
            </div>
            {opening === h.fdcId ? <span className="spinner" /> : sourceTag(h.dataType)}
          </button>
        ))}
        {!loading && q.trim().length >= 2 && hits.length === 0 && !error && <div className="empty">No matches.</div>}
      </div>
      {hits.length > 0 && hits.length < total && (
        <button className="btn block" onClick={() => run(q, kind, page + 1)} disabled={loading}>
          Load more
        </button>
      )}
      <div className="tiny muted">
        Tip: &ldquo;raw&rdquo; vs &ldquo;cooked&rdquo; matters. If you weigh chicken raw, pick a raw entry.
      </div>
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
      {allowTotals && <div className="chips">
        <button className={`chip ${mode === "weigh" ? "on" : ""}`} onClick={() => setMode("weigh")}>
          From a label · log by weight
        </button>
        <button className={`chip ${mode === "totals" ? "on" : ""}`} onClick={() => setMode("totals")}>
          Just totals (eating out)
        </button>
      </div>}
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
            const weighable = !!food.per100g;
            onPick(food, weighable ? { mode: "g", qty: food.servingGrams ? Math.round(food.servingGrams) : 100 } : { mode: "serving", qty: 1 });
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
