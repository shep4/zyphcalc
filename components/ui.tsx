"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { Macros } from "@/lib/core/types";
import { r0, r1 } from "@/lib/core/nutrition";
import { prepState } from "@/lib/core/insights";

// ---------- sheet ----------

export function Sheet({
  title,
  onClose,
  children,
  left,
  right,
  tall,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
  tall?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // iPhone: the keyboard shrinks the visual viewport but not the layout one — pin to the visible area.
  useEffect(() => {
    const vv = window.visualViewport;
    const el = ref.current;
    if (!vv || !el) return;
    const update = () => {
      el.style.setProperty("--vvh", `${vv.height}px`);
      el.style.setProperty("--vvtop", `${vv.offsetTop}px`);
    };
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  // Portal to <body>: cards use backdrop-filter, which would otherwise trap a fixed overlay inside them.
  return createPortal(
    <div ref={ref} className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`sheet ${tall ? "tall" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-grip" />
        <div className="sheet-head">
          <div className="row grow" style={{ minWidth: 0 }}>
            {left}
            <h2 className="ellipsis">{title}</h2>
          </div>
          {right}
          <button className="iconbtn sm" onClick={onClose} aria-label="Close">
            <X />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

// ---------- numbers ----------

/** Parse user input; accepts "147,5" as 147.5. Empty → undefined. */
export function num(v: string): number | undefined {
  const t = v.trim().replace(",", ".");
  if (t === "") return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

export function fmt(n: number, digits = 0): string {
  return n.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

// ---------- macros ----------

export function MacroPreview({ m, grams, label }: { m: Macros; grams?: number; label?: string }) {
  return (
    <div>
      {label && <div className="label" style={{ marginBottom: 6 }}>{label}</div>}
      <div className="preview num">
        <div>
          <div className="v">{fmt(r0(m.kcal))}</div>
          <div className="k">kcal</div>
        </div>
        <div>
          <div className="v p">{r1(m.protein)}</div>
          <div className="k">protein g</div>
        </div>
        <div>
          <div className="v c">{r1(m.carbs)}</div>
          <div className="k">carbs g</div>
        </div>
        <div>
          <div className="v f">{r1(m.fat)}</div>
          <div className="k">fat g</div>
        </div>
      </div>
      <div className="tiny muted mt-sm center num">
        {grams != null ? `${r1(grams)} g · ` : ""}fiber {r1(m.fiber)} g · sugar {r1(m.sugar)} g · sodium {fmt(r0(m.sodium))} mg
      </div>
    </div>
  );
}

export function MacroLine({ m }: { m: Macros }) {
  return (
    <span className="tiny num">
      <span className="p">P {r0(m.protein)}</span> · <span className="c">C {r0(m.carbs)}</span> · <span className="f">F {r0(m.fat)}</span>
    </span>
  );
}

export function SourceTag({ dataType, source }: { dataType?: string; source?: string }) {
  if (source === "batch") return <span className="tag pu">batch</span>;
  if (source === "custom") return <span className="tag pu">mine</span>;
  if (!dataType) return null;
  if (dataType === "Branded") return <span className="tag b">branded</span>;
  return <span className="tag g">USDA</span>;
}

export function PrepTag({ name }: { name: string }) {
  const s = prepState(name);
  if (!s) return null;
  return <span className={`tag ${s}`}>{s}</span>;
}

// ---------- progress ----------

export function Ring({
  value,
  size = 112,
  stroke = 11,
  children,
  over,
}: {
  value: number; // 0..1+
  size?: number;
  stroke?: number;
  children?: ReactNode;
  over?: boolean;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  const id = useRef(`rg${Math.random().toString(36).slice(2, 8)}`).current;
  return (
    <div className="ring-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2dd4bf" />
            <stop offset="0.5" stopColor="#60a5fa" />
            <stop offset="1" stopColor="#a78bfa" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={over ? "#f87171" : `url(#${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
        />
      </svg>
      <div className="ring-center">{children}</div>
    </div>
  );
}

/** Calories as the thick inner ring, protein / carbs / fat as thin outer rings. */
export function MacroRings({
  size = 236,
  kcal,
  rings,
  over,
  children,
}: {
  size?: number;
  kcal: number; // 0..1+
  rings: { value: number; color: string }[]; // outer → inner
  over?: boolean;
  children?: ReactNode;
}) {
  const id = useRef(`mr${Math.random().toString(36).slice(2, 8)}`).current;
  const R = size / 2;
  const thin = 5;
  const gap = 9.5;
  const thick = 17;
  const calR = R - 3 - rings.length * gap - 8 - thick / 2;
  const arc = (r: number, v: number) => {
    const c = 2 * Math.PI * r;
    return { strokeDasharray: c, strokeDashoffset: c * (1 - Math.max(0, Math.min(1, v))) };
  };
  return (
    <div className="rings" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2dd4bf" />
            <stop offset="0.55" stopColor="#60a5fa" />
            <stop offset="1" stopColor="#a78bfa" />
          </linearGradient>
        </defs>
        {rings.map((rg, i) => {
          const r = R - 3 - i * gap;
          return (
            <g key={i}>
              <circle cx={R} cy={R} r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth={thin} />
              <circle cx={R} cy={R} r={r} fill="none" stroke={rg.color} strokeWidth={thin} strokeLinecap="round" {...arc(r, rg.value)} />
            </g>
          );
        })}
        <circle cx={R} cy={R} r={calR} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={thick} />
        <circle
          className="glow"
          cx={R}
          cy={R}
          r={calR}
          fill="none"
          stroke={over ? "#f87171" : `url(#${id})`}
          strokeWidth={thick}
          strokeLinecap="round"
          {...arc(calR, kcal)}
        />
      </svg>
      <div className="rings-center">{children}</div>
    </div>
  );
}

/** Small change indicator. `goodWhen` says which direction is good (colours only; the arrow shows the real direction). */
export function Delta({ value, unit = "", digits = 0, goodWhen }: { value: number; unit?: string; digits?: number; goodWhen?: "down" | "up" | null }) {
  const flat = Math.abs(value) < (digits ? 0.05 : 0.5);
  const cls = flat || !goodWhen ? "" : (value < 0) === (goodWhen === "down") ? "good" : "warn";
  return (
    <span className={`delta num ${cls}`}>
      {flat ? "→" : value > 0 ? "▲" : "▼"} {flat ? "same" : `${fmt(Math.abs(value), digits)}${unit}`}
    </span>
  );
}

export function Spark({ values, width = 96, height = 40 }: { values: number[]; width?: number; height?: number }) {
  if (values.length < 2) return <svg className="spark" viewBox={`0 0 ${width} ${height}`} />;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const x = (i: number) => 4 + (i / (values.length - 1)) * (width - 8);
  const y = (v: number) => 5 + (1 - (v - lo) / Math.max(0.0001, hi - lo)) * (height - 10);
  const d = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return (
    <svg className="spark" viewBox={`0 0 ${width} ${height}`} aria-hidden>
      <path d={`${d} L${x(values.length - 1)},${height} L${x(0)},${height} Z`} fill="rgba(96,165,250,0.14)" />
      <path d={d} fill="none" stroke="#60a5fa" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {values.map((v, i) => (
        <circle key={i} cx={x(i)} cy={y(v)} r="2.4" fill="#0b1020" stroke="#60a5fa" strokeWidth="1.6" />
      ))}
    </svg>
  );
}

export function Bar({ value, color, thin, over }: { value: number; color?: string; thin?: boolean; over?: boolean }) {
  return (
    <div className={`bar ${thin ? "thin" : ""} ${color ? "" : "brand"} ${over ? "over" : ""}`}>
      <div style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: color }} />
    </div>
  );
}

// ---------- toast ----------

type ToastMsg = { id: number; text: string; action?: { label: string; run: () => void } };
const ToastCtx = createContext<(text: string, action?: ToastMsg["action"]) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((text: string, action?: ToastMsg["action"]) => {
    if (timer.current) clearTimeout(timer.current);
    setMsg({ id: Date.now(), text, action });
    timer.current = setTimeout(() => setMsg(null), action ? 5000 : 2600);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <div className="toast" key={msg.id} role="status">
          <span className="grow">{msg.text}</span>
          {msg.action && (
            <button
              className="btn xs soft"
              onClick={() => {
                msg.action!.run();
                setMsg(null);
              }}
            >
              {msg.action.label}
            </button>
          )}
        </div>
      )}
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

// ---------- misc ----------

export function Stat({ label, value, sub, cls }: { label: string; value: ReactNode; sub?: ReactNode; cls?: string }) {
  return (
    <div className="subcard">
      <div className="label">{label}</div>
      <div className={`kpi num ${cls ?? ""}`} style={{ marginTop: 4 }}>
        {value}
      </div>
      {sub && <div className="tiny muted mt-sm">{sub}</div>}
    </div>
  );
}

/** Meal suggested by time of day. */
export function mealForNow(d = new Date()): "breakfast" | "lunch" | "dinner" | "snacks" {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h < 11) return "breakfast";
  if (h < 16.5) return "lunch";
  if (h < 21.5) return "dinner";
  return "snacks";
}
