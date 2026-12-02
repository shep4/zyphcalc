"use client";

import { useEffect, useRef, type ReactNode } from "react";
import type { Macros } from "@/lib/types";
import { r0, r1 } from "@/lib/nutrition";

export function Sheet({
  title,
  onClose,
  children,
  left,
  tall,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  left?: ReactNode;
  tall?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // iPhone: the keyboard shrinks the *visual* viewport but not the layout one, so a plain fixed
  // bottom sheet ends up behind the keyboard. Pin the sheet to the visible area instead.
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
  return (
    <div ref={ref} className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`sheet ${tall ? "tall" : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-head">
          <div className="row">
            {left}
            <h2>{title}</h2>
          </div>
          <button className="iconbtn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function MacroPreview({ m, grams }: { m: Macros; grams?: number }) {
  return (
    <div>
      <div className="preview num">
        <div>
          <div className="v">{r0(m.kcal)}</div>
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
      <div className="tiny muted mt center num">
        {grams != null ? `${r1(grams)} g · ` : ""}fiber {r1(m.fiber)} g · sugar {r1(m.sugar)} g · sodium {r0(m.sodium)} mg
      </div>
    </div>
  );
}

export function MacroLine({ m }: { m: Macros }) {
  return (
    <span className="small num">
      <span className="p">P {r0(m.protein)}</span> · <span className="c">C {r0(m.carbs)}</span> · <span className="f">F {r0(m.fat)}</span>
    </span>
  );
}

export function sourceTag(dataType?: string, source?: string) {
  if (source === "batch") return <span className="tag pu">batch</span>;
  if (source === "custom") return <span className="tag pu">mine</span>;
  if (!dataType) return null;
  if (dataType === "Branded") return <span className="tag b">branded</span>;
  if (dataType === "Survey (FNDDS)") return <span className="tag g">USDA survey</span>;
  if (dataType === "SR Legacy") return <span className="tag g">USDA SR</span>;
  if (dataType === "Foundation") return <span className="tag g">USDA foundation</span>;
  return <span className="tag">{dataType}</span>;
}

export function num(v: string): number | undefined {
  if (v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}
