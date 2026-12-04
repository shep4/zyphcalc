export type Macros = {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodium: number; // mg
};

export type Portion = { label: string; grams: number };

export type FoodSource = "usda" | "custom" | "batch";

/** A food that can be logged. Either per100g (gram-based) or perServing (label-based) is set; often both. */
export type Food = {
  id: string; // "usda:12345" | "custom:abc" | "batch:abc"
  source: FoodSource;
  name: string;
  brand?: string;
  dataType?: string; // USDA data type
  /**
   * What "per100g" and "servingGrams" are measured in. "g" (default) = by weight.
   * "ml" = the label is by volume: per100g holds values per 100 ml and servingGrams is in ml.
   * Volume foods are logged exactly by ml / fl oz / serving; grams are only ever an estimate.
   */
  basis?: "g" | "ml";
  per100g?: Macros;
  perServing?: Macros;
  servingLabel?: string; // e.g. "2/3 cup", "1 container"
  servingGrams?: number; // grams in one serving, if known
  portions: Portion[]; // household measures from USDA, each with a gram weight
  ingredients?: BatchIngredient[]; // for batches
  containers?: number; // batches: number of containers / servings
  cookedWeight?: number; // batches: total cooked weight in grams
  kind?: "prep" | "recipe"; // batches: meal-prep batch or saved recipe
  madeAt?: number; // batches: when this batch was cooked (for "remaining" tracking)
  updatedAt?: number;
};

export type BatchIngredient = {
  food: Food;
  amount: Amount;
  grams?: number;
  ml?: number;
  est?: string;
  macros: Macros;
};

export type AmountMode = "g" | "oz" | "ml" | "floz" | "serving" | "portion";

export type Amount = {
  mode: AmountMode;
  qty: number;
  portionLabel?: string; // when mode === "portion"
};

export type Meal = "breakfast" | "lunch" | "dinner" | "snacks";
export const MEALS: Meal[] = ["breakfast", "lunch", "dinner", "snacks"];
export const MEAL_LABEL: Record<Meal, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snacks: "Snacks",
};

/** Where a record came from — lets future imports (Apple Health, CSV) dedupe against manual entries. */
export type RecordSource = "manual" | "healthkit" | "import";

export type LogEntry = {
  id: string;
  date: string; // YYYY-MM-DD local
  meal: Meal;
  food: Food;
  amount: Amount;
  grams?: number; // resolved grams when known
  ml?: number; // resolved millilitres for volume-based foods
  est?: string; // set when the amount involved an estimated conversion (explains the assumption)
  macros: Macros;
  createdAt: number;
  updatedAt?: number;
  source?: RecordSource;
  externalId?: string;
};

/** Canonical storage units are US (lb, fl oz, g); display converts per the profile's unit choice. */
export type WeighIn = { date: string; lb: number; updatedAt?: number; source?: RecordSource; externalId?: string };

/** A food pinned for one-tap logging, with the amount you usually have. */
export type Favorite = { id: string; food: Food; amount: Amount; meal?: Meal; updatedAt?: number };

/** Water for one day, in fluid ounces. */
export type WaterDay = { date: string; oz: number; updatedAt?: number; source?: RecordSource };

export type Profile = {
  name: string;
  weightUnit: "lb" | "kg";
  waterUnit: "oz" | "ml";
  onboarded: boolean;
  avatarId?: string | null; // public id of the profile photo stored server-side
  createdAt?: number;
  updatedAt?: number;
};

export type Settings = {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number | null; // null = auto (fill remaining calories)
  fiber?: number; // g
  water?: number; // fl oz
  goalWeight?: number | null; // lb
  startWeight?: number | null; // lb; null = first weigh-in
  updatedAt?: number;
};

export const SCHEMA_VERSION = 2;

export type AppData = {
  version: 2;
  profile: Profile;
  entries: LogEntry[];
  customFoods: Food[];
  weights: WeighIn[];
  settings: Settings;
  favorites: Favorite[];
  water: WaterDay[];
  /** Tombstones for deletions so they survive merges across tabs/devices: "e:<id>", "f:<id>", "w:<date>", "fav:<id>" → deletedAt */
  deleted: Record<string, number>;
};
