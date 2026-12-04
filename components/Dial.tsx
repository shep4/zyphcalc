"use client";

import { useEffect, useRef, useState } from "react";
import { Check } from "lucide-react";
import { fmt } from "./ui";

const reducedMotion = () => typeof window !== "undefined" && !!window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Eases a number toward `target`, starting from 0 on first paint. Driven by requestAnimationFrame rather than CSS
 * transitions so the arc, its head marker and the centre number always move together (and identically in Safari).
 */
export function useTween(target: number, ms = 900, delay = 0): number {
  const [v, setV] = useState(0);
  const cur = useRef(0);
  useEffect(() => {
    if (!Number.isFinite(target)) return;
    if (reducedMotion()) {
      cur.current = target;
      setV(target);
      return;
    }
    const from = cur.current;
    const start = performance.now() + delay;
    let raf = 0;
    const step = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - start) / ms));
      const e = 1 - Math.pow(1 - t, 4);
      cur.current = from + (target - from) * e;
      setV(t >= 1 ? target : cur.current);
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms, delay]);
  return v;
}

/** A number that counts up/down to its value. */
export function CountUp({ value, digits = 0, ms = 700 }: { value: number; digits?: number; ms?: number }) {
  const v = useTween(value, ms);
  return <>{fmt(v, digits)}</>;
}

const S = 236; // viewBox
const R = S / 2;
const DISC_R = 80; // dark centre the numbers sit on (keeps them readable over the photo)
const CAL_R = 89.5;
const CAL_W = 13;
const MACRO_W = 4.2;
const MACRO_R = [115.5, 108.8, 102.1];

function dash(r: number, f: number) {
  const c = 2 * Math.PI * r;
  return { strokeDasharray: `${c} ${c}`, strokeDashoffset: c * (1 - Math.max(0, Math.min(1, f))) };
}

function MacroArc({ r, value, color, delay }: { r: number; value: number; color: string; delay: number }) {
  const f = useTween(value, 900, delay);
  const hit = value >= 1;
  return (
    <g>
      <circle cx={R} cy={R} r={r} fill="none" stroke="rgba(150,180,255,0.16)" strokeWidth={MACRO_W} />
      {f > 0.004 && <circle cx={R} cy={R} r={r} fill="none" stroke={color} strokeWidth={MACRO_W} strokeLinecap="round" opacity={hit ? 1 : 0.92} {...dash(r, f)} />}
    </g>
  );
}

export type DialMacro = { label: string; value: number; target: number; color: string };

/**
 * The day at a glance: calories as the thick ring (a second lap in amber/red when over), protein / carbs / fat as the
 * thin outer rings. Tap the centre to switch between what's left and what's eaten.
 */
export function CalorieDial({ eaten, target, macros }: { eaten: number; target: number; macros: DialMacro[] }) {
  const [mode, setMode] = useState<"left" | "eaten">("left");
  const tw = useTween(eaten, 950);
  const id = useRef(`cd${Math.random().toString(36).slice(2, 8)}`).current;

  const f = target > 0 ? tw / target : 0; // animated
  const real = target > 0 ? eaten / target : 0;
  const overBy = eaten - target;
  const state: "empty" | "under" | "on" | "over" | "far" = eaten <= 0 ? "empty" : real < 0.95 ? "under" : real <= 1.05 ? "on" : real <= 1.15 ? "over" : "far";
  const lap = Math.max(0, Math.min(1, f - 1)); // second lap
  const headF = f > 1 ? lap : Math.min(1, f);
  const a = headF * 2 * Math.PI;
  const hx = R + CAL_R * Math.cos(a);
  const hy = R + CAL_R * Math.sin(a);
  const pct = Math.round(real * 100);
  const hot = state === "over" ? "var(--amber)" : state === "far" ? "var(--red)" : undefined;

  const left = target - tw;
  const centre =
    mode === "left"
      ? { eyebrow: left < -0.5 ? "Over by" : "Remaining", value: Math.abs(left), sub: (<><b>{fmt(Math.round(tw))}</b> of {fmt(Math.round(target))} kcal</>) }
      : { eyebrow: "Eaten", value: tw, sub: overBy > 0.5 ? (<><b>{fmt(Math.round(overBy))}</b> over {fmt(Math.round(target))} kcal</>) : (<><b>{fmt(Math.round(Math.max(0, left)))}</b> left of {fmt(Math.round(target))} kcal</>) };

  return (
    <div className={`dial s-${state}`} style={{ ["--p" as string]: Math.min(1, real) }}>
      <svg viewBox={`0 0 ${S} ${S}`} aria-hidden>
        <defs>
          <linearGradient id={`${id}a`} gradientUnits="userSpaceOnUse" x1={R + CAL_R} y1={R} x2={R - CAL_R} y2={R}>
            <stop offset="0" stopColor="#22e3f2" />
            <stop offset="0.55" stopColor="#3b9bff" />
            <stop offset="1" stopColor="#9a6bff" />
          </linearGradient>
          <linearGradient id={`${id}o`} gradientUnits="userSpaceOnUse" x1={R + CAL_R} y1={R} x2={R - CAL_R} y2={R}>
            <stop offset="0" stopColor="#fbbf24" />
            <stop offset="1" stopColor="#f87171" />
          </linearGradient>
          <filter id={`${id}g`} x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="4.5" />
          </filter>
        </defs>
        <g transform={`rotate(-90 ${R} ${R})`}>
          {macros.map((m, i) => (
            <MacroArc key={m.label} r={MACRO_R[i]} value={m.target > 0 ? m.value / m.target : 0} color={m.color} delay={120 + i * 90} />
          ))}

          {/* dark centre disc + calorie track */}
          <circle cx={R} cy={R} r={DISC_R} fill="rgba(3,8,24,0.86)" stroke="rgba(120,170,255,0.22)" strokeWidth={1} />
          <circle cx={R} cy={R} r={CAL_R} fill="none" stroke="rgba(6,12,32,0.78)" strokeWidth={CAL_W} />
          <circle cx={R} cy={R} r={CAL_R} fill="none" stroke="rgba(130,170,255,0.13)" strokeWidth={CAL_W} />
          {/* soft glow under the progress arc */}
          {f > 0.01 && (
            <circle cx={R} cy={R} r={CAL_R} fill="none" stroke={f > 1 ? `url(#${id}o)` : `url(#${id}a)`} strokeWidth={CAL_W - 2} strokeLinecap="round" opacity={0.75} filter={`url(#${id}g)`} {...dash(CAL_R, f > 1 ? lap : f)} />
          )}
          {f > 0.004 && <circle cx={R} cy={R} r={CAL_R} fill="none" stroke={`url(#${id}a)`} strokeWidth={CAL_W} strokeLinecap="round" opacity={f > 1 ? 0.42 : 1} {...dash(CAL_R, Math.min(1, f))} />}
          {lap > 0.002 && (
            <>
              <circle cx={R} cy={R} r={CAL_R} fill="none" stroke="rgba(5,7,14,0.55)" strokeWidth={CAL_W + 5} strokeLinecap="round" {...dash(CAL_R, lap)} />
              <circle cx={R} cy={R} r={CAL_R} fill="none" stroke={`url(#${id}o)`} strokeWidth={CAL_W} strokeLinecap="round" {...dash(CAL_R, lap)} />
            </>
          )}
          {/* head marker */}
          {f > 0.012 && (
            <g>
              <circle cx={hx} cy={hy} r={CAL_W / 2 + 1.5} fill={lap > 0 ? "#f59e0b" : "#22d3ee"} opacity={0.55} />
              <circle cx={hx} cy={hy} r={CAL_W / 2 - 2.6} fill="#ffffff" />
            </g>
          )}
        </g>
      </svg>

      <button
        type="button"
        className="dial-centre"
        onClick={() => setMode(mode === "left" ? "eaten" : "left")}
        aria-label={`${Math.round(eaten)} of ${Math.round(target)} calories eaten, ${overBy > 0 ? `${Math.round(overBy)} over` : `${Math.round(target - eaten)} remaining`}. Tap to switch view.`}
      >
        <span className="eyebrow" style={{ color: mode === "left" ? hot : undefined }}>{centre.eyebrow}</span>
        <span className="display num" style={{ color: mode === "left" ? hot : undefined }}>{fmt(Math.round(centre.value))}</span>
        <span className="dial-sub num">{centre.sub}</span>
        <span className={`dial-pill ${state}`}>
          {state === "empty" ? "Nothing logged yet" : state === "on" ? (<><Check /> On target</>) : `${pct}% of target`}
        </span>
      </button>
    </div>
  );
}
