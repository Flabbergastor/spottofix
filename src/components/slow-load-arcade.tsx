"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { PotholePatrolGame } from "./pothole-patrol-game";

interface SlowLoadArcadeProps {
  active: boolean;
  delayMs?: number;
  title: string;
  subtitle?: string;
}

export function SlowLoadArcade({
  active,
  delayMs = 900,
  title,
  subtitle = "This is taking a moment. Play a quick round while we finish.",
}: SlowLoadArcadeProps) {
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [minimized, setMinimized] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!active) {
      setVisible(false);
      setMinimized(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setVisible(true);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [active, delayMs]);

  useEffect(() => {
    if (!visible || minimized) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMinimized(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visible, minimized]);

  if (!mounted || !visible || minimized) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="cr-backdrop-fade fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
    >
      <div className="cr-preview-enter w-full max-w-xl rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 shadow-[0_24px_64px_rgba(0,0,0,0.32)] space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[var(--ink)]">{title}</h2>
            <p className="text-xs sm:text-sm text-[var(--muted)]">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => setMinimized(true)}
            className="min-h-[38px] shrink-0 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--subtle)]"
          >
            Minimize
          </button>
        </div>

        <div aria-hidden="true" className="cr-scan-bar" />

        <PotholePatrolGame mode="compact" />
      </div>
    </div>,
    document.body
  );
}
