"use client";

import { useEffect, useRef, useState } from "react";
import { House, RefreshCw, Target, TrendingUp, UtensilsCrossed, WifiOff } from "lucide-react";
import { apiUrl } from "@/lib/data/api";
import { localDateStr } from "@/lib/core/nutrition";
import { StoreProvider, useStore } from "@/lib/data/store";
import { Avatar } from "./Avatar";
import { Foods } from "./Foods";
import { Onboarding } from "./Onboarding";
import { Settings } from "./Settings";
import { useFoodsHeaderArt } from "./Art";
import { Today } from "./Today";
import { ToastProvider } from "./ui";
import { Weight } from "./Weight";

type View = "today" | "foods" | "weight" | "settings";
const NAV: { v: View; label: string; Icon: typeof House }[] = [
  { v: "today", label: "Log", Icon: House },
  { v: "foods", label: "Foods", Icon: UtensilsCrossed },
  { v: "weight", label: "Weight", Icon: TrendingUp },
  { v: "settings", label: "Targets", Icon: Target },
];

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
    } else if (sync.status === "ok") text = "Synced";
    else if (sync.status === "update") {
      color = "var(--amber)";
      text = "Update app";
    } else if (sync.status === "error" || sync.status === "unavailable") {
      color = "var(--purple)";
      text = "Saved · offline";
    }
  }
  return (
    <div className="row small" style={{ gap: 7, color: "var(--muted)", whiteSpace: "nowrap" }} title={save.error || sync.error || ""}>
      <span style={{ width: 8, height: 8, borderRadius: 99, background: color, display: "inline-block", boxShadow: `0 0 10px ${color}` }} />
      {text}
    </div>
  );
}

function greeting(name: string) {
  const h = new Date().getHours();
  const part = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  return name ? `${part}, ${name.split(" ")[0]}` : part;
}

function Inner() {
  const { ready, save, data, sync } = useStore();
  const [view, setView] = useState<View>("today");
  const headerArt = useFoodsHeaderArt(view === "foods");
  const [date, setDate] = useState(() => localDateStr());

  // If the app sits open past midnight while showing "today", follow the new day.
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

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [view]);

  // Offline support: register the service worker (production builds only).
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  // Home-screen apps can stay open for days: notice when a newer build is live and offer to refresh.
  const [stale, setStale] = useState(false);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const mine = process.env.NEXT_PUBLIC_BUILD_ID || "dev";
    let last = 0;
    const check = async () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 5 * 60 * 1000) return;
      last = Date.now();
      try {
        const r = await fetch(apiUrl("/api/version"), { cache: "no-store" });
        const j = await r.json();
        if (j.build && j.build !== mine) setStale(true);
      } catch {
        /* offline — try again later */
      }
    };
    const net = () => setOnline(navigator.onLine);
    net();
    check();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", net);
    window.addEventListener("offline", net);
    const iv = setInterval(check, 15 * 60 * 1000);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", net);
      window.removeEventListener("offline", net);
      clearInterval(iv);
    };
  }, []);

  const needsOnboarding = ready && !data.profile.onboarded;
  // after a wipe / first run, land on the Log screen once set-up is done
  useEffect(() => {
    if (needsOnboarding) setView("today");
  }, [needsOnboarding]);

  return (
    <>
      <div className="shell">
        {ready && !needsOnboarding && view !== "today" && (
          <div
            key={view + (headerArt ? headerArt.id : "")}
            className={`page-art ${view}${headerArt ? " lib" : ""}`}
            style={headerArt ? { backgroundImage: `url(${headerArt.image})`, backgroundPosition: `${headerArt.focus[0]}% ${headerArt.focus[1]}%` } : undefined}
            aria-hidden
          />
        )}
        <header className="topbar">
          <div className="logo">
            <div className="logo-mark">Z</div>
            <div className="col" style={{ gap: 0 }}>
              <span className="logo-text">zyphcalc</span>
              {ready && !needsOnboarding && view === "today" && (
                <span className="tiny muted" style={{ fontWeight: 600, letterSpacing: 0, marginTop: -2 }}>
                  {greeting(data.profile.name)}
                </span>
              )}
            </div>
          </div>
          {ready && (
            <div className="row" style={{ gap: 12 }}>
              <StatusDot />
              {!needsOnboarding && (
                <button className="avatar-btn" onClick={() => setView("settings")} aria-label="Profile and targets">
                  <Avatar size={44} ring />
                </button>
              )}
            </div>
          )}
        </header>
        {ready && !save.ok && (
          <div className="note danger" style={{ marginBottom: 12 }}>
            <b className="bad">Entries aren&apos;t being saved on this device.</b> {save.error ? `(${save.error}) ` : ""}
            Private Browsing or full storage can cause this. Open zyphcalc in a normal Safari tab or from the home-screen app.
          </div>
        )}
        {ready && stale && (
          <div className="banner">
            <RefreshCw size={17} />
            <span className="grow">A new version of zyphcalc is ready.</span>
            <button className="btn xs primary" onClick={() => window.location.reload()}>
              Refresh
            </button>
          </div>
        )}
        {ready && !online && (
          <div className="note tiny row" style={{ marginBottom: 12 }}>
            <WifiOff size={15} /> Offline — logging still works and is saved on this device. USDA search and sync resume when you&apos;re back online.
          </div>
        )}
        {ready && sync.status === "update" && !stale && (
          <div className="note est" style={{ marginBottom: 12 }}>
            A newer version of zyphcalc is available. Close the app completely and reopen it to keep syncing.
          </div>
        )}
        {!ready ? (
          <div className="center muted" style={{ padding: 60 }}>
            <span className="spinner" />
          </div>
        ) : needsOnboarding ? (
          <Onboarding />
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
      {ready && !needsOnboarding && (
        <div className="nav-scrim" aria-hidden />
      )}
      {ready && !needsOnboarding && (
        <nav className="nav" aria-label="Main">
          {NAV.map(({ v, label, Icon }) => (
            <button key={v} className={view === v ? "on" : ""} onClick={() => setView(v)} aria-current={view === v ? "page" : undefined}>
              <Icon />
              {label}
            </button>
          ))}
        </nav>
      )}
    </>
  );
}

export function App() {
  return (
    <StoreProvider>
      <ToastProvider>
        <Inner />
      </ToastProvider>
    </StoreProvider>
  );
}
