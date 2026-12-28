"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import LiquidGlassNav from "./LiquidGlassNav";

/* ---------- small helpers ---------- */

/** Light haptic on Android; iPhone web gets none, so every caller also changes something on screen. */
export const haptic = () => {
  try {
    navigator.vibrate?.(10);
  } catch {}
};

/* ---------- preferences: theme and hidden balances ---------- */

type Theme = "light" | "dark";
interface Prefs { theme: Theme; hideMoney: boolean; setTheme: (t: Theme) => void; setHideMoney: (h: boolean) => void }
const PrefsCtx = createContext<Prefs>({ theme: "dark", hideMoney: false, setTheme: () => {}, setHideMoney: () => {} });
export const usePrefs = () => useContext(PrefsCtx);

/** Runs before first paint (in layout) so the page never flashes the wrong theme. */
export const themeScript = `(function(){try{var t=localStorage.getItem("ss-theme");if(!t){t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"}document.documentElement.dataset.theme=t;if(localStorage.getItem("ss-hide")==="1")document.documentElement.dataset.hide="1"}catch(e){}})()`;

export function PrefsProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("dark");
  const [hideMoney, setHide] = useState(false);
  useEffect(() => {
    setThemeState((document.documentElement.dataset.theme as Theme) ?? "dark");
    setHide(document.documentElement.dataset.hide === "1");
  }, []);
  const setTheme = (t: Theme) => {
    setThemeState(t);
    document.documentElement.dataset.theme = t;
    localStorage.setItem("ss-theme", t);
  };
  const setHideMoney = (h: boolean) => {
    setHide(h);
    if (h) document.documentElement.dataset.hide = "1";
    else delete document.documentElement.dataset.hide;
    localStorage.setItem("ss-hide", h ? "1" : "0");
  };
  return <PrefsCtx.Provider value={{ theme, hideMoney, setTheme, setHideMoney }}>{children}</PrefsCtx.Provider>;
}

/** A money figure that the hide-balances switch can mask (CSS does the masking, so nothing jumps). */
export function Money({ children }: { children: React.ReactNode }) {
  return (
    <span className="money">
      <span className="money-real">{children}</span>
      <span className="money-hidden" aria-label="hidden">••••</span>
    </span>
  );
}

/* ---------- icons ---------- */

const I = (d: string) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
export const Icons = {
  home: I("M3 11l9-8 9 8M5 10v10h14V10"),
  chat: I("M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"),
  user: I("M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0"),
  back: I("M15 18l-6-6 6-6"),
  sun: I("M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z"),
  moon: I("M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10z"),
  eye: I("M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z"),
  eyeOff: I("M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3.2 3.9M6.6 6.6A17 17 0 0 0 2 12s4 7 10 7a9.8 9.8 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"),
  copy: I("M9 9h11v11H9zM5 15H4V4h11v1"),
  check: I("M5 12l5 5L20 7"),
  more: I("M5 12h.01M12 12h.01M19 12h.01"),
  open: I("M14 4h6v6M20 4l-9 9M19 14v6H4V5h6"),
  share: I("M4 12v8h16v-8M12 3v13M7 8l5-5 5 5"),
};

/* ---------- copy ---------- */

export async function copyText(v: string) {
  try {
    await navigator.clipboard.writeText(v);
    return true;
  } catch {
    return false;
  }
}

export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={`btn-small ${done ? "is-done" : ""}`}
      onClick={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (await copyText(value)) {
          haptic();
          setDone(true);
          setTimeout(() => setDone(false), 1800);
        }
      }}
    >
      {done ? Icons.check : Icons.copy}
      <span>{done ? "Copied" : label}</span>
    </button>
  );
}

/* ---------- list row: whole row taps, long-press and "..." open the same menu ---------- */

export function Row({ href, label, value, copy }: { href: string; label: string; value: string; copy: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const start = () => {
    longPressed.current = false;
    timer.current = setTimeout(() => {
      longPressed.current = true;
      haptic();
      setOpen(true);
    }, 500);
  };
  const cancel = () => timer.current && clearTimeout(timer.current);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="row-wrap" ref={wrap}>
      <a
        className="row"
        href={href}
        target="_blank"
        rel="noreferrer"
        onPointerDown={start}
        onPointerUp={cancel}
        onPointerLeave={cancel}
        onContextMenu={(e) => {
          e.preventDefault();
          setOpen(true);
        }}
        onClick={(e) => {
          if (longPressed.current) e.preventDefault();
        }}
      >
        <span className="row-label">{label}</span>
        <span className="row-value mono-inline">{value}</span>
      </a>
      <button type="button" className="row-more" aria-label={`More for ${label}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {Icons.more}
      </button>
      {open ? (
        <div className="menu" role="menu">
          <button role="menuitem" onClick={async () => { if (await copyText(copy)) { haptic(); setCopied(true); setTimeout(() => { setCopied(false); setOpen(false); }, 1200); } }}>
            {copied ? Icons.check : Icons.copy} {copied ? "Copied" : "Copy"}
          </button>
          <a role="menuitem" href={href} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>{Icons.open} Open</a>
          <button role="menuitem" onClick={async () => { try { await navigator.share?.({ title: label, url: href }); } catch {} setOpen(false); }}>
            {Icons.share} Share
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* ---------- the app frame: top bar, glass nav, theme ---------- */

const TABS = [
  { key: "/", label: "Home", icon: Icons.home, href: "/" },
  { key: "/try", label: "Try it", icon: Icons.chat, href: "/try" },
  { key: "/account", label: "Account", icon: Icons.user, href: "/account" },
];

export function Frame({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? "/";
  const router = useRouter();
  const { theme, setTheme, hideMoney, setHideMoney } = usePrefs();
  const isTab = TABS.some((t) => t.key === path);
  // Forms and checkout steps get no bar (rule: it would distract or cover the button).
  const showNav = !path.startsWith("/pay") && !path.startsWith("/claim");
  const active = TABS.find((t) => t.key === path)?.key ?? "/";

  return (
    <>
      <header className="topbar">
        {path === "/" ? (
          <span className="brand"><img className="brand-logo" src="/logo-small.svg" alt="" width={22} height={22} /> StarSends</span>
        ) : (
          <button
            type="button"
            className="icon-btn"
            aria-label="Back"
            onClick={() => {
              haptic();
              if (!isTab && window.history.length > 1) router.back();
              else router.push("/");
            }}
          >
            {Icons.back}
            <span>{isTab ? "Home" : "Back"}</span>
          </button>
        )}
        <span className="topbar-actions">
          <button type="button" className="icon-btn" aria-label={hideMoney ? "Show amounts" : "Hide amounts"} aria-pressed={hideMoney} onClick={() => { haptic(); setHideMoney(!hideMoney); }}>
            {hideMoney ? Icons.eyeOff : Icons.eye}
          </button>
          <button type="button" className="icon-btn" aria-label={theme === "dark" ? "Light mode" : "Dark mode"} onClick={() => { haptic(); setTheme(theme === "dark" ? "light" : "dark"); }}>
            {theme === "dark" ? Icons.sun : Icons.moon}
          </button>
        </span>
      </header>
      <div className={showNav ? "with-nav" : ""}>{children}</div>
      {showNav ? (
        <LiquidGlassNav
          tabs={TABS}
          activeKey={active}
          onChange={(k) => { haptic(); router.push(k); }}
          theme={theme}
          accent="#f5b800"
          solid={path === "/try"}
          minimizeOnScroll
          renderLink={({ href, className, children, onClick, ...rest }) => (
            <Link href={href} className={className} onClick={(e) => { e.preventDefault(); onClick(e); }} {...rest}>
              {children}
            </Link>
          )}
        />
      ) : null}
    </>
  );
}
