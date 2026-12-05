# zyphcalc — Handoff

**What it is:** zyphcalc is a calorie and macro tracker built around weighing food. It searches the full USDA database, supports custom foods, meal-prep batches and recipes, and tracks weight trends and a real maintenance-calorie estimate. Today it is a single-user personal app. The structure is set up to become a multi-user web + iOS subscription product later.

| | |
|---|---|
| Live app | https://zyphcalc-i7dl.vercel.app |
| Repo | https://github.com/shep4/zyphcalc (branch `main`; every push auto-deploys) |
| Hosting | Vercel, team **zyph**, project **zyphcalc-i7dl** |
| Cloud storage | Upstash Redis **zyphcalc-db** (free tier: 500k commands/month, 256 MB), connected through Vercel Storage |
| Food data | USDA FoodData Central API (public domain) |
| Deeper design notes | `ARCHITECTURE.md` |

---

## 1. Stack

- **Next.js 16** (App Router) + **React 19** + **TypeScript 5**. No CSS framework; the design system is hand-written in `app/globals.css`.
- **lucide-react** for icons; **@zxing/browser** + **@zxing/library** for barcode scanning.
- Runs as a web app and an iPhone home-screen app (manifest + icons included).
- Tests use Node's built-in test runner for unit tests and Playwright-core with system Chrome for end-to-end tests.

## 2. Environment variables (set in Vercel → Project → Settings → Environment Variables)

| Name | Purpose | Notes |
|---|---|---|
| `FDC_API_KEY` | USDA FoodData Central key | Free at fdc.nal.usda.gov/api-key-signup. Without it the app falls back to `DEMO_KEY`, which runs out quickly. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | Upstash Redis REST access | Added automatically by the Vercel ↔ Upstash connection. `UPSTASH_REDIS_REST_URL` / `_TOKEN` also work. Without them, cloud sync and photos return HTTP 501 and the app runs device-only. |
| `NEXT_PUBLIC_API_BASE` | (optional) absolute backend URL | Only for a packaged iOS app (Capacitor). Leave unset on the web. |
| `FDC_BASE_URL` | (tests only) points the USDA proxy at a mock | Never set in production. |

No secrets are committed to the repo. The USDA key, Redis token and users' sync codes live only in Vercel and on the user's device.

## 3. Repository layout

```
app/
  layout.tsx, page.tsx, manifest.ts, globals.css   shell, PWA manifest, design system
  api/search/route.ts        USDA search proxy (whole foods first, then branded; barcode → branded)
  api/food/[id]/route.ts     USDA food detail → normalized food
  api/sync/route.ts          cloud copy: merge, restore points, delete; schema guard
  api/avatar/route.ts        profile photo upload/remove (owner-keyed)
  api/avatar/[id]/route.ts   serve profile photo by public random id
lib/core/      PURE logic, no React/Next/browser (reusable on server and in an iOS wrapper)
  types.ts       data model, schema v2
  nutrition.ts   all calorie/macro math, amounts→grams, batches, targets, maintenance estimate, dates
  insights.ts    batch remaining, reports, streaks, achievements, weight stats, raw/cooked, history
  merge.ts       schema migration (normalizeData), conflict-free merge, safe restore
  fdc.ts         USDA response → zyphcalc food
  units.ts       lb/kg, oz/ml display conversion
lib/data/      where data lives (screens never touch storage directly)
  api.ts         backend URL + schema header
  localStore.ts  device storage, daily device snapshots, unreadable-data parking
  cloud.ts       sync client (sync code today → account later)
  avatar.ts      photo crop/resize, local copy, upload
  store.tsx      React state, actions, persistence, sync scheduling
lib/server/    server-only
  usda.ts        USDA API calls (key stays server-side)
  redis.ts       Upstash REST client, ownerKey(), avatar keys
components/    screens
  App.tsx (shell, nav, header, status, day rollover) · Onboarding.tsx · Today.tsx (Log) · Reports.tsx
  Foods.tsx (+ batch/recipe builder, history) · FoodPicker.tsx · AddFlow.tsx · AmountEditor.tsx
  CustomFoodForm.tsx · BarcodeScanner.tsx · Weight.tsx · Settings.tsx (Targets) · Avatar.tsx · ui.tsx
tests/         unit tests (*.test.ts) + tests/e2e (browser QA scripts and mocks)
ARCHITECTURE.md · HANDOFF.md · README.md
```

## 4. Data model (schema v2, `lib/core/types.ts`)

There is one document per user:
- `profile`: name, units (lb/kg, oz/ml), onboarded flag, `avatarId`.
- `settings`: targets for kcal, protein, fat, carbs (or `null` for auto), fiber and water, plus goal weight and starting weight.
- `entries`: log entries. Each holds a snapshot of the food's nutrition, the amount, the resolved grams and the computed macros.
- `customFoods`: custom foods, meal-prep batches (`kind: "prep"`) and recipes (`kind: "recipe"`).
- `weights`, `water` (one per day), `favorites` (a food plus its usual amount).
- `deleted`: tombstones (deletion markers).

Rules that keep data safe:
- **Canonical units** are lb, fl oz and grams. Display conversion happens only at the edges.
- **Every record carries `updatedAt`.** Deletions are tombstones (`e:` `f:` `w:` `fav:` `water:`), kept 180 days. Merges keep the newest version of each item and never resurrect deleted items.
- **Entries embed the food snapshot.** Editing or deleting a custom food never rewrites past days.
- **`source` / `externalId`** fields exist on entries, weigh-ins and water for future Apple Health and CSV imports.
- **Migration:** `normalizeData()` is the only way data enters the app (device storage, cloud, backup import). It upgrades v1 → v2. When it does, it writes the targets that v1 users were actually seeing (2,450 / 210 / 70) into their data, so the generic defaults for new users (2,000 / 150 / 65) never change an existing user's targets.

## 5. Calculations (`lib/core/nutrition.ts`, `insights.ts`)

All math is done at full precision; values are rounded only for display.

- **Amount → macros:** grams × USDA per-100 g ÷ 100. Ounces, household portions ("1 cup = 245 g") and servings are converted to grams first. Label foods without a gram weight can only be logged by the serving. Decimal input accepts `147,5` or `147.5`.
- **USDA quirks handled:** missing kcal falls back to Atwater (2047/2048), then kJ ÷ 4.184, then 4/4/9 from macros. Slightly negative "carbs by difference" values are clamped to 0. "RACC" portions are relabeled. Branded serving sizes are taken from the label (ml treated as ≈ g). Branded barcodes are looked up as GTIN-14 first (verified against live USDA data).
- **Raw vs cooked:** detected from the food name ("from raw" still counts as cooked) and shown as a tag with a weigh-before/after-cooking hint.
- **Meal-prep batch:** totals are the sum of the ingredients. Per container = total ÷ containers. Per gram = total ÷ cooked weight. A portion = grams × per gram. **Remaining** = cooked weight − grams logged from the batch since `madeAt`; serving-logged portions convert at one container each. It never goes below 0, and "Made a fresh batch" resets it.
- **Targets:** carbs left blank are auto-filled as (kcal − 4·protein − 9·fat) ÷ 4.
- **Maintenance estimate:** over the last 28 complete days, maintenance = average logged kcal − (least-squares weight slope × 3,500 kcal/lb). It requires ≥ 14 logged days, ≥ 8 weigh-ins and a weigh-in span of ≥ 14 days. It is labeled **preliminary** until there are 21+ days and **solid** after. Days under 1,200 kcal are flagged as possibly incomplete.
- **Weight:** a 7-day trailing average is the trend. Weekly rate = change in the 7-day average vs ~7 days earlier. Goal progress = (start − current) ÷ (start − goal), which works for both losing and gaining.
- **Reports and streaks:** averages count logged days only. "On target" means within ±10% of the calorie target. The streak counts consecutive logged days ending today (or yesterday if today isn't logged yet).

## 6. Features by screen

**Log**
- Date navigation with a date picker and a "Today" jump.
- Calorie ring, plus calories left / eaten / target.
- Protein, carbs and fat bars; fiber against its target; sugar; sodium.
- Day progress across 4 meals.
- Water card with +8/+16 oz (or +250/+500 ml).
- Quick add: search, scan, favorites and recent foods. One tap logs to the selected meal, with undo.
- 7-day card that opens the report (week / 30 days) and the streak.
- Meal cards with entries, "Add food", and "Copy previous day" (hidden once already copied).
- Tap an entry to edit, delete (with undo), move to another meal, or log it again today.
- If the app is left open past midnight, it switches to the new day automatically.

**Add food**
- Tabs: USDA search (All / Whole foods / Branded, cached, raw/cooked tags, barcode scan), Recent, Saved (favorites + my foods), Custom.
- Custom has two modes: from a label (per serving or per 100 g, then log by weight) and "just totals" for eating out.
- The amount editor offers grams / oz / servings / portions, quick chips, a live macro preview and a ☆ favorite toggle.

**Foods**
- Scan barcode, Favorites (edit the usual amount), History (every food logged; log again).
- Meal-prep batch / Recipe builder: ingredients, containers or servings, cooked weight, per-container / per-100 g / per-gram numbers, remaining amount, "Weigh a portion" with one-tap logging, and "fresh batch" reset.
- Custom food form with a 4/4/9 calorie check.
- List filters: All / Meal prep / Recipes / Custom / Favorites.

**Weight**
- 7-day trend, weekly rate with an arrow, start / change / goal, and progress toward the goal.
- Interactive chart (1W / 1M / 3M / All) with a tap-to-read tooltip, daily dots plus the trend line, and the goal line (or a goal label when the goal is far off).
- Morning weigh-in entry.
- Maintenance estimate card showing confidence and progress toward the data requirements.
- History with delete (and undo).

**Targets**
- Profile with a large photo (upload, change, remove), name and units.
- Targets: kcal, protein, fat, carbs (auto), fiber, water, goal weight and starting weight, with a macro split bar.
- Streak and milestones.
- Cloud backup & sync: status, sync code, sync now, restore points.
- Your data: JSON backup, CSV of the food log and weights, import (merges), device snapshots, and delete all data (requires typing DELETE).
- Privacy note.

**First run:** set up a new profile (name, units, starting targets, goal), or enter a sync code to restore from another device.

**Header:** sync status dot (Saved / Syncing / Synced / Saved · offline / Not saving / Update app) and the profile photo, which links to Targets. A red banner appears if saving fails.

## 7. Sync, backup, photos

- **Device storage:** saved after every change. Each save is first merged with what's already stored, so two open tabs can't overwrite each other. Storage that can't be read is moved aside under a separate key, never overwritten. The app keeps one snapshot per day for the last 3 days.
- **Cloud (sync code `zc-…`, 24 characters):**
  - The server merges on every sync and keeps one restore point per day with changes, for 14 days.
  - Restoring only brings back missing items; it never overwrites newer edits.
  - Builds older than the current schema get HTTP 426 and are told to reopen the app.
  - Sync runs about 1.5 s after a change, when the app is opened, and every 2 minutes while it's visible.
- **Profile photo:**
  - The photo is center-cropped to 512 × 512 JPEG on the device (about 10–120 KB).
  - It is stored in Redis under a random 32-hex public id and served by `/api/avatar/<id>` with immutable caching. The user's own key records which id is theirs.
  - Changing the photo deletes the old one; removing it deletes both keys.
  - A photo picked before sync is turned on is kept on the device and uploads on the next successful sync.
- **Delete all data:** removes the cloud copy, restore points and photo, then every `zyphcalc:*` key on the device.
- **Redis keys:**
  - `zyphcalc:<sha256(code)>` — the user's data
  - `…:bak:<YYYY-MM-DD>` — restore points
  - `…:avatar` — the user's current photo id
  - `zyphcalc:avatar:<id>` — the photo itself

## 8. API endpoints

| Method / path | Body | Returns |
|---|---|---|
| `GET /api/search?q=&type=all\|generic\|branded&page=` | – | `{hits, total, demoKey}` |
| `GET /api/food/:fdcId` | – | `{food}` (normalized) |
| `POST /api/sync` *(header `X-Zyphcalc-Schema: 2`)* | `{code, data}` | merged `{data}` |
| ″ | `{code, action:"points"}` | `{points:[YYYY-MM-DD…]}` |
| ″ | `{code, action:"restore", day}` | `{data}` |
| ″ | `{code, action:"delete"}` | `{deleted:true}` |
| `POST /api/avatar` *(schema header)* | `{code, image: dataURL}` or `{code, remove:true}` | `{id}` |
| `GET /api/avatar/:id` | – | image bytes |

## 9. Testing

- `npm test` runs **40 unit tests**: USDA parsing, every calculation (including batch math, rounding and decimals), merge, migration, restore and units.
- `tests/e2e/qa.mjs` runs **39 browser checks**:
  - v1 migration and onboarding
  - search, decimal grams, raw tags, favorites, quick add with undo, water, custom foods
  - batch math, remaining amounts, portions, recipes, history, targets
  - weight chart, maintenance, reports, date navigation
  - two-device sync, cloud restore, CSV export, delete all
  - desktop two-column layout, and no sideways scrolling on a 360 px phone
- `tests/e2e/photo.mjs` runs **17 photo checks**, including cross-device display, replacement, deletion and rejecting bad uploads.
- `tests/e2e/scan.mjs` tests **camera barcode scanning** with a simulated camera showing a generated UPC.
- To run the e2e tests: start `tests/e2e/mock.mjs` (USDA, port 4010) and `tests/e2e/redis-mock.mjs` (port 4020). Build, then run `FDC_BASE_URL=http://127.0.0.1:4010 UPSTASH_REDIS_REST_URL=http://127.0.0.1:4020 UPSTASH_REDIS_REST_TOKEN=testtoken PORT=3311 npx next start` and `node tests/e2e/qa.mjs`. The scripts expect `playwright-core` and Chrome at `/usr/bin/google-chrome`.
- Also verified live: USDA key active, sync, restore points, cloud delete, the old-build 426 block, and a barcode lookup.

## 10. Deploy and operations

- **Deploy:** push to `main` and Vercel builds automatically (about 40 s). The USDA key and Redis variables apply to new deployments only; after changing them, redeploy from Deployments → ⋯ → Redeploy.
- **"Not saving" banner:** usually iPhone Private Browsing or full storage.
- **Different data on phone vs. desktop:** each web address and the home-screen app keep separate device storage; sync shares one log between them.
- **"Update app":** a cached old build. Fully close the app and reopen it.
- **Search errors / rate limit:** check that `FDC_API_KEY` is set (the API returns `demoKey:false` when it is).
- **Usage:** about 3k Redis commands a month for one user at typical use; the free tier is 500k.

## 11. Known limitations / not built

- **No accounts yet.** Identity is the sync code (anyone with the code can read that log). This is by design for the single-user phase.
- **Food photo recognition:** not built. It needs an AI vision API key (paid per photo). Any estimate must be labeled and confirmed by the user.
- **Meal reminders and goal-weight notifications:** not built. They need a push server (web push works only for the installed home-screen app on iPhone). Goal progress is shown in the app instead.
- **Apple Health:** needs the native iOS wrapper plus a HealthKit plugin. The data model already maps to HealthKit (see ARCHITECTURE.md).
- **Barcode coverage** is limited to USDA's branded database. If a product isn't found, the app offers to add it from the label.
- **Device testing:** the scanner and popups were verified in Chrome's iPhone emulation and with a simulated camera, not yet on a physical iPhone.

## 11b. 2.1 polish pass (Dec 4, 2026)

- **Weight vs volume.** Foods whose label is by volume (`basis: "ml"`, e.g. oil "1 Tbsp (15 ml)", milk "1 cup (240 ml)") are logged exactly by serving, ml or fl oz. Grams for those foods are only ever an estimate: a food-specific density is applied (`densityFor()` in `lib/core/nutrition.ts`, e.g. oil 0.92, milk 1.03, honey 1.42 g/ml), the editor shows the assumption, and the log entry is marked "estimate". Before this, 100 g of a per-ml food was treated as 100 ml.
- **Branded labels.** When USDA provides the Nutrition Facts panel (`labelNutrients`), one serving equals the printed label exactly, and per-100 values are derived from it so grams and servings agree.
- **Calories vs macros.** The app always uses the stated calories. When macros (4/4/9) differ by more than 20%, the editor says so and why (alcohol, fiber, sugar alcohols, rounding).
- **Reports.** Week-over-week comparison (calories, protein, carbs, fat), on-target count, weight change vs the previous week's average, a 4-week table. Today's in-progress day is shown striped and left out of averages.
- **Logging.** Add sheet opens on favorites + recents with a one-tap + (sheet stays open for several adds); typing shows your own matching foods above USDA results; Raw / Cooked filter; unit chips and a stepper; "Repeat a meal" lists distinct past versions of that meal.
- **Offline + updates.** `public/sw.js` caches the page and build assets (page is network-first, `/api/*` never cached). The app opens and logs offline; sync resumes on reconnect. `/api/version` + `NEXT_PUBLIC_BUILD_ID` drive a "new version is ready — Refresh" banner.
- **Security.** Security headers in `next.config.ts` (camera allowed for self only); sync code hidden by default; at most 20 new sync codes per network per day and 30 photo changes per profile per day; photos require an existing cloud copy.
- **Restore.** The welcome screen has "Restore from a backup file" next to "enter sync code".
- **Tests.** 54 unit tests; e2e: `qa.mjs` (41), `polish.mjs` (26), `photo.mjs` (17), `scan.mjs`; `shots.mjs` captures every screen.

## 11c. 2.2 refinement pass (Dec 4, 2026)

No new data, schema or services — presentation, phone fit and verification only.

- **Log.** `components/Dial.tsx`: `CalorieDial` (calories as the thick ring with a head marker, quarter marks and a second amber/red lap when over; protein / carbs / fat as outer rings; tap the centre to switch Remaining ↔ Eaten) and `useTween` / `CountUp` (requestAnimationFrame easing, off when the system asks for reduced motion). Macro tiles show value / target, a bar with percent, and "g left / Goal hit / g over". "Calories by meal" bar replaces the old 4-segment day progress.
- **Foods.** One hub: search + scan bar, three create tiles (meal prep / recipe / custom food), filter chips with counts, then sections — Meal prep (container pips, kcal each), Favorites, Recipes, Custom foods, Recently logged. Every row has a + that opens `LogSheet` (log to today, pick the meal). First-run shows a 3-step guide; each empty filter has its own explanation and action.
- **Weight.** Order on phones: summary → weigh-in → trend → by week → maintenance → history. Chart always renders (0 and 1 weigh-in states), round axis ticks, date ticks, raw weigh-ins as a faint line, 7-day average as the bold line, high/low labels, goal as a dashed line (pinned to the edge with an arrow when it is off-scale). Range stats (change / low / high / weigh-ins). Goal track with a projected date at the current weekly rate. History grouped by month with change vs the previous weigh-in; first 10 rows, "Show all".
- **Targets.** Same card, four labelled sections (Calories, Macros, Daily extras, Weight goal). Donut for the macro split with grams, kcal and % per macro; calories compared with estimated maintenance when one exists; protein per unit of body weight; "unsaved changes" tag. Streak card: last-7-days row + collapsible milestones.
- **Phone fit.** Launch screens in `public/splash/` (11 iPhone sizes, wired in `app/layout.tsx`), `apple-mobile-web-app-capable` meta, nav lowered slightly into the home-indicator area with a fade behind it (`.nav-scrim`), landscape side insets, 44px icon buttons / 36–40px small controls, `touch-action: manipulation`, no sticky hover on touch, layout rules for 320–370px screens.
- **Recovery.** The welcome screen offers "Recover it" when a daily on-device snapshot exists (e.g. the main copy was unreadable). A deliberate "delete everything" removes snapshots too, so nothing is offered afterwards.
- **Search order.** `rankHits()` in `lib/core/fdc.ts` re-orders each page of whole-food results so the plain food leads ("oats" → "Oats, raw", not "Oat milk"); values are untouched. The All view now asks USDA for 25 whole foods + 15 branded per page.
- **Tests.** 57 unit; e2e: `qa.mjs` (41), `polish.mjs` (26), `photo.mjs` (17), `verify.mjs` (36: meal-prep maths by hand, edit/delete, weight history, persistence, what leaves the device, backup, recovery), `mobile.mjs` (100: four iPhone sizes with simulated safe areas), `scan.mjs`. `shots.mjs` takes `SEED=full|few|empty`, `DEVICES=phone,small,desktop`.

## 11d. 2.3 "midnight" visual pass (Dec 4, 2026)

Appearance only — no data, schema, calculation or navigation changes.

- **Tokens.** The "2.3 midnight" block at the end of `app/globals.css` redefines the `:root` colours (navy surfaces, cyan/blue/violet accents, `--edge` gradient for card borders, `--shadow` with an outer glow). The ambient background is on `<html>`; `<body>` is transparent so photo layers with `z-index: -1` sit between the background and the content.
- **Photography.** `public/art/{bowl,berries,dumbbell,target}.webp` (about 590 px wide each — replace with larger files of the same name for sharper results; no code change). `.dash-art` places the bowl so its centre is under the dial at any width; `.page-art` (rendered in `App.tsx` for Foods / Weight / Targets) sits behind the header. All four are in the service worker's cache list.
- **Log.** `.dash` wrapper (no card chrome): dial on the photo with a dark centre disc (`Dial.tsx` geometry), macro tiles with a 10-step meter (each step = 10% of target), "Calories by meal" bar measured against the day's target, meals table + fibre/sugar/sodium in one card.
- **Weight.** `HeroSpark` under the 7-day average.
- **Not built yet.** Photo thumbnails on food rows (planned: only where the user adds one, stored like the profile photo).

## 11e. AI assistant, "Say it or snap it", lookups (Dec 4, 2026)

- **Bring your own key.** `lib/data/ai.ts`. The Claude API key is stored under `zyphcalc:ai` in this device's storage only — not in the synced document, not in backups — and requests go from the browser straight to `https://api.anthropic.com/v1/messages` (header `anthropic-dangerous-direct-browser-access: true`); the zyphcalc server never sees the key, the words or the photo. `provider` is stored so other providers can be added. Models offered: `claude-sonnet-5-5` (default), `claude-haiku-5-5`, `claude-opus-5-5`. `NEXT_PUBLIC_AI_BASE` overrides the API host (tests only).
- **Settings.** Targets → "AI assistant": paste key → saved + test request; masked display; model picker; remove key; "How do I get a key?" steps.
- **Say it or snap it** (`components/QuickLog.tsx`, first tile in Quick add). Words (typed, or dictated with the keyboard microphone) and/or one photo → list of foods → **review screen** → confirm. Nothing is logged before the confirm tap.
  - Without a key: `parseMealText()` in `lib/core/mealtext.ts` (pure, unit-tested) understands "498 grams of beef tenderloin, 200 g rice…", g / kg / oz / lb, and splits ("divide by 2", "with my girlfriend", "half").
  - With a key: `analyzeMeal()` asks Claude for items only — name, a USDA search phrase, total grams, where the weight came from (`stated` / `scale` / `label` / `estimated` / `missing`), raw/cooked, split. Claude does **not** supply calories; each item is matched to the user's own foods first, then USDA whole foods (`rankHits`), and priced from that entry. Only when USDA has no match is Claude's optional per-100 g figure used, labelled "AI estimate" and saved with an `est` note.
  - Review: per-item match (changeable), weight (editable; estimated weights are amber), share (All / ½ / ⅓ / ¼), meal, totals, remove item. If Claude can't be reached or rejects the key, the words are parsed locally and the reason is shown.
  - Photos are downsized to 1280 px JPEG on the device before sending.
- **Custom food lookup.** `MacroLookup` in `CustomFoodForm.tsx`: "Don't know the macros?" searches USDA for the typed name and fills per-100 g values.
- **Water.** Steps +4 / +8 / +16 oz (+125 / +250 / +500 ml) and a custom-amount sheet.
- **Tests.** 63 unit; e2e adds `ai.mjs` (35 checks) with `ai-mock.mjs` standing in for the Claude API on port 4030. The real Claude API has not been exercised by the tests.

## 11f. Search flow (Dec 4, 2026)

- `AddFlow` keeps `FoodPicker` mounted (hidden) while the amount is chosen, and the Search tab stays mounted behind the other tabs, so the typed search, filters and scroll position survive. On the amount step both the X and the back arrow return to the results; X on the results closes the flow (`Sheet` takes a `closeLabel`).
- "All" results are sectioned: 5 whole foods (expandable to the 25 fetched), then up to 20 branded products. Branded rows show one labelled serving and its calories. Branded results are re-ranked with `rankHits` too (brand words count as matched).
- "Can't find the exact one?" card: Scan barcode / Enter label (opens Custom with the typed name filled in).
- Tests note: because the search panel stays in the DOM, sheet row selectors in the e2e suites use `visible=true`.


## 11g. Image library (Dec 5, 2026)

Source pictures live in `art-src/` (originals, untouched) with `art-src/manifest.csv`; `npm run art` (`scripts/art.mjs`,
uses the `sharp` that Next already installs) writes web copies to `public/art/lib/` and the index `lib/data/art.json`.
All three are committed; the deploy does not process images. `art-src/README.md` explains how to add a batch.

- **Folders decide use.** `01_TODAY/` = Log-screen background, one per calendar day (`todayArtFor`: stable date → picture
  walk in id order, never yesterday's picture or its `rotation_group`; today's choice is kept in `zyphcalc:art` on the
  device). `02_FOODS/` = thumbnails on food rows (Foods tab, picker lists, USDA results) and the Foods header picture
  (`foodsHeaderFor`: each library picture takes a day, then the built-in strawberries take one — with one picture
  the two alternate daily).
- **Matching rule** (`lib/core/art.ts → foodArtFor`): a food gets a picture only if its name contains the picture's
  first tag, or two or more of its tags. One loose tag never matches. Recipes/batches are matched on ingredient names too.
- **Fallbacks.** No picture for a food → the row's normal icon. File fails to load → icon / built-in berries / built-in
  bowl. `01_TODAY` empty → built-in bowl (the case today: batch 01 held one Foods image and no Today images).
- Pictures are not user data: nothing is stored in the synced document, so no schema change.
- The service worker now serves everything under `/art/` cache-first (cached on first use, available offline).
- **Scale limit:** originals are ~3 MB. This layout is for a curated set (tens to low hundreds). Thousands of images
  need object storage + a CDN and a manifest fetched at run time instead of bundled — not built, needs a decision.
- Tests: `tests/art.test.ts` (4), `tests/e2e/art.mjs` (16).

## 12. Roadmap (when going public)

1. **Accounts:** add auth (Sign in with Apple on iOS) and swap `ownerKey()` to the user id. The existing user claims their data by signing in from a synced device.
2. **Database:** Postgres with `user_id` on every row and row-level security. Sync sends changes since a cursor, using the same `updatedAt` + tombstone rules. Dual-write, compare counts, keep a rollback path. Profile photos move to object storage (Vercel Blob or S3).
3. **Privacy and compliance:** consent screen, privacy policy, in-app account deletion (Apple guideline 5.1.1(v)), and FTC Health Breach Notification Rule obligations. No ad or analytics sharing of health data.
4. **iOS app:** Capacitor wrapper, `NEXT_PUBLIC_API_BASE`, HealthKit, App Store subscriptions; Stripe on the web.
5. **Community (proposed, not built):** opt-in leaderboards on consistency (streaks, logging days) rather than body weight; a forum before real-time chat. Both need accounts, public display names and moderation (report / block / filter). See the latest proposal in chat.

## 13. Change log

| Commit | Summary |
|---|---|
| `d7d84d9` | v1: USDA search, logging by grams/servings, custom foods, batches, weight, maintenance |
| `3986734` | Live USDA data quirks handled |
| `fd92bd6` | Custom foods logged by weight from the Add flow; sheets stay above the iPhone keyboard |
| `0b4d543` | Merge-safe saving, multi-tab safety, midnight rollover, corrupt-data guard, cloud sync |
| `3095472` | Upstash storage connected |
| `0bd3fff` | Home-screen app clears the iPhone status bar |
| `0ee8606` | **2.0**: redesign + multi-user-ready architecture (schema v2, layers, profile, reports, favorites, barcode, restore points, delete) |
| `72707da` | Barcode lookup uses GTIN-14 first (verified live) |
| `4a526a0` | Profile photos stored server-side; larger avatar |
