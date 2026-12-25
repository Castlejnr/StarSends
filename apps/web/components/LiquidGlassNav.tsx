"use client";
/**
 * LiquidGlassNav: floating liquid glass tab bar with a refracting "lens" pill.
 * Copied from the team's ui-rules/liquid-glass-nav recipe. One addition:
 * `solid` forces the solid bar (for screens with busy small text behind it).
 */
import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

export type GlassTab = {
  key: string;
  label: string;
  icon: React.ReactNode;
  activeIcon?: React.ReactNode;
  href?: string;
  badge?: string | number;
};

export type LiquidGlassNavProps = {
  tabs: GlassTab[];
  activeKey: string;
  onChange: (key: string) => void;
  action?: { label: string; icon: React.ReactNode; onPress: () => void };
  showLabels?: boolean;
  minimizeOnScroll?: boolean;
  refraction?: "auto" | "off";
  accent?: string;
  theme?: "light" | "dark";
  solid?: boolean;
  renderLink?: (p: {
    href: string;
    className: string;
    children: React.ReactNode;
    onClick: (e: React.MouseEvent) => void;
    "aria-current"?: "page";
    "aria-label": string;
  }) => React.ReactNode;
  className?: string;
};

const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

type SpringState = { x: number; v: number };
function stepSpring(s: SpringState, target: number, dt: number, k = 420, c = 34) {
  const a = -k * (s.x - target) - c * s.v;
  s.v += a * dt;
  s.x += s.v * dt;
}

function useCapabilities(refraction: "auto" | "off") {
  const [caps, setCaps] = useState({ blur: true, refract: false, lowEnd: false, reducedMotion: false });
  useEffect(() => {
    const css = typeof CSS !== "undefined" && CSS.supports;
    const blur = !!css && (CSS.supports("backdrop-filter", "blur(1px)") || CSS.supports("-webkit-backdrop-filter", "blur(1px)"));
    const isChromium = typeof navigator !== "undefined" && "userAgentData" in navigator;
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    const lowEnd = typeof mem === "number" && mem <= 2;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setCaps({ blur: blur && !lowEnd, refract: refraction === "auto" && blur && isChromium && !lowEnd, lowEnd, reducedMotion });
  }, [refraction]);
  return caps;
}

export function LiquidGlassNav({
  tabs,
  activeKey,
  onChange,
  action,
  showLabels = true,
  minimizeOnScroll = false,
  refraction = "auto",
  accent = "#0a84ff",
  theme,
  solid = false,
  renderLink,
  className = "",
}: LiquidGlassNavProps) {
  const uid = useId().replace(/:/g, "");
  const filterId = `lg-refract-${uid}`;
  const lensFilterId = `lg-lens-${uid}`;
  const caps = useCapabilities(refraction);

  const barRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<HTMLDivElement>(null);
  const lensRowRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<(HTMLElement | null)[]>([]);
  const spring = useRef<SpringState>({ x: 0, v: 0 });
  const target = useRef(0);
  const dragging = useRef<{ startX: number; startLens: number; moved: boolean } | null>(null);
  const raf = useRef<number | null>(null);
  const painted = useRef(false);
  const [minimized, setMinimized] = useState(false);

  const activeIndex = Math.max(0, tabs.findIndex((t) => t.key === activeKey));

  const tabBox = useCallback((i: number) => {
    const bar = barRef.current;
    const el = tabRefs.current[i];
    if (!bar || !el) return { left: 0, width: 0 };
    const b = bar.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { left: r.left - b.left, width: r.width };
  }, []);

  const paint = useCallback(() => {
    const lens = lensRef.current;
    const row = lensRowRef.current;
    const bar = barRef.current;
    if (!lens || !row || !bar) return;
    const { width } = tabBox(activeIndex);
    const x = spring.current.x;
    const speed = Math.min(1, Math.abs(spring.current.v) / 1800);
    const lift = dragging.current ? 1 : speed;
    const sx = 1 + 0.12 * lift + 0.18 * speed;
    const sy = 1 + 0.12 * lift - 0.06 * speed;
    lens.style.width = `${width}px`;
    lens.style.transform = `translate3d(${x}px,-50%,0) scale(${sx},${sy})`;
    lens.style.setProperty("--lg-lift", lift.toFixed(3));
    const mag = 1 + 0.1 * lift;
    row.style.width = `${bar.clientWidth}px`;
    row.style.transformOrigin = `${x + width / 2}px 50%`;
    row.style.transform = `translate3d(${-x}px,0,0) scale(${mag})`;
  }, [activeIndex, tabBox]);

  const run = useCallback(() => {
    if (raf.current != null) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      if (caps.reducedMotion) {
        spring.current.x = target.current;
        spring.current.v = 0;
      } else if (!dragging.current) {
        stepSpring(spring.current, target.current, dt);
      }
      paint();
      const settled = !dragging.current && Math.abs(spring.current.x - target.current) < 0.3 && Math.abs(spring.current.v) < 4;
      if (settled) {
        spring.current.x = target.current;
        spring.current.v = 0;
        paint();
        raf.current = null;
        return;
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, [caps.reducedMotion, paint]);

  useIsoLayoutEffect(() => {
    target.current = tabBox(activeIndex).left;
    if (!painted.current) {
      painted.current = true;
      spring.current.x = target.current;
      paint();
    } else run();
  }, [activeIndex, tabBox, paint, run, tabs.length, showLabels]);

  useEffect(() => {
    const onResize = () => {
      target.current = tabBox(activeIndex).left;
      spring.current.x = target.current;
      paint();
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [activeIndex, tabBox, paint]);

  useEffect(() => () => {
    if (raf.current != null) cancelAnimationFrame(raf.current);
  }, []);

  // Minimise on scroll down; it always comes back on scroll up and near the top.
  useEffect(() => {
    if (!minimizeOnScroll) return;
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (Math.abs(y - lastY) < 8) return;
      setMinimized(y > lastY && y > 80);
      lastY = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [minimizeOnScroll]);

  const nearestIndex = (lensLeft: number) => {
    const w = tabBox(activeIndex).width;
    let best = 0;
    let bestD = Infinity;
    tabs.forEach((_, i) => {
      const d = Math.abs(tabBox(i).left - lensLeft + (tabBox(i).width - w) / 2);
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (caps.reducedMotion || e.pointerType === "mouse") return;
    dragging.current = { startX: e.clientX, startLens: spring.current.x, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragging.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    if (!d.moved && Math.abs(dx) < 6) return;
    if (!d.moved) {
      d.moved = true;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    const bar = barRef.current!;
    const w = tabBox(activeIndex).width;
    const prev = spring.current.x;
    spring.current.x = Math.max(4, Math.min(bar.clientWidth - w - 4, d.startLens + dx));
    spring.current.v = (spring.current.x - prev) * 60;
    run();
  };
  const onPointerUp = () => {
    const d = dragging.current;
    dragging.current = null;
    if (!d || !d.moved) return;
    const i = nearestIndex(spring.current.x);
    target.current = tabBox(i).left;
    run();
    if (tabs[i].key !== activeKey) onChange(tabs[i].key);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next = (activeIndex + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
    onChange(tabs[next].key);
    tabRefs.current[next]?.focus();
  };

  const renderTabInner = (t: GlassTab, active: boolean) => (
    <>
      <span className="lg-icon" aria-hidden="true">
        {active && t.activeIcon ? t.activeIcon : t.icon}
        {t.badge != null && t.badge !== "" && <span className="lg-badge">{t.badge}</span>}
      </span>
      {showLabels && <span className="lg-label">{t.label}</span>}
    </>
  );

  const mode = solid || !caps.blur ? "solid" : caps.refract ? "refract" : "blur";

  return (
    <div className={`lg-dock ${minimized ? "is-min" : ""} ${className}`} data-lg-mode={mode} data-lg-theme={theme} style={{ ["--lg-accent" as string]: accent }}>
      {mode === "refract" && (
        <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
          <defs>
            <filter id={filterId} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
              <feTurbulence type="fractalNoise" baseFrequency="0.008 0.03" numOctaves={1} seed={7} result="n" />
              <feGaussianBlur in="n" stdDeviation="2" result="nb" />
              <feDisplacementMap in="SourceGraphic" in2="nb" scale={18} xChannelSelector="R" yChannelSelector="G" result="d" />
              <feGaussianBlur in="d" stdDeviation="6" />
            </filter>
            <filter id={lensFilterId} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
              <feTurbulence type="fractalNoise" baseFrequency="0.02 0.06" numOctaves={1} seed={3} result="n" />
              <feGaussianBlur in="n" stdDeviation="3" result="nb" />
              <feDisplacementMap in="SourceGraphic" in2="nb" scale={34} xChannelSelector="R" yChannelSelector="G" result="d" />
              <feGaussianBlur in="d" stdDeviation="1.5" />
            </filter>
          </defs>
        </svg>
      )}

      <nav aria-label="Main" className="lg-bar lg-glass" style={mode === "refract" ? ({ ["--lg-filter" as string]: `url(#${filterId})` } as React.CSSProperties) : undefined}>
        <div ref={barRef} className="lg-row" role="tablist" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onKeyDown={onKeyDown}>
          {tabs.map((t, i) => {
            const active = i === activeIndex;
            const cls = `lg-tab ${active ? "is-active" : ""}`;
            const click = (e: React.MouseEvent) => {
              if (dragging.current?.moved) { e.preventDefault(); return; }
              onChange(t.key);
            };
            const common = { className: cls, "aria-label": t.label, ...(active ? { "aria-current": "page" as const } : {}) };
            if (t.href && renderLink) {
              return (
                <span key={t.key} ref={(el) => { tabRefs.current[i] = el; }} className="lg-tab-slot" role="tab" aria-selected={active}>
                  {renderLink({ href: t.href, onClick: click, children: renderTabInner(t, active), ...common })}
                </span>
              );
            }
            return t.href ? (
              <a key={t.key} ref={(el) => { tabRefs.current[i] = el; }} href={t.href} onClick={click} role="tab" aria-selected={active} {...common}>
                {renderTabInner(t, active)}
              </a>
            ) : (
              <button key={t.key} ref={(el) => { tabRefs.current[i] = el; }} type="button" onClick={click} role="tab" aria-selected={active} {...common}>
                {renderTabInner(t, active)}
              </button>
            );
          })}
          <div ref={lensRef} className="lg-lens" aria-hidden="true" style={mode === "refract" ? ({ ["--lg-lens-filter" as string]: `url(#${lensFilterId})` } as React.CSSProperties) : undefined}>
            <div ref={lensRowRef} className="lg-lens-row">
              {tabs.map((t, i) => (
                <span key={t.key} className={`lg-tab lg-ghost ${i === activeIndex ? "is-active" : ""}`}>
                  {renderTabInner(t, i === activeIndex)}
                </span>
              ))}
            </div>
            <span className="lg-rim" />
          </div>
        </div>
      </nav>

      {action && (
        <button type="button" className="lg-action lg-glass" aria-label={action.label} onClick={action.onPress} style={mode === "refract" ? ({ ["--lg-filter" as string]: `url(#${filterId})` } as React.CSSProperties) : undefined}>
          <span aria-hidden="true">{action.icon}</span>
        </button>
      )}
    </div>
  );
}

export default LiquidGlassNav;
