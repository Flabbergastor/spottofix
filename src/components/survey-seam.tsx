"use client";

import { useEffect, useRef } from "react";

/**
 * Scroll-scrubbed dashed cartographic survey seam (adapted from suitedfragrances'
 * --sew seam choreography). Updates --route-draw continuously from 0 to 1 via rAF
 * as the section divider enters the viewport.
 */
export function SurveySeam({ label }: { label: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const enteredRef = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    if (reduced) {
      el.style.setProperty("--route-draw", "1");
      return;
    }

    let rafId = 0;
    const update = () => {
      rafId = 0;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const start = vh * 0.94;
      const end = vh * 0.28;
      const raw = (start - rect.top) / Math.max(1, start - end);
      const clamped = Math.max(0, Math.min(1, raw));
      el.style.setProperty("--route-draw", clamped.toFixed(4));
      if (clamped > 0.08 && !enteredRef.current) {
        enteredRef.current = true;
        el.dataset.entered = "true";
      }
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="group/seam relative flex items-center justify-center py-2"
      style={{ ["--route-draw" as string]: 0 }}
    >
      {/* Background faint datum line (#11 hairline expand) */}
      <div className="cr-seam-expand absolute inset-x-0 top-1/2 -translate-y-1/2 border-t border-[var(--border)] opacity-50" />
      {/* Foreground scroll-scrubbed dashed survey vector */}
      <div className="cr-seam-line absolute inset-x-0 top-1/2 -translate-y-1/2 border-t-2 border-dashed border-[var(--brand)]" />
      {/* Centered waypoint badge carved out of the seam (#11 diamond spin) */}
      <span className="relative z-10 inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg)] px-3.5 py-1 font-mono text-[10px] font-semibold tracking-[0.14em] uppercase text-[var(--ink)] cr-tabular">
        <span className="cr-diamond-spin inline-block h-2 w-2 rotate-45 bg-[var(--accent)]" />
        <span>{label}</span>
      </span>
    </div>
  );
}
