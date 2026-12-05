"use client";

import { useEffect, useState, type ReactNode } from "react";
import { foodArtFor, foodsHeaderFor, todayArtFor, type ArtItem } from "@/lib/core/art";
import { addDays, localDateStr } from "@/lib/core/nutrition";
import type { Food } from "@/lib/core/types";
import LIBRARY from "@/lib/data/art.json";

/** The image library, built from art-src/ by `npm run art`. */
export const ART = LIBRARY as ArtItem[];
const HAS_FOODS = ART.some((a) => a.section === "foods");
const HAS_TODAY = ART.some((a) => a.section === "today");

const memo = new Map<string, ArtItem | null>();
/** Library picture for a food name (a recipe or batch is matched on its ingredients too). */
export function artForName(name: string, extra = ""): ArtItem | null {
  if (!HAS_FOODS) return null;
  const key = `${name}|${extra}`;
  let hit = memo.get(key);
  if (hit === undefined) {
    hit = foodArtFor(`${name} ${extra}`, ART);
    if (memo.size > 600) memo.clear();
    memo.set(key, hit);
  }
  return hit;
}
export const artForFood = (food: Food) => artForName(food.name, food.source === "batch" ? (food.ingredients ?? []).map((i) => i.food.name).join(" ") : "");

/**
 * A food's picture when the library has one for it; otherwise (or if the file fails to load) whatever `fallback` is —
 * normally the row's icon tile. Thumbnails load lazily, so a long list only fetches what scrolls into view.
 */
export function FoodThumb({ art, fallback }: { art: ArtItem | null; fallback: ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (!art || !art.thumb || failed) return <>{fallback}</>;
  return (
    <span className="food-thumb">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={art.thumb} alt={art.alt} width={52} height={52} loading="lazy" decoding="async" onError={() => setFailed(true)} />
    </span>
  );
}

const SHOWN_KEY = "zyphcalc:art";
type Shown = { date: string; id: string };
const readShown = (): Shown | null => {
  try {
    const j = JSON.parse(localStorage.getItem(SHOWN_KEY) || "null");
    return j && typeof j.date === "string" && typeof j.id === "string" ? j : null;
  } catch {
    return null;
  }
};

/**
 * The Log-screen background for `date` from the 01_TODAY set, or null to use the built-in bowl (also while the file
 * is loading for the first time and if it can't be loaded, so the screen is never left empty offline).
 * Today's choice is remembered: it stays the same all day, and tomorrow's is never the same picture.
 */
export function useTodayArt(date: string): { item: ArtItem; ready: boolean } | null {
  const [state, setState] = useState<{ item: ArtItem; ready: boolean } | null>(null);
  useEffect(() => {
    if (!HAS_TODAY) return;
    const today = localDateStr();
    let item: ArtItem | null;
    if (date === today) {
      const shown = readShown();
      const kept = shown && shown.date === today ? ART.find((a) => a.id === shown.id && a.section === "today") : null;
      item = kept ?? todayArtFor(date, ART, shown && shown.date === addDays(today, -1) ? shown.id : null);
      if (item) {
        try {
          localStorage.setItem(SHOWN_KEY, JSON.stringify({ date: today, id: item.id }));
        } catch {
          /* storage full or unavailable: the choice is simply recomputed next time */
        }
      }
    } else {
      item = todayArtFor(date, ART);
    }
    if (!item) return setState(null);
    let alive = true;
    const picked = item;
    setState({ item: picked, ready: false });
    const img = new Image();
    img.onload = () => alive && setState({ item: picked, ready: true });
    img.onerror = () => alive && setState(null);
    img.src = picked.image;
    return () => {
      alive = false;
    };
  }, [date]);
  return state;
}

/**
 * The picture behind the Foods tab's header: the built-in strawberries and the 02_FOODS pictures take turns, one per
 * day. Null means the strawberries (their day, or the library file hasn't loaded or can't be).
 */
export function useFoodsHeaderArt(active: boolean): ArtItem | null {
  const [item, setItem] = useState<ArtItem | null>(null);
  useEffect(() => {
    if (!active || !HAS_FOODS) return;
    const pick = foodsHeaderFor(localDateStr(), ART);
    if (!pick) return;
    let alive = true;
    const img = new Image();
    img.onload = () => alive && setItem(pick);
    img.onerror = () => alive && setItem(null);
    img.src = pick.image;
    return () => {
      alive = false;
    };
  }, [active]);
  return active ? item : null;
}
