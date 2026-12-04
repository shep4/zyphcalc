import { test } from "node:test";
import assert from "node:assert/strict";
import { waterIn, waterOut, weightIn, weightOut } from "../lib/core/units.ts";

test("unit round-trips are lossless", () => {
  const kg = { weightUnit: "kg" as const, waterUnit: "ml" as const };
  assert.ok(Math.abs(weightIn(weightOut(215.4, kg), kg) - 215.4) < 1e-9);
  assert.ok(Math.abs(weightOut(220.462, kg) - 100) < 1e-3);
  assert.ok(Math.abs(waterOut(8, kg) - 236.588) < 1e-3);
  assert.ok(Math.abs(waterIn(waterOut(100, kg), kg) - 100) < 1e-9);
  const lb = { weightUnit: "lb" as const, waterUnit: "oz" as const };
  assert.equal(weightOut(215.4, lb), 215.4);
});
