"use client";

import { useEffect, useRef, useState } from "react";
import { localDateStr } from "@/lib/nutrition";
import { StoreProvider, useStore } from "@/lib/store";
import { Foods } from "./Foods";
import { Settings } from "./Settings";
import { Today } from "./Today";
import { Weight } from "./Weight";

type View = "today" | "foods" | "weight" | "settings";

const ICONS: Record<View, React.ReactNode> = {
  today: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="17" rx="3" />
      <path d="M8 2v4M16 2v4M3 10h18" />
    </svg>
  ),
  foods: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="8" width="18" height="12" rx="3" />
      <path d="M7 8V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v2M3 13h18" />
    </svg>
  ),
  weight: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 17l5-5 4 3 8-8" />
      <path d="M15 7h5v5" />
    </svg>
  ),
  settings: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" />
      <circle cx="16" cy="6" r="2" />
      <circle cx="10" cy="12" r="2" />
      <circle cx="18" cy="18" r="2" />
    </svg>
  ),
};

const LABELS: Record<View, string> = { today: "Log", foods: "Foods", weight: "Weight", settings: "Targets" };

function StatusDot() {
  const { save, sync } = useStore();
  let color = "var(--green)";
  let text = "Saved";
  if (!save.ok) {
    color = "var(--red)";
    text = "Not saving";
  } else if (sync.code) {
    if (sync.status === "syncing") {
      color = "var(--blue)";
      text = "Syncing";
    } else if (sync.status === "ok") {
      text = "Synced";
    } else if (sync.status === "error" || sync.status === "unavailable") {
      color = "var(--purple)";
      text = "Saved · offline";
    }
  } else {
    text = "Saved";
  }
  return (
    <div className="row small" style={{ gap: 6, color: "var(--muted)", whiteSpace: "nowrap" }} title={save.error || sync.error || ""}>
      <span style={{ width: 8, height: 8, borderRadius: 99, background: color, display: "inline-block" }} />
      {text}
    </div>
  );
}

function Inner() {
  const { ready, save } = useStore();
  const [view, setView] = useState<View>("today");
  const [date, setDate] = useState(() => localDateStr());

  // If the app sits open past midnight while showing "today", follow the new day
  // so morning entries don't land on yesterday.
  const lastToday = useRef(localDateStr());
  useEffect(() => {
    const check = () => {
      const now = localDateStr();
      if (now !== lastToday.current) {
        setDate((d) => (d === lastToday.current ? now : d));
        lastToday.current = now;
      }
    };
    const onVis = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", check);
    const iv = setInterval(check, 30000);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", check);
      clearInterval(iv);
    };
  }, []);

  return (
    <>
      <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
        <defs>
          <linearGradient id="brandStroke" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#34d399" />
            <stop offset="0.5" stopColor="#60a5fa" />
            <stop offset="1" stopColor="#a78bfa" />
          </linearGradient>
        </defs>
      </svg>
      <div className="shell">
        <header className="topbar">
          <div className="logo">
            <div className="logo-mark">Z</div>
            <span className="logo-text">zyphcalc</span>
          </div>
          {ready && <StatusDot />}
        </header>
        {ready && !save.ok && (
          <div className="note" style={{ borderColor: "rgba(248,113,113,.5)", color: "var(--text)", marginBottom: 12 }}>
            <b style={{ color: "var(--red)" }}>Entries aren&apos;t being saved on this device.</b> {save.error ? `(${save.error}) ` : ""}
            Private Browsing or full storage can cause this. Open zyphcalc in a normal Safari tab or from the home-screen app.
          </div>
        )}
        {!ready ? (
          <div className="center muted" style={{ padding: 40 }}>
            <span className="spinner" />
          </div>
        ) : view === "today" ? (
          <Today date={date} setDate={setDate} />
        ) : view === "foods" ? (
          <Foods />
        ) : view === "weight" ? (
          <Weight />
        ) : (
          <Settings />
        )}
      </div>
      <nav className="nav">
        <div className="nav-inner">
          {(Object.keys(LABELS) as View[]).map((v) => (
            <button key={v} className={view === v ? "on" : ""} onClick={() => setView(v)}>
              {ICONS[v]}
              {LABELS[v]}
            </button>
          ))}
        </div>
      </nav>
    </>
  );
}

export function App() {
  return (
    <StoreProvider>
      <Inner />
    </StoreProvider>
  );
}
