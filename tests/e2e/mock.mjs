// Mock of USDA FDC endpoints for local end-to-end testing (sandbox can't reach api.nal.usda.gov).
import http from "node:http";

const chicken = {
  fdcId: 171077, dataType: "SR Legacy", description: "Chicken, broilers or fryers, breast, meat only, raw",
  foodNutrients: [
    { nutrient: { id: 1003, number: "203", unitName: "g" }, amount: 22.5 },
    { nutrient: { id: 1004, number: "204", unitName: "g" }, amount: 2.62 },
    { nutrient: { id: 1005, number: "205", unitName: "g" }, amount: 0 },
    { nutrient: { id: 1008, number: "208", unitName: "kcal" }, amount: 120 },
    { nutrient: { id: 1093, number: "307", unitName: "mg" }, amount: 45 },
  ],
  foodPortions: [{ amount: 1, modifier: "breast, bone and skin removed", gramWeight: 174, measureUnit: { name: "undetermined" }, sequenceNumber: 1 }],
};
const branded = {
  fdcId: 2345678, dataType: "Branded", description: "PRO YOGURT, VANILLA", brandName: "OIKOS", brandOwner: "Danone US, LLC",
  servingSize: 170, servingSizeUnit: "GRM", householdServingFullText: "3/4 cup",
  foodNutrients: [
    { nutrientId: 1003, unitName: "G", value: 11.8 }, { nutrientId: 1004, unitName: "G", value: 1.18 },
    { nutrientId: 1005, unitName: "G", value: 5.29 }, { nutrientId: 1008, unitName: "KCAL", value: 82 },
  ],
};
const oil = {
  fdcId: 2151571, dataType: "Branded", description: "EXTRA VIRGIN OLIVE OIL, EXTRA VIRGIN", brandOwner: "Test Foods",
  servingSize: 15, servingSizeUnit: "ml", householdServingFullText: "1 Tbsp",
  foodNutrients: [
    { nutrientId: 1003, unitName: "G", value: 0 }, { nutrientId: 1004, unitName: "G", value: 93.33 },
    { nutrientId: 1005, unitName: "G", value: 0 }, { nutrientId: 1008, unitName: "KCAL", value: 800 },
  ],
  labelNutrients: { calories: { value: 120 }, fat: { value: 14 }, protein: { value: 0 }, carbohydrates: { value: 0 } },
};
const salmon = {
  fdcId: 175167, dataType: "SR Legacy", description: "Fish, salmon, Atlantic, farmed, raw",
  foodNutrients: [
    { nutrientId: 1003, unitName: "G", value: 20.4 }, { nutrientId: 1004, unitName: "G", value: 13.4 },
    { nutrientId: 1005, unitName: "G", value: 0 }, { nutrientId: 1008, unitName: "KCAL", value: 208 },
  ],
};
const toSearch = (f) => ({
  ...f,
  foodNutrients: f.foodNutrients.map((n) => n.nutrient ? { nutrientId: n.nutrient.id, nutrientNumber: n.nutrient.number, unitName: n.nutrient.unitName.toUpperCase(), value: n.amount } : n),
});

http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    res.setHeader("Content-Type", "application/json");
    if (req.url.startsWith("/foods/search")) {
      const b = JSON.parse(body || "{}");
      const isOil = /oil/i.test(b.query || "");
      const isSalmon = /salmon/i.test(b.query || "");
      const foods = isSalmon ? (b.dataType?.includes("Branded") ? [] : [toSearch(salmon), toSearch(chicken)]) : b.dataType?.includes("Branded") ? [toSearch(isOil ? oil : branded)] : isOil ? [] : [toSearch(chicken)];
      return res.end(JSON.stringify({ totalHits: foods.length, foods }));
    }
    const m = req.url.match(/^\/food\/(\d+)/);
    if (m) {
      const f = [chicken, branded, oil, salmon].find((x) => String(x.fdcId) === m[1]);
      if (!f) { res.statusCode = 404; return res.end("{}"); }
      return res.end(JSON.stringify(f));
    }
    res.statusCode = 404; res.end("{}");
  });
}).listen(4010, () => console.log("mock on 4010"));
