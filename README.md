# zyphcalc

zyphcalc is a calorie and macro tracker. It searches the full USDA FoodData Central database: Foundation, SR Legacy, Survey (FNDDS) and Branded foods. You can also enter foods by hand.

## How calories are calculated

- **Weighing (grams or oz):** calories = USDA per-100 g value × grams ÷ 100.
- **Servings and household measures:** USDA gives a gram weight for each one ("1 cup = 245 g", "3/4 cup (170 g)"). The app converts to grams first, then uses the weighing rule above.
- **Your own label foods:** enter the label values per serving, or per 100 g.
  - If you add the serving's weight in grams, you can log the food by weighing it.
  - Without the gram weight, you can only log whole servings.
  - If you leave calories blank, the app calculates them from the macros (4/4/9 kcal per gram of protein/carbs/fat).
- **Meal-prep batches:** add each raw ingredient by weight. The batch total is split across your number of containers. If you also enter the cooked total weight, you can weigh any portion and log it.
- **Real maintenance:** average logged calories − (weight trend × 3,500 kcal per lb). The weight trend uses a least-squares slope over the last 21 days. The estimate appears after 10 logged days and 6 weigh-ins.

All data stays in your browser's local storage. Use Export and Import on the Targets tab to back it up or move it to another device.

## Deploy on Vercel

1. Get a free USDA API key at https://fdc.nal.usda.gov/api-key-signup.
2. Import this repo into Vercel (it detects Next.js automatically).
3. In the Vercel project, go to Settings → Environment Variables and add `FDC_API_KEY` = your key. Then redeploy.

Without a key, the app falls back to USDA's shared `DEMO_KEY`, which runs out of requests quickly.

## Testing

- `npm test` — unit tests for all calculations, migration, merge/sync rules and units (`tests/*.test.ts`).
- `tests/e2e/qa.mjs` — full browser pass (Playwright) against a local build with mocked USDA (`mock.mjs`)
  and mocked Upstash (`redis-mock.mjs`): onboarding, v1 migration, logging, quick add, batches, recipes,
  weight, reports, two-device sync, restore points, export, delete, mobile + desktop layout.

See ARCHITECTURE.md for how the app is structured and the path to multi-user.

## Local development

```
npm install
FDC_API_KEY=yourkey npm run dev
npm test   # calorie math and USDA parsing tests
```
