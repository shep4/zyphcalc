// Display units. Storage is always lb / fl oz / g; these convert at the edges only.
import type { Profile } from "./types";

export const LB_PER_KG = 2.2046226218;
export const ML_PER_OZ = 29.5735295625;

export function weightOut(lb: number, p: Pick<Profile, "weightUnit">): number {
  return p.weightUnit === "kg" ? lb / LB_PER_KG : lb;
}
export function weightIn(v: number, p: Pick<Profile, "weightUnit">): number {
  return p.weightUnit === "kg" ? v * LB_PER_KG : v;
}
export function waterOut(oz: number, p: Pick<Profile, "waterUnit">): number {
  return p.waterUnit === "ml" ? oz * ML_PER_OZ : oz;
}
export function waterIn(v: number, p: Pick<Profile, "waterUnit">): number {
  return p.waterUnit === "ml" ? v / ML_PER_OZ : v;
}
/** Quick-add water steps in the user's unit, expressed in oz for storage. */
export function waterSteps(p: Pick<Profile, "waterUnit">): { label: string; oz: number }[] {
  return p.waterUnit === "ml"
    ? [125, 250, 500].map((ml) => ({ label: `+${ml} ml`, oz: ml / ML_PER_OZ }))
    : [4, 8, 16].map((oz) => ({ label: `+${oz} oz`, oz }));
}
