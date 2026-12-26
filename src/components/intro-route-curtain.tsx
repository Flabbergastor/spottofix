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
      if (window.sessionStorage.getItem("civicroute-intro-seen") === "1") {
        return;
      }
      window.sessionStorage.setItem("civicroute-intro-seen", "1");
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
            rx="10"
            stroke="#F7F5F0"
            strokeOpacity="0.4"
            strokeWidth="1.4"
            pathLength="1"
            className="cr-draw-path"
          />
          <path
            d="M24 38V12.5"
            stroke="#F7F5F0"
            strokeWidth="3.1"
            strokeLinecap="round"
            pathLength="1"
            className="cr-draw-path"
          />
          <path
            d="M20.2 15.8L24 11.8L27.8 15.8"
            stroke="#F7F5F0"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength="1"
            className="cr-draw-path"
            style={{ animationDelay: "180ms" }}
          />
          <path
            d="M24 26.5C24 22.5 19.5 21 14.5 19.5M16.5 16.5L13.2 19.1L15.4 22.7"
            stroke="#F7F5F0"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength="1"
            className="cr-draw-path"
            style={{ animationDelay: "260ms" }}
          />
          <path
            d="M24 26.5C24 22.5 28.5 21 33.5 19.5M31.5 16.5L34.8 19.1L32.6 22.7"
            stroke="#F7F5F0"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength="1"
            className="cr-draw-path"
            style={{ animationDelay: "340ms" }}
          />
          <circle
            cx="24"
            cy="25.5"
            r="3.8"
            fill="#F07B56"
            stroke="#145A46"
            strokeWidth="1.6"
            className="cr-badge-pop"
            style={{ animationDelay: "480ms", opacity: 0 }}
          />
        </svg>

        <div className="space-y-2">
          <div className="text-2xl sm:text-3xl font-bold tracking-tight">
            CivicRoute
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
            34.2073°N 84.1402°W · Cumming, GA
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
