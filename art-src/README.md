# zyphcalc image library — source files

Originals live here untouched. Nothing in this folder is served; `npm run art` makes the web-sized copies in
`public/art/lib/` and writes the index the app reads (`lib/data/art.json`).

## Folders decide where an image is used
| Folder | Used for | Shape that works best |
|---|---|---|
| `01_TODAY/` | Background behind the calorie dial on the Log screen, one per day | Portrait, about 1290 × 1600 or larger; subject in the middle, darker toward the top |
| `02_FOODS/` | Thumbnail on a food row (Foods tab, search results) when the food's name matches the image's tags | Any; the subject near the middle (thumbnails are cropped square) |

## Adding a batch
1. Drop the files into the matching folder (file names are free; keep them unique).
2. Add one line per file to `manifest.csv`:
   - `id` — unique and permanent (`TODAY_0001`, `FOODS_0002`, …)
   - `section` — `today` or `foods` (must match the folder)
   - `filename` — path relative to this folder
   - `alt` — one factual sentence
   - `tags` — `;`-separated, **main subject first** (`salmon;quinoa;broccoli`). A food row shows the image only when
     its name contains the first tag, or at least two of the tags — so a salmon bowl never appears on plain quinoa.
   - `focus_x`, `focus_y` — optional, 0–100: where the subject sits in the picture (default 50, 50)
   - `rotation_group` — optional: Today images in the same group are not shown on consecutive days
3. Run `npm run art`, then commit `art-src/`, `public/art/lib/` and `lib/data/art.json`.

## Size limits to keep in mind
Originals are about 3 MB each. Git hosting and the deploy both get slow and then fail as a repository grows into
gigabytes, so this folder is meant for a curated set (tens to a few hundred images), not thousands.
