"use client";

import { useEffect, useState } from "react";

/**
 * Fast once-per-session SVG route-fork curtain inspired by suitedfragrances.netlify.app.
 * Draws the 3-way street-sign vector, pops the vermilion junction node, sweeps the
 * coordinate survey bar, and lifts smoothly without delaying repeat visits.
 * Dismissible immediately via click or Escape; skipped under prefers-reduced-motion.
 */
export function IntroRouteCurtain() {
  const [phase, setPhase] = useState<"hidden" | "drawing" | "lifting">("hidden");

  useEffect(() => {
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (reduced) return;

    try {
      if (window.sessionStorage.getItem("spottofix-intro-seen") === "1") {
        return;
      }
      window.sessionStorage.setItem("spottofix-intro-seen", "1");
    } catch {
      return;
    }

    setPhase("drawing");

    const liftTimer = window.setTimeout(() => setPhase("lifting"), 1280);
    const hideTimer = window.setTimeout(() => setPhase("hidden"), 1920);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPhase("lifting");
        window.setTimeout(() => setPhase("hidden"), 450);
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.clearTimeout(liftTimer);
      window.clearTimeout(hideTimer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  if (phase === "hidden") return null;

  return (
    <div
      role="presentation"
      onClick={() => {
        setPhase("lifting");
        window.setTimeout(() => setPhase("hidden"), 450);
      }}
      className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-[#145A46] text-[#F7F5F0] cursor-pointer select-none"
      style={{
        transform: phase === "lifting" ? "translateY(-100%)" : "translateY(0)",
        transition: "transform 600ms cubic-bezier(0.7, 0, 0.2, 1)",
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-25"
        style={{
          backgroundImage:
            "radial-gradient(rgba(247,245,240,0.45) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
      />

      <div className="relative z-10 flex flex-col items-center gap-5 px-6 text-center">
        <svg
          width="84"
          height="84"
          viewBox="0 0 48 48"
          fill="none"
          aria-hidden="true"
        >
          <rect
            x="2.5"
            y="2.5"
            width="43"
            height="43"
            rx="11"
            stroke="#F7F5F0"
            strokeOpacity="0.4"
            strokeWidth="1.4"
            pathLength="1"
            className="cr-draw-path"
          />
          <path
            d="M9 14V10.5C9 9.67 9.67 9 10.5 9H14M34 9H37.5C38.33 9 39 9.67 39 10.5V14M9 34V37.5C9 38.33 9.67 39 10.5 39H14M34 39H37.5C38.33 39 39 38.33 39 37.5V34"
            stroke="#F7F5F0"
            strokeOpacity="0.55"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength="1"
            className="cr-draw-path"
            style={{ animationDelay: "120ms" }}
          />
          <path
            d="M24 10C17.65 10 12.5 15.02 12.5 21.2C12.5 28.6 21.15 35.55 23.3 37.2C23.72 37.52 24.28 37.52 24.7 37.2C26.85 35.55 35.5 28.6 35.5 21.2C35.5 15.02 30.35 10 24 10Z"
            stroke="#F7F5F0"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength="1"
            className="cr-draw-path"
            style={{ animationDelay: "220ms" }}
          />
          <circle
            cx="24"
            cy="21"
            r="7.4"
            fill="#F07B56"
            className="cr-badge-pop"
            style={{ animationDelay: "420ms", opacity: 0 }}
          />
          <path
            d="M20.3 21.2L22.9 23.8L28 18.4"
            stroke="#145A46"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength="1"
            className="cr-draw-path"
            style={{ animationDelay: "520ms" }}
          />
        </svg>

        <div className="space-y-2">
          <div className="text-2xl sm:text-3xl font-bold tracking-tight">
            SpotToFix
          </div>
          <div className="mx-auto h-px w-48 bg-[#F7F5F0]/25 overflow-hidden">
            <div
              className="h-full w-full bg-[#F07B56] origin-left"
              style={{
                transform: phase === "drawing" ? "scaleX(1)" : "scaleX(1)",
                animation: "cr-svg-bar 480ms cubic-bezier(0.5, 0, 0.2, 1) 420ms both",
              }}
            />
          </div>
          <div className="font-mono text-[11px] tracking-[0.16em] uppercase text-[#F7F5F0]/80 cr-tabular">
            Nationwide US Issue Routing
          </div>
        </div>

        <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-[#F7F5F0]/60">
          Click or press Esc to skip
        </span>
      </div>

      <style jsx>{`
        @keyframes cr-svg-bar {
          from {
            transform: scaleX(0);
          }
          to {
            transform: scaleX(1);
          }
        }
      `}</style>
    </div>
  );
}
