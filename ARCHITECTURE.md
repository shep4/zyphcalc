# zyphcalc architecture

zyphcalc is a single-user personal app today. It is structured so it can become a multi-user web +
iOS subscription product without rewriting the parts that matter (calculations, data model, sync rules).

## Layers

```
lib/core/    Pure TypeScript. No React, no Next, no browser APIs. Runs on web, server, or in an iOS wrapper.
  types.ts      Data model (schema v2). Canonical units: lb, fl oz, grams.
  nutrition.ts  All calorie/macro math, amounts → grams, batches, targets, maintenance estimate.
  insights.ts   Reports, streaks, achievements, weight stats, batch remaining, raw/cooked detection.
  merge.ts      Schema migration (normalizeData), conflict-free merge, safe restore.
  fdc.ts        USDA FoodData Central → zyphcalc food normalizer.
  units.ts      Display unit conversion (lb/kg, oz/ml).
lib/data/    Where data lives. Screens never touch storage directly.
  api.ts        Backend base URL (NEXT_PUBLIC_API_BASE for a packaged iOS app) + schema header.
  localStore.ts Device storage, daily device snapshots, unreadable-data parking.
  cloud.ts      Cloud sync client (sync code today → account later).
  store.tsx     React state, actions, persistence and sync scheduling.
lib/server/  Server-only code (USDA key never reaches the client).
app/api/     search, food (USDA proxy), sync (cloud copy + restore points + delete).
components/  Screens. Only call lib/core for math and the store for data.
tests/       node:test unit tests for core (calculations, merge, migration, units).
```

## Data model (schema v2)

One document per user: `profile`, `settings` (targets), `entries`, `customFoods` (custom foods,
meal-prep batches, recipes), `weights`, `water`, `favorites`, and `deleted` (tombstones).

- Every record carries `updatedAt`; deletions are tombstones (`e:<id>`, `f:<id>`, `w:<date>`, `fav:<id>`),
  so merges across tabs/devices/cloud never resurrect deleted items or drop new ones.
- Logged entries embed a snapshot of the food's nutrition, so editing or deleting a custom food never
  rewrites history.
- `source` / `externalId` on entries, weigh-ins and water exist for future Apple Health / CSV imports
  (dedupe on externalId).
- No personal values are hardcoded. `DEFAULT_SETTINGS` are generic; new profiles go through setup.
  Schema-1 data is migrated with the targets it was actually showing (`V1_IMPLICIT_SETTINGS`)
  written into the data, so changing defaults can never change an existing user's targets.

## Migration

`normalizeData()` is the only path in: device storage, cloud copies and backup imports all pass
through it, upgrading any older schema. The sync endpoint refuses writes from app builds older than
the current schema (HTTP 426) so a cached old build can't write data shaped by older rules.

## Sync and backup

- Device: saved after every change, merged with what's on disk first (multi-tab safe), one snapshot
  per day for the last 3 days.
- Cloud: server-side merge on every sync; a restore point per day with changes, kept 14 days.
  Restore only brings back missing items; it never overwrites newer edits.
- Export: full JSON backup and CSV (entries, weigh-ins). Import merges, never replaces.
- Delete: removes the cloud copy + restore points, then all zyphcalc data on the device.

## Path to multi-user (not built yet — by design)

1. **Accounts**: add auth (Sign in with Apple required on iOS if other social logins are offered).
   `ownerKey()` in `app/api/sync/route.ts` switches from sync-code hash to user id. Existing user
   claims their data by signing in once from a synced device.
2. **Database**: move from one JSON document per user (Redis) to Postgres with a `user_id` on every
   row and row-level security. Sync becomes "changes since cursor" using the same updatedAt +
   tombstone rules in `merge.ts`. Run dual-write, compare counts, keep a rollback path.
3. **Privacy**: consent screen + privacy policy before launch; in-app account deletion (Apple 5.1.1(v));
   FTC Health Breach Notification Rule applies to health apps like this; no ad/analytics sharing of
   health data.
4. **iOS**: wrap the web app with Capacitor; set `NEXT_PUBLIC_API_BASE`. HealthKit via a native plugin:
   weight → BodyMass; entries → DietaryEnergyConsumed / Protein / Carbohydrates / FatTotal / Fiber /
   Sugar / Sodium; water → DietaryWater.
5. **Scale**: USDA key rate limits and Upstash free tier are sized for one user; a public app needs a
   food-data cache and paid tiers. Subscriptions: Apple in-app purchase on iOS, Stripe on web.
