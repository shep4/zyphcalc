// The image library (built by scripts/art.mjs into lib/data/art.json): which picture goes where.
// Pure functions — the list is passed in so this can be tested without the generated file.

export type ArtItem = {
  id: string;
  section: "today" | "foods";
  alt: string;
  /** main subject first */
  tags: string[];
  w: number;
  h: number;
  /** where the subject sits, percent from the left / top */
  focus: [number, number];
  group?: string;
  thumb?: string;
  image: string;
};

const stem = (w: string) => w.replace(/ies$/, "y").replace(/oes$/, "o").replace(/s$/, "");
const wordsOf = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
      .map(stem),
  );
/** a tag like "meal-bowl" counts only when every one of its words is in the name */
const tagIn = (tag: string, have: Set<string>) => {
  const parts = tag.split(/[^a-z0-9]+/).filter(Boolean).map(stem);
  return parts.length > 0 && parts.every((p) => have.has(p));
};

/**
 * The library picture for a food, or null. A picture is used only when the food's name contains the picture's main
 * subject (its first tag) or at least two of its tags — never a loose single match, so plain quinoa doesn't get a
 * salmon bowl. `text` is the food's name (plus ingredient names for a recipe or meal-prep batch).
 */
export function foodArtFor(text: string, items: ArtItem[]): ArtItem | null {
  const have = wordsOf(text);
  if (have.size === 0) return null;
  let best: ArtItem | null = null;
  let bestScore = 0;
  for (const it of items) {
    if (it.section !== "foods" || it.tags.length === 0) continue;
    const hits = it.tags.filter((t) => tagIn(t, have)).length;
    const primary = tagIn(it.tags[0], have);
    if (!primary && hits < 2) continue;
    const score = hits + (primary ? 1.5 : 0) - it.tags.length * 0.01; // prefer the more specific picture on a tie
    if (score > bestScore || (score === bestScore && best && it.id < best.id)) {
      best = it;
      bestScore = score;
    }
  }
  return best;
}

const dayNumber = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
};

/**
 * The Log-screen background for a calendar day: a stable date → picture mapping that walks through the library in id
 * order. `yesterday` (the id actually shown the day before, if known) is skipped, along with pictures in the same
 * rotation group, so adding pictures to the library never repeats a scene on consecutive days.
 */
export function todayArtFor(date: string, items: ArtItem[], yesterday?: string | null): ArtItem | null {
  return dailyArtFor("today", date, items, yesterday);
}

/** The same daily walk for either folder; the Foods tab uses it for its header picture. */
export function dailyArtFor(section: ArtItem["section"], date: string, items: ArtItem[], yesterday?: string | null): ArtItem | null {
  const list = items.filter((i) => i.section === section).sort((a, b) => a.id.localeCompare(b.id));
  const n = list.length;
  if (n === 0) return null;
  const start = ((dayNumber(date) % n) + n) % n;
  if (n === 1) return list[0];
  const prev = yesterday === undefined ? list[(((dayNumber(date) - 1) % n) + n) % n] : (list.find((i) => i.id === yesterday) ?? null);
  for (let k = 0; k < n; k++) {
    const pick = list[(start + k) % n];
    if (!prev) return pick;
    if (pick.id === prev.id) continue;
    if (pick.group && prev.group && pick.group === prev.group && k < n - 1) continue;
    return pick;
  }
  return list[start];
}

/**
 * The Foods tab's header picture for a calendar day: the built-in strawberries take one turn in the rotation and each
 * 02_FOODS picture takes one, in id order — so with a single library picture the two simply alternate day by day.
 * Returns null on a strawberry day.
 */
export function foodsHeaderFor(date: string, items: ArtItem[]): ArtItem | null {
  const list = items.filter((i) => i.section === "foods").sort((a, b) => a.id.localeCompare(b.id));
  const slots = list.length + 1;
  const turn = ((dayNumber(date) % slots) + slots) % slots;
  return turn === slots - 1 ? null : list[turn];
}
