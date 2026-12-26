"use client";

import { useEffect, useRef } from "react";

function TopographicContours({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Northeast Forsyth ridge contours */}
      <g stroke="currentColor" strokeWidth="1.15">
        <path d="M980 -40 C1040 80, 1180 120, 1290 210 C1380 285, 1430 370, 1500 410" />
        <path d="M920 -40 C990 110, 1140 165, 1265 265 C1365 345, 1420 430, 1500 475" />
        <path d="M850 -40 C930 145, 1100 210, 1235 320 C1345 410, 1410 495, 1500 545" />
        <path d="M1045 -40 C1095 55, 1215 80, 1315 160 C1395 225, 1450 295, 1500 335" />
        <path d="M1115 -35 C1155 30, 1255 50, 1345 120 C1415 175, 1460 225, 1500 255" />
      </g>

      {/* Southwest Sawnee ridge closed loops */}
      <g stroke="currentColor" strokeWidth="1.1">
        <path d="M110 740 C60 640, 130 515, 275 495 C415 475, 510 565, 485 695 C460 820, 325 875, 215 840 C150 820, 130 785, 110 740 Z" />
        <path d="M155 725 C120 650, 170 555, 280 540 C385 525, 455 595, 435 695 C415 790, 315 830, 230 800 C180 782, 170 755, 155 725 Z" />
        <path d="M205 708 C182 658, 215 600, 285 590 C350 580, 395 625, 382 690 C370 750, 305 775, 250 756 C220 745, 215 728, 205 708 Z" />
        <path d="M252 690 C242 662, 260 638, 292 634 C324 630, 344 652, 336 682 C328 710, 298 722, 272 712 C258 707, 256 700, 252 690 Z" />
      </g>

      {/* Lower right basin contours */}
      <g stroke="currentColor" strokeWidth="1.1">
        <path d="M770 930 C760 805, 860 685, 1030 665 C1205 645, 1345 730, 1390 885" />
        <path d="M845 930 C840 835, 920 740, 1045 725 C1175 710, 1280 775, 1320 905" />
        <path d="M925 930 C925 865, 980 800, 1065 790 C1148 780, 1218 825, 1250 915" />
      </g>

      {/* Upper left subtle contour arcs */}
      <g stroke="currentColor" strokeWidth="1.0">
        <path d="M-40 130 C95 160, 215 95, 290 -30" />
        <path d="M-40 75 C65 100, 160 55, 215 -30" />
        <path d="M-40 245 C140 275, 295 190, 395 -30" />
      </g>
    </svg>
  );
}

/**
 * Calm topographic elevation contour background with a gentle lerped cursor
 * illumination. Disabled on touch devices and prefers-reduced-motion.
 */
export function TopographicWallpaper() {
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;

    const canHover = window.matchMedia(
      "(hover: hover) and (pointer: fine)"
    ).matches;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (!canHover || reduced) return;

    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.35;
    let currentX = targetX;
    let currentY = targetY;
    let active = false;
    let rafId = 0;

    el.style.setProperty("--mx", `${currentX.toFixed(1)}px`);
    el.style.setProperty("--my", `${currentY.toFixed(1)}px`);

    const tick = () => {
      rafId = 0;
      const dx = targetX - currentX;
      const dy = targetY - currentY;
      currentX += dx * 0.12;
      currentY += dy * 0.12;

      el.style.setProperty("--mx", `${currentX.toFixed(1)}px`);
      el.style.setProperty("--my", `${currentY.toFixed(1)}px`);

      if (Math.abs(dx) > 0.35 || Math.abs(dy) > 0.35) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const scheduleTick = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" && e.pointerType !== "pen") return;
      targetX = e.clientX;
      targetY = e.clientY;
      if (!active) {
        active = true;
        el.style.setProperty("--mlight-opacity", "1");
      }
      scheduleTick();
    };

    const onPointerLeave = () => {
      active = false;
      el.style.setProperty("--mlight-opacity", "0");
    };

    const onScroll = () => {
      const clamped = Math.max(-24, Math.min(24, window.scrollY * -0.06));
      el.style.setProperty("--topo-y", `${clamped.toFixed(1)}px`);
    };
    onScroll();

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("mouseleave", onPointerLeave);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("mouseleave", onPointerLeave);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      className="cr-topo-wallpaper pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      <div
        className="h-full w-full will-change-transform"
        style={{ transform: "translate3d(0, var(--topo-y, 0px), 0)" }}
      >
        <TopographicContours className="cr-topo-base cr-topo-drift h-full w-full" />
      </div>
      <div className="cr-topo-glow" />
      <div className="cr-topo-reveal">
        <div
          className="h-full w-full will-change-transform"
          style={{ transform: "translate3d(0, var(--topo-y, 0px), 0)" }}
        >
          <TopographicContours className="cr-topo-drift h-full w-full" />
        </div>
      </div>
    </div>
  );
}
