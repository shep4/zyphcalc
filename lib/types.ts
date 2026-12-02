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
  per100g?: Macros;
  perServing?: Macros;
  servingLabel?: string; // e.g. "2/3 cup", "1 container"
  servingGrams?: number; // grams in one serving, if known
  portions: Portion[]; // household measures from USDA, each with a gram weight
  ingredients?: BatchIngredient[]; // for batches
  containers?: number;
  cookedWeight?: number;
  updatedAt?: number;
};

export type BatchIngredient = {
  food: Food;
  amount: Amount;
  grams?: number;
  macros: Macros;
};

export type AmountMode = "g" | "oz" | "serving" | "portion";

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

export type LogEntry = {
  id: string;
  date: string; // YYYY-MM-DD local
  meal: Meal;
  food: Food;
  amount: Amount;
  grams?: number; // resolved grams when known
  macros: Macros;
  createdAt: number;
  updatedAt?: number;
};

export type WeighIn = { date: string; lb: number; updatedAt?: number };

export type Settings = {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number | null; // null = auto (fill remaining calories)
  updatedAt?: number;
};

export type AppData = {
  version: 1;
  entries: LogEntry[];
  customFoods: Food[];
  weights: WeighIn[];
  settings: Settings;
  /** Tombstones for deletions so they survive merges across tabs/devices: "e:<id>", "f:<id>", "w:<date>" → deletedAt */
  deleted: Record<string, number>;
};
